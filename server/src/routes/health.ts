import { Router } from "express";
import { sql } from "drizzle-orm";
import { db } from "../db/index.js";

export const healthRouter = Router();

healthRouter.get("/health", async (req, res) => {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  let dbWarm: boolean | undefined;

  if (req.query.db === "1") {
    try {
      await db.execute(sql`SELECT 1`);
      dbWarm = true;
    } catch {
      dbWarm = false;
    }
  }

  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    ...(dbWarm !== undefined ? { db: dbWarm ? "ok" : "error" } : {}),
  });
});
