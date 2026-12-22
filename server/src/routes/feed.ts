import { Router, Request, Response } from "express";
import { db } from "../db/index.js";
import { verdicts, users, follows, tasteScores, watchedEntries } from "../db/schema.js";
import { eq, and, desc, inArray, sql } from "drizzle-orm";
import { optionalAuth, AuthRequest } from "../middleware/auth.js";
import { toSafeUser } from "../lib/safe-user.js";
import { computeTasteScore, isTasteBreakdownCurrent } from "./taste-score.js";

const LEADERBOARD_MIN_FILMS = 5;

export const feedRouter = Router();

async function handleFeedVerdicts(req: AuthRequest, res: Response) {
  const limit = Math.min(Number(req.query.limit) || 50, 100);
  const filter = (req.query.filter as string) || "all";

  let whereClause = undefined;

  if (filter === "following" && req.user) {
    const userFollows = await db
      .select()
      .from(follows)
      .where(eq(follows.followerId, req.user.id));

    const followingIds = userFollows.map((f) => f.followeeId);

    if (followingIds.length === 0) {
      res.json({ verdicts: [] });
      return;
    }

    whereClause = inArray(verdicts.toUserId, followingIds);
  }

  const recentVerdicts = await db
    .select()
    .from(verdicts)
    .where(whereClause)
    .orderBy(desc(verdicts.createdAt))
    .limit(limit);

  if (recentVerdicts.length === 0) {
    res.json({ verdicts: [] });
    return;
  }

  const allUserIdsSet = new Set<string>();
  recentVerdicts.forEach((v) => {
    allUserIdsSet.add(v.fromUserId);
    allUserIdsSet.add(v.toUserId);
  });

  const allUserIds = [...allUserIdsSet];
  const allUsers = await db
    .select()
    .from(users)
    .where(and(inArray(users.id, allUserIds), eq(users.isTest, false)));
  const userMap = new Map(allUsers.map((u) => [u.id, u]));

  // Drop verdicts that involve test/removed users so the feed only shows real activity.
  const visibleVerdicts = recentVerdicts.filter(
    (v) => userMap.has(v.fromUserId) && userMap.has(v.toUserId)
  );

  const result = visibleVerdicts.map((v) => ({
    id: v.id,
    fromUser: toSafeUser(userMap.get(v.fromUserId)!),
    toUser: toSafeUser(userMap.get(v.toUserId)!),
    score: v.score,
    comment: v.comment,
    createdAt: v.createdAt,
  }));

  res.json({ verdicts: result });
}

feedRouter.get("/", optionalAuth, handleFeedVerdicts);
feedRouter.get("/verdicts", optionalAuth, handleFeedVerdicts);

feedRouter.get("/leaderboard", async (_req: Request, res: Response) => {
  // Only rank real (non-test) users so test data never shows up on the board.
  const nonTestUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.isTest, false));

  if (nonTestUsers.length === 0) {
    res.json([]);
    return;
  }

  const nonTestUserIds = nonTestUsers.map((u) => u.id);

  // Only rank accounts with at least LEADERBOARD_MIN_FILMS logged so 1-film accounts can't top the board.
  const eligibleRows = await db
    .select({
      userId: watchedEntries.userId,
      count: sql<number>`COUNT(*)`,
    })
    .from(watchedEntries)
    .where(inArray(watchedEntries.userId, nonTestUserIds))
    .groupBy(watchedEntries.userId);

  const eligibleUserIds = eligibleRows
    .filter((r) => Number(r.count) >= LEADERBOARD_MIN_FILMS)
    .map((r) => r.userId);

  if (eligibleUserIds.length === 0) {
    res.json([]);
    return;
  }

  // Recompute missing or stale-formula cached scores for eligible users
  const existingScores = await db
    .select({ userId: tasteScores.userId, breakdownJson: tasteScores.breakdownJson })
    .from(tasteScores)
    .where(inArray(tasteScores.userId, eligibleUserIds));

  const currentUserIds = new Set<string>();
  for (const row of existingScores) {
    try {
      const parsed = JSON.parse(row.breakdownJson) as unknown;
      if (isTasteBreakdownCurrent(parsed)) {
        currentUserIds.add(row.userId);
      }
    } catch {
      // treat corrupt JSON as stale
    }
  }
  const staleUserIds = eligibleUserIds.filter((id) => !currentUserIds.has(id));

  for (const userId of staleUserIds) {
    await computeTasteScore(userId);
  }

  const scores = await db
    .select()
    .from(tasteScores)
    .where(inArray(tasteScores.userId, eligibleUserIds))
    .orderBy(desc(tasteScores.score))
    .limit(50);

  if (scores.length === 0) {
    res.json([]);
    return;
  }

  const userIds = scores.map((s) => s.userId);
  const allUsers = await db
    .select()
    .from(users)
    .where(and(inArray(users.id, userIds), eq(users.isTest, false)));
  const userMap = new Map(allUsers.map((u) => [u.id, u]));

  const result = scores
    .map((s, index) => {
      const u = userMap.get(s.userId);
      if (!u) return null;
      let breakdown = null;
      try {
        if (s.breakdownJson) {
          breakdown = JSON.parse(s.breakdownJson);
        }
      } catch {}

      return {
        rank: index + 1,
        user: toSafeUser(u),
        score: s.score,
        breakdown,
      };
    })
    .filter(Boolean);

  res.json(result);
});
