import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ErrorScreen } from "@/components/ErrorScreen";
import { TopBar } from "@/components/TopBar";
import { Stamp } from "@/components/Stamp";
import { getFilmFn, addToWatchedFn, getCurrentUserWatchedFn } from "@/api/movies";
import { addToWatchlistFn, removeWatchlistFn, getCurrentUserWatchlistFn } from "@/api/watchlist";
import { ApiError } from "@/api/client";
import { useUser } from "@/lib/user-context";
import { dicebearAvatar } from "@/lib/avatar";
import { formatRuntime } from "@/lib/utils";
import type { FilmPage, CastMember } from "@/lib/types";
import { RecommendDialog } from "@/components/RecommendDialog";
import { NoteDialog, type NoteDialogItem } from "@/components/NoteDialog";
import { WatchedEntryDialog } from "@/components/WatchedEntryDialog";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/film/$imdbId")({
  head: ({ params }) => ({
    meta: [
      { title: `Film · Verdict` },
      {
        name: "description",
        content: `Community ratings and the jury verdict on this film, from everyone on Verdict who logged it.`,
      },
    ],
  }),
  component: FilmPage,
});

function FilmPage() {
  const { imdbId } = Route.useParams();
  const { user } = useUser();
  const router = useRouter();
  const [data, setData] = useState<FilmPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [watchlistEntryId, setWatchlistEntryId] = useState<string | null>(null);
  const [watchlistBusy, setWatchlistBusy] = useState(false);
  const [watchedRating, setWatchedRating] = useState<number | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [logRating, setLogRating] = useState(7);
  const [logNote, setLogNote] = useState("");
  const [logError, setLogError] = useState<string | null>(null);
  const [logging, setLogging] = useState(false);
  const [enrichedCast, setEnrichedCast] = useState<CastMember[] | null>(null);
  const [recommendOpen, setRecommendOpen] = useState(false);
  const [viewingNote, setViewingNote] = useState<NoteDialogItem | null>(null);

  useEffect(() => {
    setEnrichedCast(null);
  }, [imdbId]);

  useEffect(() => {
    if (!data?.movie) return;
    const movie = data.movie;
    let existingCast: CastMember[] = [];
    if (movie.castJson) {
      try {
        existingCast = JSON.parse(movie.castJson);
      } catch {}
    }
    const hasPhotos = existingCast.some((c) => Boolean(c.profileUrl));
    if (hasPhotos || !movie.imdbId) return;

    let cancelled = false;
    const fetchTmdbCast = async () => {
      try {
        const apiKey = import.meta.env.VITE_TMDB_API_KEY || "ba475a72459a1a0b4d772f3a8a257a26";
        const findRes = await fetch(
          `https://api.themoviedb.org/3/find/${movie.imdbId}?external_source=imdb_id&api_key=${apiKey}`,
        );
        if (!findRes.ok) return;
        const findData = await findRes.json();
        const tmdbId = findData.movie_results?.[0]?.id;
        if (!tmdbId || cancelled) return;

        const creditsRes = await fetch(
          `https://api.themoviedb.org/3/movie/${tmdbId}/credits?api_key=${apiKey}`,
        );
        if (!creditsRes.ok || cancelled) return;
        const creditsData = await creditsRes.json();

        if (Array.isArray(creditsData.cast) && creditsData.cast.length > 0 && !cancelled) {
          const formatted: CastMember[] = creditsData.cast.slice(0, 16).map((c: any) => ({
            name: c.name,
            character: c.character || null,
            profileUrl: c.profile_path ? `https://image.tmdb.org/t/p/w185${c.profile_path}` : null,
          }));
          setEnrichedCast(formatted);
        }
      } catch (err) {
        console.error("Failed to load TMDb cast", err);
      }
    };

    fetchTmdbCast();
    return () => {
      cancelled = true;
    };
  }, [data]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    getFilmFn({ data: { imdbId } })
      .then(setData)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Failed to load film"))
      .finally(() => setLoading(false));
  }, [imdbId]);

  useEffect(() => {
    setWatchlistEntryId(null);
    setWatchedRating(null);
    setLogOpen(false);
    if (!user) return;
    let cancelled = false;
    getCurrentUserWatchlistFn()
      .then((res) => {
        if (cancelled) return;
        const match = res.entries.find((e) => e.movie?.imdbId === imdbId);
        setWatchlistEntryId(match ? match.id : null);
      })
      .catch(() => {});
    getCurrentUserWatchedFn()
      .then((res) => {
        if (cancelled) return;
        const match = res.entries?.find(
          (e: { imdbId: string; rating: number }) => e.imdbId === imdbId,
        );
        setWatchedRating(match ? match.rating : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, imdbId]);

  const handleLogMovie = async () => {
    if (!user || !data || logging) return;
    const movie = data.movie;
    const currentWatchlistId = watchlistEntryId;
    setLogging(true);
    setLogError(null);
    try {
      let alreadyWatched = false;
      try {
        await addToWatchedFn({
          data: {
            imdbId: movie.imdbId,
            title: movie.title,
            year: movie.year || "",
            posterUrl: movie.posterUrl,
            rating: logRating,
            note: logNote.trim() || undefined,
          },
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Failed to log movie";
        if (msg.toLowerCase().includes("already in watched")) {
          alreadyWatched = true;
        } else {
          throw e;
        }
      }

      let watchlistRemoveFailed = false;
      if (currentWatchlistId) {
        try {
          await removeWatchlistFn({ data: { entryId: currentWatchlistId } });
          setWatchlistEntryId(null);
        } catch (removeErr: unknown) {
          const status =
            removeErr instanceof ApiError
              ? removeErr.status
              : (removeErr as { status?: number })?.status;
          const msg = removeErr instanceof Error ? removeErr.message : "";
          if (status === 404 || msg.toLowerCase().includes("not found")) {
            setWatchlistEntryId(null);
          } else {
            watchlistRemoveFailed = true;
            console.error("Failed to remove logged film from watchlist", removeErr);
          }
        }
      }

      if (!alreadyWatched) {
        setWatchedRating(logRating);
        if (watchlistRemoveFailed) {
          toast.error(
            `Logged "${movie.title}" (${logRating}/10), but couldn't remove it from your watchlist`,
          );
        } else {
          toast.success(`Logged "${movie.title}" (${logRating}/10)`);
        }
      } else {
        getCurrentUserWatchedFn()
          .then((res) => {
            const match = res.entries?.find(
              (e: { imdbId: string; rating: number }) => e.imdbId === imdbId,
            );
            setWatchedRating(match ? match.rating : logRating);
          })
          .catch(() => {});
        if (watchlistRemoveFailed) {
          toast.error(
            `"${movie.title}" is already logged, but couldn't remove it from your watchlist`,
          );
        } else {
          toast.success(
            currentWatchlistId
              ? `"${movie.title}" was already logged — removed from watchlist`
              : `"${movie.title}" is already logged`,
          );
        }
      }

      setLogOpen(false);
      setLogRating(7);
      setLogNote("");
      getFilmFn({ data: { imdbId } })
        .then(setData)
        .catch(() => {});
      router.invalidate();
    } catch (e: unknown) {
      setLogError(e instanceof Error ? e.message : "Failed to log movie");
    } finally {
      setLogging(false);
    }
  };

  const toggleWatchlist = async () => {
    if (!user || !data || watchlistBusy) return;
    setWatchlistBusy(true);
    try {
      if (watchlistEntryId) {
        await removeWatchlistFn({ data: { entryId: watchlistEntryId } });
        setWatchlistEntryId(null);
      } else {
        const res = await addToWatchlistFn({
          data: {
            imdbId: data.movie.imdbId,
            title: data.movie.title,
            year: data.movie.year || "",
            posterUrl: data.movie.posterUrl,
          },
        });
        setWatchlistEntryId(res.entry.id);
      }
      router.invalidate();
    } catch (e) {
      console.error("Watchlist toggle failed", e);
    } finally {
      setWatchlistBusy(false);
    }
  };

  const posterSrc = (url: string | null) => (url && url !== "N/A" ? url : "/film-placeholder.svg");

  // Return the visitor to wherever they came from (profile, search, feed, …)
  // instead of always dropping them on /search. Falls back to search when the
  // film page was opened directly (shared link, fresh tab) and there's no
  // in-app history entry to go back to.
  const goBack = () => {
    if (router.history.canGoBack()) {
      router.history.back();
    } else {
      router.navigate({ to: "/search" });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen">
        <TopBar />
        <main className="mx-auto max-w-6xl px-6 py-12">
          <p className="text-caption text-dust text-center py-24">Loading...</p>
        </main>
      </div>
    );
  }

  if (error || !data) {
    const isNotFound = /not found/i.test(error || "");
    return isNotFound ? (
      <ErrorScreen variant="not-found" code={404} path={`/film/${imdbId}`} />
    ) : (
      <ErrorScreen variant="error" code={500} />
    );
  }

  const { movie, community, stats } = data;
  const genres = (movie.genres || "")
    .split(",")
    .map((g) => g.trim())
    .filter(Boolean);
  const castList: CastMember[] = (() => {
    if (enrichedCast && enrichedCast.length > 0) {
      return enrichedCast;
    }
    if (movie.castJson) {
      try {
        const parsed = JSON.parse(movie.castJson);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch {
        // Fallback to comma-separated actors string
      }
    }
    return (movie.actors || "")
      .split(",")
      .map((a) => a.trim())
      .filter(Boolean)
      .map((name) => ({ name }));
  })();

  return (
    <div className="min-h-screen">
      <TopBar />
      <main className="mx-auto max-w-6xl px-5 py-8 md:px-6 md:py-12">
        <button
          onClick={goBack}
          className="cursor-pointer bg-transparent border-none text-caption text-dust hover:text-brass transition-colors"
        >
          ← Back
        </button>

        <div className="mt-8 flex flex-col gap-10 md:flex-row">
          <div className="shrink-0">
            <div className="aspect-2/3 w-44 overflow-hidden bg-velvet ring-1 ring-white/5 sm:w-56 md:w-64">
              <img
                src={posterSrc(movie.posterUrl)}
                alt={movie.title}
                className="h-full w-full object-cover"
                onError={(e) => {
                  e.currentTarget.src = "/film-placeholder.svg";
                }}
              />
            </div>
          </div>

          <div className="flex-1">
            <p className="text-caption text-dust">The Jury</p>
            <h1 className="text-section text-paper">{movie.title}</h1>
            <p className="text-caption text-dust mt-1">
              {movie.year}
              {formatRuntime(movie.runtime) && <> · {formatRuntime(movie.runtime)}</>}
              {genres.length > 0 && <> · {genres.join(" · ")}</>}
              {movie.country && <>, {movie.country.split(",")[0]}</>}
            </p>

            {movie.director && (
              <p className="mt-4 text-sm text-paper/80">
                <span className="text-caption text-dust">Directed by</span>{" "}
                <span className="text-brass">{movie.director}</span>
              </p>
            )}

            {stats.status && (
              <div className="mt-6 flex items-center gap-6">
                <Stamp
                  size="lg"
                  rotation={-3}
                  variant={stats.status === "rotten" ? "red" : "brass"}
                  label={stats.status.toUpperCase()}
                >
                  {stats.freshPercent}
                  <span className="text-2xl align-top">%</span>
                </Stamp>
                <div className="flex flex-col gap-1">
                  <span className="text-caption text-dust">
                    {stats.total} rating{stats.total !== 1 ? "s" : ""} ·{" "}
                    <span className="text-brass">{stats.average?.toFixed(1)}</span>/10 avg
                  </span>
                  <span className="text-caption text-dust">
                    {stats.freshCount} fresh ({stats.freshPercent}% ≥ 7)
                  </span>
                </div>
              </div>
            )}

            {movie.plot && (
              <p className="mt-6 max-w-2xl text-sm leading-relaxed text-paper/80">{movie.plot}</p>
            )}

            {user && (
              <div className="mt-8 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:items-start">
                <button
                  onClick={toggleWatchlist}
                  disabled={watchlistBusy}
                  className={`w-full border px-5 py-2 text-center text-caption tracking-widest uppercase font-mono transition-colors disabled:opacity-50 cursor-pointer sm:w-auto ${
                    watchlistEntryId
                      ? "border-brass/60 bg-brass/10 text-brass"
                      : "border-brass/50 text-brass hover:bg-brass hover:text-ink"
                  }`}
                >
                  {watchlistEntryId
                    ? "On your watchlist — remove"
                    : "Worth your time? Add to watchlist"}
                </button>

                <div className="flex w-full flex-wrap items-stretch gap-3 sm:w-auto">
                  <button
                    onClick={() => {
                      if (watchedRating !== null) return;
                      setLogRating(7);
                      setLogNote("");
                      setLogError(null);
                      setLogOpen(true);
                    }}
                    disabled={watchedRating !== null}
                    className={`flex-1 whitespace-nowrap border px-4 py-2 text-center text-caption tracking-widest uppercase font-mono transition-colors sm:flex-none ${
                      watchedRating !== null
                        ? "border-brass/30 bg-brass/15 text-brass/80 cursor-default"
                        : "border-brass bg-brass text-ink hover:bg-brass/90 cursor-pointer"
                    }`}
                  >
                    {watchedRating !== null ? `Logged · ${watchedRating}/10` : "Log it"}
                  </button>

                  <button
                    onClick={() => setRecommendOpen(true)}
                    className="flex shrink-0 items-center justify-center gap-2 whitespace-nowrap border border-dust/30 px-4 py-2 text-caption tracking-widest uppercase font-mono text-dust hover:text-paper hover:border-dust/60 transition-colors cursor-pointer"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-brass" />
                    Recommend to Friend
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {castList.length > 0 && (
          <section className="hairline mt-12 pt-8">
            <h2 className="text-card-title text-paper mb-6">Cast</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
              {castList.map((actor, idx) => {
                const initials = actor.name
                  .split(" ")
                  .filter(Boolean)
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join("")
                  .toUpperCase();

                return (
                  <div
                    key={`${actor.name}-${idx}`}
                    className="flex items-center gap-3.5 rounded border border-dust/20 bg-velvet/40 p-3 transition-colors hover:border-dust/40 hover:bg-velvet/60"
                  >
                    <div className="relative flex h-13 w-13 shrink-0 items-center justify-center overflow-hidden rounded-full bg-dust/15 ring-1 ring-white/10 sm:h-14 sm:w-14">
                      {actor.profileUrl ? (
                        <>
                          <img
                            src={actor.profileUrl}
                            alt={actor.name}
                            className="h-full w-full object-cover"
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.style.display = "none";
                              const fallback =
                                e.currentTarget.parentElement?.querySelector(".initials-fallback");
                              if (fallback) (fallback as HTMLElement).style.display = "flex";
                            }}
                          />
                          <span className="initials-fallback hidden text-xs font-mono uppercase text-dust/80 font-medium">
                            {initials}
                          </span>
                        </>
                      ) : (
                        <span className="text-xs font-mono uppercase text-dust/80 font-medium">
                          {initials}
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p
                        className="truncate text-sm font-medium text-paper leading-snug"
                        title={actor.name}
                      >
                        {actor.name}
                      </p>
                      {actor.character && (
                        <p
                          className="truncate text-xs text-dust/70 leading-snug mt-0.5"
                          title={actor.character}
                        >
                          {actor.character}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {(() => {
          const facts = [
            { label: "Rated", value: movie.rated },
            { label: "Released", value: movie.released },
            { label: "Language", value: movie.language },
            { label: "Box Office", value: movie.boxOffice },
            { label: "Production", value: movie.production },
            { label: "Writer", value: movie.writer },
            { label: "Awards", value: movie.awards },
            { label: "DVD", value: movie.dvd },
          ].filter((f) => f.value);

          if (facts.length === 0 && !movie.website) return null;

          return (
            <section className="hairline mt-12 pt-8">
              <div className="mx-auto max-w-3xl">
                <h2 className="text-card-title text-paper mb-8 text-center">The Print</h2>
                <dl className="grid grid-cols-1 gap-x-12 sm:grid-cols-2">
                  {facts.map((f) => (
                    <div
                      key={f.label}
                      className="flex flex-col items-center justify-center border-b border-dust/10 py-3.5 text-center"
                    >
                      <dt className="text-caption text-dust text-[11px] font-mono uppercase tracking-widest">
                        {f.label}
                      </dt>
                      <dd className="text-sm font-medium text-paper/90 mt-1">
                        {f.value}
                      </dd>
                    </div>
                  ))}
                  {movie.website && (
                    <div className="flex flex-col items-center justify-center border-b border-dust/10 py-3.5 text-center sm:col-span-2">
                      <dt className="text-caption text-dust text-[11px] font-mono uppercase tracking-widest">
                        Website
                      </dt>
                      <dd className="text-sm font-medium mt-1">
                        <a
                          href={movie.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-brass hover:underline break-all"
                        >
                          {movie.website.replace(/^https?:\/\//, "")}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            </section>
          );
        })()}

        <section className="hairline mt-12 pt-8">
          <h2 className="text-card-title text-paper mb-6">Who logged it ({stats.total})</h2>

          {community.length === 0 ? (
            <p className="text-caption text-dust text-center py-12">
              Nobody on Verdict has logged this film yet. Be the first jury member.
            </p>
          ) : (
            <div className="space-y-3 max-md:space-y-0">
              {community.map((c, i) => (
                <div
                  key={c.user?.id || i}
                  className="flex items-center justify-between gap-4 border border-dust/20 p-4 max-md:border-x-0 max-md:border-t-0 max-md:border-b max-md:border-dust/10 max-md:px-0 max-md:py-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-dust/20">
                      <img
                        src={c.user?.avatarUrl || dicebearAvatar(c.user?.username || "anon")}
                        alt={c.user?.username || "anonymous"}
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      {c.user ? (
                        <Link
                          to="/profile/$username"
                          params={{ username: c.user.username }}
                          className="text-sm font-medium text-brass hover:underline"
                        >
                          {c.user.username}
                        </Link>
                      ) : (
                        <span className="text-sm text-dust">Deleted user</span>
                      )}
                      {c.note && (
                        <button
                          type="button"
                          onClick={() =>
                            setViewingNote({
                              title: movie.title,
                              subtitle: [
                                c.user ? `@${c.user.username}` : "Deleted user",
                                `${c.rating}/10`,
                              ].join(" · "),
                              note: c.note!,
                            })
                          }
                          aria-label={`Read full note by ${c.user?.username || "Deleted user"}`}
                          className="block max-w-full text-left text-caption text-dust text-xs mt-0.5 italic truncate cursor-pointer hover:text-paper transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-brass/50 rounded-sm"
                        >
                          &ldquo;{c.note}&rdquo;
                        </button>
                      )}
                    </div>
                  </div>
                  <Stamp
                    size="sm"
                    rotation={c.rating % 2 === 0 ? 2 : -2}
                    variant={c.rating <= 4 ? "red" : "brass"}
                  >
                    {c.rating}
                  </Stamp>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <WatchedEntryDialog
        open={logOpen}
        onOpenChange={(open) => {
          setLogOpen(open);
          if (!open) setLogError(null);
        }}
        title={movie.title}
        subtitle={`${movie.year || ""}${movie.year ? " · " : ""}${
          watchlistEntryId ? "Log it to your watched list" : "Rate your experience"
        }`}
        posterUrl={movie.posterUrl}
        posterAlt={movie.title}
        rating={logRating}
        onRatingChange={setLogRating}
        note={logNote}
        onNoteChange={setLogNote}
        error={logError}
        submitting={logging}
        submitLabel="Log it"
        submitBusyLabel="Logging..."
        onSubmit={handleLogMovie}
      />

      <RecommendDialog
        open={recommendOpen}
        onOpenChange={setRecommendOpen}
        movie={movie}
      />

      <NoteDialog item={viewingNote} onOpenChange={(open) => !open && setViewingNote(null)} />
    </div>
  );
}
