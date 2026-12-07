"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  CheckCircle2,
  Clapperboard,
  Clock,
  Loader2,
  Play,
  RotateCcw,
  Trash2,
  Tv,
} from "lucide-react";
import api from "@/lib/api";
import { useAuth } from "@/app/context/AuthContext";
import {
  BOOKMARK_STATUS_LABELS,
  BOOKMARK_STATUS_OPTIONS,
  type BookmarkItem,
  type BookmarkStatus,
  extractBookmarkList,
  useBookmarks,
} from "@/app/context/BookmarksContext";

type MediaTabFilter = "all" | "movie" | "show";
type StatusTabFilter = "all" | BookmarkStatus;

const INITIAL_LIMIT = 12; // 2 columns × 6 rows
const LOAD_MORE_STEP = 6; // 2 columns × 3 rows

const STATUS_TAB_META: {
  id: StatusTabFilter;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  activePill: string;
}[] = [
  {
    id: "all",
    label: "All",
    Icon: Bookmark,
    activePill: "border-amber-400/50 bg-amber-400 text-zinc-950",
  },
  {
    id: "will_watch",
    label: "Will Watch",
    Icon: Clock,
    activePill: "border-amber-400/50 bg-amber-400/20 text-amber-300",
  },
  {
    id: "watching",
    label: "Watching",
    Icon: Play,
    activePill: "border-sky-400/50 bg-sky-400/20 text-sky-300",
  },
  {
    id: "watched",
    label: "Watched",
    Icon: CheckCircle2,
    activePill: "border-emerald-400/50 bg-emerald-400/20 text-emerald-300",
  },
];

const INLINE_SEGMENT_ACTIVE: Record<BookmarkStatus, string> = {
  will_watch: "bg-amber-400/20 text-amber-300 border-amber-400/40",
  watching: "bg-sky-400/20 text-sky-300 border-sky-400/40",
  watched: "bg-emerald-400/20 text-emerald-300 border-emerald-400/40",
};

const INLINE_SEGMENT_ICONS: Record<
  BookmarkStatus,
  React.ComponentType<{ className?: string }>
> = {
  will_watch: Clock,
  watching: Play,
  watched: CheckCircle2,
};

function getBookmarkKey(b: BookmarkItem): string {
  return `${b.mediaType}:${(b.slug || b.mediaId).toLowerCase()}`;
}

function toPreviewPosterUrl(url?: string): string {
  if (!url) return "";
  if (url.includes("assets.fanart.tv/fanart/")) {
    return url.replace("assets.fanart.tv/fanart/", "assets.fanart.tv/preview/");
  }
  if (url.includes("image.tmdb.org/t/p/original/")) {
    return url.replace("/t/p/original/", "/t/p/w500/");
  }
  return url;
}

function extractTotalCount(payload: unknown, fallback: number): number {
  if (!payload || typeof payload !== "object") return fallback;
  const obj = payload as Record<string, unknown>;

  const directCandidates = [
    obj.totalItems,
    obj.totalCount,
    obj.total_items,
    obj.total_count,
    obj.total,
    obj.count,
  ];
  for (const val of directCandidates) {
    if (typeof val === "number" && Number.isFinite(val)) return val;
  }

  const nested =
    (obj.pagination as Record<string, unknown> | undefined) ??
    (obj.meta as Record<string, unknown> | undefined) ??
    (obj.data as Record<string, unknown> | undefined);

  if (nested && typeof nested === "object") {
    const nestedCandidates = [
      nested.totalItems,
      nested.totalCount,
      nested.total_items,
      nested.total_count,
      nested.total,
      nested.count,
    ];
    for (const val of nestedCandidates) {
      if (typeof val === "number" && Number.isFinite(val)) return val;
    }
  }

  return fallback;
}

export default function BookmarksPage() {
  const { user, isAuthenticated, authLoading } = useAuth();
  const {
    bookmarkedKeys,
    statusMap,
    bookmarksLoading,
    isPending,
    toggleBookmark,
    updateBookmarkStatus,
  } = useBookmarks();

  useEffect(() => {
    const siteName = process.env.NEXT_PUBLIC_SITE_NAME || "CineVault";
    const displayName = user?.username || user?.firstName;

    document.title = displayName
      ? `${displayName}'s Bookmarks | ${siteName}`
      : `My Bookmarks | ${siteName}`;
  }, [user]);

  const [mediaTab, setMediaTab] = useState<MediaTabFilter>("all");
  const [statusTab, setStatusTab] = useState<StatusTabFilter>("all");
  const [items, setItems] = useState<BookmarkItem[]>([]);
  const [totalItems, setTotalItems] = useState<number>(0);

  const [mediaCounts, setMediaCounts] = useState<{
    all: number;
    movie: number;
    show: number;
  }>({ all: 0, movie: 0, show: 0 });

  const [statusCounts, setStatusCounts] = useState<{
    all: number;
    will_watch: number;
    watching: number;
    watched: number;
  }>({ all: 0, will_watch: 0, watching: 0, watched: 0 });

  const [initialLoading, setInitialLoading] = useState<boolean>(true);
  const [tabRefreshing, setTabRefreshing] = useState<boolean>(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);

  const fetchInitialBookmarks = useCallback(async () => {
    if (!isAuthenticated) {
      setItems([]);
      setTotalItems(0);
      setMediaCounts({ all: 0, movie: 0, show: 0 });
      setStatusCounts({ all: 0, will_watch: 0, watching: 0, watched: 0 });
      setInitialLoading(false);
      setTabRefreshing(false);
      return;
    }

    if (!hasLoadedOnce) {
      setInitialLoading(true);
    } else {
      setTabRefreshing(true);
    }

    try {
      const listParams: Record<string, string | number> = {
        page: 1,
        limit: INITIAL_LIMIT,
      };
      if (mediaTab !== "all") listParams.mediaType = mediaTab;
      if (statusTab !== "all") listParams.status = statusTab;

      const mediaScopeParams =
        mediaTab !== "all" ? { mediaType: mediaTab } : {};
      const statusScopeParams =
        statusTab !== "all" ? { status: statusTab } : {};

      const [
        listRes,
        allMediaRes,
        movieCountRes,
        showCountRes,
        allStatusRes,
        willWatchCountRes,
        watchingCountRes,
        watchedCountRes,
      ] = await Promise.all([
        api.get("/auth/bookmarks", { params: listParams }),
        api.get("/auth/bookmarks", {
          params: { page: 1, limit: 1, ...statusScopeParams },
        }),
        api.get("/auth/bookmarks", {
          params: {
            page: 1,
            limit: 1,
            mediaType: "movie",
            ...statusScopeParams,
          },
        }),
        api.get("/auth/bookmarks", {
          params: {
            page: 1,
            limit: 1,
            mediaType: "show",
            ...statusScopeParams,
          },
        }),
        api.get("/auth/bookmarks", {
          params: { page: 1, limit: 1, ...mediaScopeParams },
        }),
        api.get("/auth/bookmarks", {
          params: {
            page: 1,
            limit: 1,
            status: "will_watch",
            ...mediaScopeParams,
          },
        }),
        api.get("/auth/bookmarks", {
          params: {
            page: 1,
            limit: 1,
            status: "watching",
            ...mediaScopeParams,
          },
        }),
        api.get("/auth/bookmarks", {
          params: {
            page: 1,
            limit: 1,
            status: "watched",
            ...mediaScopeParams,
          },
        }),
      ]);

      const incoming = extractBookmarkList(listRes.data);

      const movieTotal = extractTotalCount(movieCountRes.data, 0);
      const showTotal = extractTotalCount(showCountRes.data, 0);
      const allMediaTotal = Math.max(
        extractTotalCount(allMediaRes.data, movieTotal + showTotal),
        movieTotal + showTotal
      );

      const willWatchTotal = extractTotalCount(willWatchCountRes.data, 0);
      const watchingTotal = extractTotalCount(watchingCountRes.data, 0);
      const watchedTotal = extractTotalCount(watchedCountRes.data, 0);
      const allStatusTotal = Math.max(
        extractTotalCount(
          allStatusRes.data,
          willWatchTotal + watchingTotal + watchedTotal
        ),
        willWatchTotal + watchingTotal + watchedTotal
      );

      setMediaCounts({
        all: allMediaTotal,
        movie: movieTotal,
        show: showTotal,
      });

      setStatusCounts({
        all: allStatusTotal,
        will_watch: willWatchTotal,
        watching: watchingTotal,
        watched: watchedTotal,
      });

      const activeTotal = extractTotalCount(listRes.data, incoming.length);
      setItems(incoming);
      setTotalItems(Math.max(activeTotal, incoming.length));
      setHasLoadedOnce(true);
    } finally {
      setInitialLoading(false);
      setTabRefreshing(false);
    }
  }, [isAuthenticated, mediaTab, statusTab, hasLoadedOnce]);

  useEffect(() => {
    if (authLoading) return;
    fetchInitialBookmarks();
  }, [authLoading, fetchInitialBookmarks]);

  async function handleLoadMore() {
    if (loadingMore || activeLoadedCount >= adjustedTotal) return;

    setLoadingMore(true);
    try {
      const baseParams: Record<string, string | number> = {};
      if (mediaTab !== "all") baseParams.mediaType = mediaTab;
      if (statusTab !== "all") baseParams.status = statusTab;

      const keptItems = items.filter((b) => !isItemRemoved(b));
      const currentCount = keptItems.length;
      const targetCount = Math.min(currentCount + LOAD_MORE_STEP, adjustedTotal);

      const startPage = Math.floor(currentCount / LOAD_MORE_STEP) + 1;
      const endPage = Math.ceil(targetCount / LOAD_MORE_STEP);

      const pageRequests = [];
      for (let p = startPage; p <= endPage; p++) {
        pageRequests.push(
          api.get("/auth/bookmarks", {
            params: { ...baseParams, page: p, limit: LOAD_MORE_STEP },
          })
        );
      }

      const responses = await Promise.all(pageRequests);
      const fetched: BookmarkItem[] = responses.flatMap((res) =>
        extractBookmarkList(res.data)
      );

      const lastRes = responses[responses.length - 1];
      const latestTotal = extractTotalCount(lastRes?.data, adjustedTotal);
      setTotalItems(latestTotal);

      const seen = new Set(keptItems.map(getBookmarkKey));
      const uniqueNew = fetched.filter((b) => {
        const key = getBookmarkKey(b);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      setItems([...keptItems, ...uniqueNew.slice(0, LOAD_MORE_STEP)]);
    } finally {
      setLoadingMore(false);
    }
  }

  function isItemRemoved(b: BookmarkItem): boolean {
    if (bookmarksLoading) return false;
    const key1 = `${b.mediaType}:${b.mediaId.toLowerCase()}`;
    const key2 = b.slug ? `${b.mediaType}:${b.slug.toLowerCase()}` : "";
    return (
      !bookmarkedKeys.has(key1) && (key2 === "" || !bookmarkedKeys.has(key2))
    );
  }

  function resolveEffectiveStatus(b: BookmarkItem): BookmarkStatus {
    const k1 = `${b.mediaType}:${b.mediaId.toLowerCase()}`;
    const k2 = b.slug ? `${b.mediaType}:${b.slug.toLowerCase()}` : "";
    return statusMap.get(k1) ?? (k2 ? statusMap.get(k2) : undefined) ?? b.status;
  }

  async function handleInlineStatusChange(
    item: BookmarkItem,
    nextStatus: BookmarkStatus
  ) {
    const targetId = item.slug || item.mediaId;
    const prevStatus = resolveEffectiveStatus(item);
    if (prevStatus === nextStatus) return;

    const confirmed = await updateBookmarkStatus(
      item.mediaType,
      targetId,
      nextStatus
    );
    if (!confirmed || confirmed === prevStatus) return;

    setStatusCounts((prev) => ({
      ...prev,
      [prevStatus]: Math.max(0, prev[prevStatus] - 1),
      [confirmed]: prev[confirmed] + 1,
    }));

    if (statusTab !== "all" && statusTab !== confirmed) {
      setItems((prev) =>
        prev.filter((x) => getBookmarkKey(x) !== getBookmarkKey(item))
      );
      setTotalItems((prev) => Math.max(0, prev - 1));
      setMediaCounts((prev) => ({
        ...prev,
        all: Math.max(0, prev.all - 1),
        [item.mediaType]: Math.max(0, prev[item.mediaType] - 1),
      }));
    } else {
      setItems((prev) =>
        prev.map((x) =>
          getBookmarkKey(x) === getBookmarkKey(item)
            ? { ...x, status: confirmed }
            : x
        )
      );
    }
  }

  async function handleRemoveOrUndo(item: BookmarkItem) {
    const targetId = item.slug || item.mediaId;
    const currentlyRemoved = isItemRemoved(item);

    if (!currentlyRemoved) {
      await toggleBookmark(item.mediaType, targetId);
    } else {
      const restoreStatus = item.status || "will_watch";
      await toggleBookmark(item.mediaType, targetId);
      if (restoreStatus !== "will_watch") {
        await updateBookmarkStatus(item.mediaType, targetId, restoreStatus);
      }
    }
  }

  const removedItems = items.filter(isItemRemoved);
  const activeLoadedCount = items.length - removedItems.length;

  const removedMovies = removedItems.filter(
    (b) => b.mediaType === "movie"
  ).length;
  const removedShows = removedItems.filter(
    (b) => b.mediaType === "show"
  ).length;

  const adjustedMediaCounts = {
    all: Math.max(0, mediaCounts.all - removedItems.length),
    movie: Math.max(0, mediaCounts.movie - removedMovies),
    show: Math.max(0, mediaCounts.show - removedShows),
  };

  const removedByStatus = {
    will_watch: removedItems.filter((b) => b.status === "will_watch").length,
    watching: removedItems.filter((b) => b.status === "watching").length,
    watched: removedItems.filter((b) => b.status === "watched").length,
  };

  const adjustedStatusCounts = {
    all: Math.max(0, statusCounts.all - removedItems.length),
    will_watch: Math.max(
      0,
      statusCounts.will_watch - removedByStatus.will_watch
    ),
    watching: Math.max(0, statusCounts.watching - removedByStatus.watching),
    watched: Math.max(0, statusCounts.watched - removedByStatus.watched),
  };

  const adjustedTotal =
    mediaTab === "movie"
      ? adjustedMediaCounts.movie
      : mediaTab === "show"
        ? adjustedMediaCounts.show
        : adjustedMediaCounts.all;

  const hasMore = activeLoadedCount < adjustedTotal;

  if (authLoading) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-zinc-950">
        <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
      </main>
    );
  }

  if (!isAuthenticated) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center px-4 text-center">
        <Bookmark className="h-10 w-10 text-amber-400" />
        <h1 className="mt-4 text-2xl font-bold text-white">Your Bookmarks</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Sign in to save movies and TV shows to your personal watchlist.
        </p>
        <Link
          href="/login?redirect=/bookmarks"
          className="mt-6 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-amber-300"
        >
          Sign In
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-zinc-950 pb-20 text-zinc-100">
      <div className="mx-auto max-w-7xl px-4 pt-10 sm:px-6 lg:px-8">
        {/* Top Header + Media Type Filter */}
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5">
          <div>
            <div className="flex items-center gap-2.5">
              <Bookmark className="h-6 w-6 text-amber-400" />
              <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {user?.username || user?.firstName
                  ? `${user.username || user.firstName}'s Bookmarks`
                  : "Saved Bookmarks"}
              </h1>
              {hasLoadedOnce && adjustedTotal > 0 && (
                <span className="rounded-full border border-white/10 bg-zinc-900 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-zinc-400">
                  {adjustedTotal}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-zinc-400">
              Track what you plan to watch, are watching, or have finished
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-white/10 bg-zinc-900/90 p-1">
            {(
              [
                {
                  id: "all",
                  label: "All",
                  count: adjustedMediaCounts.all,
                  icon: Bookmark,
                },
                {
                  id: "movie",
                  label: "Movies",
                  count: adjustedMediaCounts.movie,
                  icon: Clapperboard,
                },
                {
                  id: "show",
                  label: "TV Shows",
                  count: adjustedMediaCounts.show,
                  icon: Tv,
                },
              ] as const
            ).map(({ id, label, count, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMediaTab(id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                  mediaTab === id
                    ? "bg-amber-400 text-zinc-950"
                    : "text-zinc-300 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {hasLoadedOnce && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[11px] tabular-nums ${
                      mediaTab === id
                        ? "bg-zinc-950/15 text-zinc-950"
                        : "bg-white/10 text-zinc-400"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* 3-State Watch Status Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-6">
          {STATUS_TAB_META.map(({ id, label, Icon, activePill }) => {
            const active = statusTab === id;
            const count = adjustedStatusCounts[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => setStatusTab(id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? activePill
                    : "border-white/10 bg-zinc-900/70 text-zinc-300 hover:border-white/20 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {hasLoadedOnce && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[11px] tabular-nums ${
                      active && id === "all"
                        ? "bg-zinc-950/15 text-zinc-950"
                        : "bg-white/10 text-zinc-300"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 2-Column Large Horizontal Card Grid */}
        <div
          className={`mt-8 min-h-[340px] transition-opacity duration-150 ${
            tabRefreshing ? "pointer-events-none opacity-60" : "opacity-100"
          }`}
        >
          {initialLoading ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="flex h-[200px] animate-pulse gap-5 rounded-2xl border border-white/5 bg-zinc-900/70 p-4 sm:h-[248px]"
                >
                  <div className="aspect-[2/3] h-full shrink-0 rounded-xl bg-zinc-800" />
                  <div className="flex flex-1 flex-col justify-between py-1">
                    <div className="space-y-2.5">
                      <div className="h-5 w-3/4 rounded bg-zinc-800" />
                      <div className="h-4 w-1/3 rounded bg-zinc-800" />
                    </div>
                    <div className="h-10 w-full rounded-xl bg-zinc-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-zinc-900/60 p-12 text-center">
              <Bookmark className="mx-auto h-8 w-8 text-amber-400/80" />
              <p className="mt-3 text-base font-semibold text-white">
                {statusTab === "all"
                  ? "No bookmarks yet"
                  : `No "${BOOKMARK_STATUS_LABELS[statusTab]}" titles yet`}
              </p>
              <p className="mt-1 text-sm text-zinc-400">
                {statusTab === "all"
                  ? "Tap the bookmark icon on any movie or TV show to save it here."
                  : "Switch status on any saved title or browse more movies and shows."}
              </p>
              <div className="mt-6 flex justify-center gap-3">
                <Link
                  href="/movies"
                  className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300"
                >
                  Browse Movies
                </Link>
                <Link
                  href="/shows"
                  className="rounded-xl border border-white/15 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-200 hover:border-amber-400/40"
                >
                  Browse TV Shows
                </Link>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                {items.map((b) => {
                  const targetId = b.slug || b.mediaId;
                  const href =
                    b.mediaType === "movie"
                      ? `/movies/${encodeURIComponent(targetId)}`
                      : `/shows/${encodeURIComponent(targetId)}`;
                  const posterUrl = toPreviewPosterUrl(b.poster);
                  const removed = isItemRemoved(b);
                  const effectiveStatus = resolveEffectiveStatus(b);
                  const rowPending = isPending(b.mediaType, targetId);

                  return (
                    <article
                      key={`${b.mediaType}-${b.mediaId}`}
                      className={`group flex items-stretch gap-5 rounded-2xl border p-4 transition ${
                        removed
                          ? "border-white/5 bg-zinc-900/40 opacity-65"
                          : "border-white/10 bg-zinc-900/85 hover:border-white/20"
                      }`}
                    >
                      {/* Left: Larger Poster Thumbnail */}
                      <Link
                        href={href}
                        className="relative aspect-[2/3] w-28 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-zinc-950 sm:w-36"
                      >
                        {posterUrl ? (
                          <img
                            src={posterUrl}
                            alt={b.title || targetId}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center p-3 text-center text-xs font-medium text-zinc-500">
                            {b.title || targetId}
                          </div>
                        )}
                        <span className="absolute top-2 left-2 rounded-md border border-white/10 bg-zinc-950/85 px-2 py-0.5 text-[10px] font-bold tracking-wider text-zinc-200 uppercase backdrop-blur-md">
                          {b.mediaType === "movie" ? "Movie" : "TV"}
                        </span>
                      </Link>

                      {/* Right: Title, Meta & Controls */}
                      <div className="flex min-w-0 flex-1 flex-col justify-between py-1">
                        <div>
                          <div className="flex items-start justify-between gap-3">
                            <Link
                              href={href}
                              className="line-clamp-2 text-lg leading-snug font-bold text-white transition hover:text-amber-300 sm:text-xl"
                            >
                              {b.title || targetId}
                            </Link>

                            {!removed && (
                              <button
                                type="button"
                                disabled={rowPending}
                                onClick={() => handleRemoveOrUndo(b)}
                                title="Remove bookmark"
                                aria-label={`Remove ${b.title || targetId} from bookmarks`}
                                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-400 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {rowPending ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Trash2 className="h-4 w-4" />
                                )}
                              </button>
                            )}
                          </div>

                          {/* Metadata Row */}
                          <div className="mt-2 flex flex-wrap items-center gap-2.5 text-sm text-zinc-400">
                            {b.year && b.year > 0 ? (
                              <span>{b.year}</span>
                            ) : null}
                            {b.year &&
                            b.year > 0 &&
                            typeof b.rating === "number" &&
                            b.rating > 0 ? (
                              <span className="text-zinc-600">•</span>
                            ) : null}
                            {typeof b.rating === "number" && b.rating > 0 ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-zinc-200">
                                <span className="text-amber-400">★</span>
                                {b.rating.toFixed(1)}
                              </span>
                            ) : null}
                            {removed && (
                              <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-xs font-medium text-rose-300">
                                Removed
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Bottom Controls: Undo button if soft-removed, otherwise full-label 3-state bar */}
                        {removed ? (
                          <button
                            type="button"
                            disabled={rowPending}
                            onClick={() => handleRemoveOrUndo(b)}
                            className="mt-4 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-400/15 px-4 py-2.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
                          >
                            {rowPending ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <RotateCcw className="h-4 w-4" />
                            )}
                            <span>Undo Remove</span>
                          </button>
                        ) : (
                          <div
                            role="group"
                            aria-label={`Watch status for ${b.title || targetId}`}
                            className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-zinc-950/80 p-1.5"
                          >
                            {BOOKMARK_STATUS_OPTIONS.map((opt) => {
                              const isSelected = effectiveStatus === opt.value;
                              const SegIcon = INLINE_SEGMENT_ICONS[opt.value];

                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  disabled={rowPending}
                                  onClick={() =>
                                    handleInlineStatusChange(b, opt.value)
                                  }
                                  aria-pressed={isSelected}
                                  className={`flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                                    isSelected
                                      ? INLINE_SEGMENT_ACTIVE[opt.value]
                                      : "border-transparent text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                                  }`}
                                >
                                  {rowPending && isSelected ? (
                                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                                  ) : (
                                    <SegIcon className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  <span>{opt.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>

              {hasMore && (
                <div className="mt-10 flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    disabled={loadingMore}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-6 py-2.5 text-sm font-semibold text-white transition hover:border-amber-400/50 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                        <span>Loading...</span>
                      </>
                    ) : (
                      <span>
                        Load More ({activeLoadedCount} of {adjustedTotal})
                      </span>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}