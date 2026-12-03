"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import api from "@/lib/api";
import { useAuth } from "@/app/context/AuthContext";
import type { User } from "@/lib/types";

export type BookmarkMediaType = "movie" | "show";
export type BookmarkStatus = "will_watch" | "watching" | "watched";

export const BOOKMARK_STATUS_LABELS: Record<BookmarkStatus, string> = {
  will_watch: "Will Watch",
  watching: "Watching",
  watched: "Watched",
};

export const BOOKMARK_STATUS_OPTIONS: {
  value: BookmarkStatus;
  label: string;
}[] = [
  { value: "will_watch", label: "Will Watch" },
  { value: "watching", label: "Watching" },
  { value: "watched", label: "Watched" },
];

export interface BookmarkItem {
  id: string;
  mediaType: BookmarkMediaType;
  mediaId: string;
  status: BookmarkStatus;
  slug?: string;
  title?: string;
  year?: number;
  poster?: string;
  rating?: number;
  createdAt: string;
  updatedAt?: string;
}

const EMPTY_ITEMS: BookmarkItem[] = [];
const EMPTY_SET = new Set<string>();
const EMPTY_STATUS_MAP = new Map<string, BookmarkStatus>();

interface BookmarksContextValue {
  bookmarks: BookmarkItem[];
  bookmarkedKeys: Set<string>;
  statusMap: Map<string, BookmarkStatus>;
  bookmarksLoading: boolean;
  bookmarksReady: boolean;
  isBookmarked: (mediaType: BookmarkMediaType, mediaId?: string | number) => boolean;
  getBookmarkStatus: (
    mediaType: BookmarkMediaType,
    mediaId?: string | number
  ) => BookmarkStatus | null;
  isPending: (mediaType: BookmarkMediaType, mediaId?: string | number) => boolean;
  toggleBookmark: (
    mediaType: BookmarkMediaType,
    mediaId?: string | number
  ) => Promise<boolean>;
  updateBookmarkStatus: (
    mediaType: BookmarkMediaType,
    mediaId: string | number | undefined,
    nextStatus: BookmarkStatus
  ) => Promise<BookmarkStatus | null>;
  syncSingleStatus: (
    mediaType: BookmarkMediaType,
    mediaId?: string | number
  ) => Promise<void>;
  refreshBookmarks: () => Promise<BookmarkItem[]>;
}

const BookmarksContext = createContext<BookmarksContextValue | undefined>(
  undefined
);

function makeKey(mediaType: BookmarkMediaType, mediaId?: string | number): string {
  return `${mediaType}:${String(mediaId ?? "").trim().toLowerCase()}`;
}

function normalizeStatus(status?: string | null): BookmarkStatus {
  if (status === "watching" || status === "watched" || status === "will_watch") {
    return status;
  }
  return "will_watch";
}

export function extractBookmarkList(payload: unknown): BookmarkItem[] {
  if (Array.isArray(payload)) {
    return (payload as BookmarkItem[]).map((item) => ({
      ...item,
      status: normalizeStatus(item.status),
    }));
  }
  if (!payload || typeof payload !== "object") return [];

  const obj = payload as Record<string, unknown>;
  if (Array.isArray(obj.bookmarks)) {
    return (obj.bookmarks as BookmarkItem[]).map((item) => ({
      ...item,
      status: normalizeStatus(item.status),
    }));
  }
  if (Array.isArray(obj.results)) {
    return (obj.results as BookmarkItem[]).map((item) => ({
      ...item,
      status: normalizeStatus(item.status),
    }));
  }
  if (Array.isArray(obj.items)) {
    return (obj.items as BookmarkItem[]).map((item) => ({
      ...item,
      status: normalizeStatus(item.status),
    }));
  }

  if (obj.data && typeof obj.data === "object") {
    return extractBookmarkList(obj.data);
  }
  return [];
}

export function BookmarksProvider({
  children,
  initialUser,
}: {
  children: React.ReactNode;
  initialUser?: User | null;
}) {
  const { user: contextUser, authLoading } = useAuth();

  const effectiveUser = authLoading ? (contextUser ?? initialUser ?? null) : contextUser;
  const activeUserId = effectiveUser?.id ?? null;

  const [store, setStore] = useState<{
    ownerId: string | null;
    keys: Set<string>;
    statuses: Map<string, BookmarkStatus>;
    items: BookmarkItem[];
    ready: boolean;
  }>({
    ownerId: null,
    keys: EMPTY_SET,
    statuses: EMPTY_STATUS_MAP,
    items: EMPTY_ITEMS,
    ready: false,
  });

  const [pendingKeys, setPendingKeys] = useState<Set<string>>(EMPTY_SET);
  const [bookmarksLoading, setBookmarksLoading] = useState<boolean>(false);
  const loadedUserIdRef = useRef<string | null>(null);

  const isCurrentOwner = Boolean(activeUserId && store.ownerId === activeUserId);
  const bookmarkedKeys = isCurrentOwner ? store.keys : EMPTY_SET;
  const statusMap = isCurrentOwner ? store.statuses : EMPTY_STATUS_MAP;
  const bookmarks = isCurrentOwner ? store.items : EMPTY_ITEMS;
  const bookmarksReady = isCurrentOwner && store.ready;

  const refreshBookmarks = useCallback(async (): Promise<BookmarkItem[]> => {
    if (!activeUserId) {
      return [];
    }

    const targetUserId = activeUserId;
    setBookmarksLoading(true);
    try {
      const res = await api.get("/auth/bookmarks", {
        params: { page: 1, limit: 100 },
      });
      const list = extractBookmarkList(res.data);

      setStore((prev) => {
        const nextKeys = new Set<string>();
        const nextStatuses = new Map<string, BookmarkStatus>();

        for (const item of list) {
          const st = normalizeStatus(item.status);
          if (item.mediaType && item.mediaId) {
            const k = makeKey(item.mediaType, item.mediaId);
            nextKeys.add(k);
            nextStatuses.set(k, st);
          }
          if (item.mediaType && item.slug) {
            const sk = makeKey(item.mediaType, item.slug);
            nextKeys.add(sk);
            nextStatuses.set(sk, st);
          }
        }

        if (prev.ownerId === targetUserId) {
          for (const pKey of pendingKeys) {
            if (prev.keys.has(pKey)) {
              nextKeys.add(pKey);
              const existingSt = prev.statuses.get(pKey);
              if (existingSt) nextStatuses.set(pKey, existingSt);
            }
          }
        }

        return {
          ownerId: targetUserId,
          keys: nextKeys,
          statuses: nextStatuses,
          items: list,
          ready: true,
        };
      });

      return list;
    } catch {
      setStore((prev) =>
        prev.ownerId === targetUserId
          ? { ...prev, ready: true }
          : {
              ownerId: targetUserId,
              keys: EMPTY_SET,
              statuses: EMPTY_STATUS_MAP,
              items: EMPTY_ITEMS,
              ready: true,
            }
      );
      return [];
    } finally {
      setBookmarksLoading(false);
    }
  }, [activeUserId, pendingKeys]);

  useEffect(() => {
    if (!activeUserId) {
      loadedUserIdRef.current = null;
      return;
    }

    if (loadedUserIdRef.current !== activeUserId) {
      loadedUserIdRef.current = activeUserId;
      void refreshBookmarks();
    }
  }, [activeUserId, refreshBookmarks]);

  const isBookmarked = useCallback(
    (mediaType: BookmarkMediaType, mediaId?: string | number): boolean => {
      if (!activeUserId || !mediaId) return false;
      return bookmarkedKeys.has(makeKey(mediaType, mediaId));
    },
    [activeUserId, bookmarkedKeys]
  );

  const getBookmarkStatus = useCallback(
    (
      mediaType: BookmarkMediaType,
      mediaId?: string | number
    ): BookmarkStatus | null => {
      if (!activeUserId || !mediaId) return null;
      const key = makeKey(mediaType, mediaId);
      if (!bookmarkedKeys.has(key)) return null;
      return statusMap.get(key) ?? "will_watch";
    },
    [activeUserId, bookmarkedKeys, statusMap]
  );

  const isPending = useCallback(
    (mediaType: BookmarkMediaType, mediaId?: string | number): boolean => {
      if (!activeUserId || !mediaId) return false;
      return pendingKeys.has(makeKey(mediaType, mediaId));
    },
    [activeUserId, pendingKeys]
  );

  const syncSingleStatus = useCallback(
    async (mediaType: BookmarkMediaType, mediaId?: string | number) => {
      const raw = String(mediaId ?? "").trim();
      if (!activeUserId || !raw) return;

      const targetUserId = activeUserId;
      const key = makeKey(mediaType, raw);
      try {
        const res = await api.get<{
          bookmarked?: boolean;
          status?: BookmarkStatus | null;
        }>(`/auth/bookmarks/${mediaType}/${encodeURIComponent(raw)}/status`);

        setStore((prev) => {
          const isOwner = prev.ownerId === targetUserId;
          const baseKeys = isOwner ? new Set(prev.keys) : new Set<string>();
          const baseStatuses = isOwner
            ? new Map(prev.statuses)
            : new Map<string, BookmarkStatus>();
          const baseItems = isOwner ? prev.items : EMPTY_ITEMS;

          if (res.data?.bookmarked) {
            const resolvedStatus = normalizeStatus(res.data.status);
            baseKeys.add(key);
            baseStatuses.set(key, resolvedStatus);
          } else {
            baseKeys.delete(key);
            baseStatuses.delete(key);
          }

          return {
            ownerId: targetUserId,
            keys: baseKeys,
            statuses: baseStatuses,
            items: baseItems,
            ready: isOwner ? prev.ready : false,
          };
        });
      } catch {
        // Ignore transient error
      }
    },
    [activeUserId]
  );

  const toggleBookmark = useCallback(
    async (
      mediaType: BookmarkMediaType,
      mediaId?: string | number
    ): Promise<boolean> => {
      const raw = String(mediaId ?? "").trim();
      if (!activeUserId || !raw) return false;

      const targetUserId = activeUserId;
      const key = makeKey(mediaType, raw);
      if (pendingKeys.has(key)) return bookmarkedKeys.has(key);

      const wasBookmarked = bookmarkedKeys.has(key);
      const previousStatus = statusMap.get(key);
      const nextState = !wasBookmarked;

      const previousItems =
        store.ownerId === targetUserId ? store.items : EMPTY_ITEMS;

      setPendingKeys((prev) => new Set(prev).add(key));
      setStore((prev) => {
        const isOwner = prev.ownerId === targetUserId;
        const baseKeys = isOwner ? new Set(prev.keys) : new Set<string>();
        const baseStatuses = isOwner
          ? new Map(prev.statuses)
          : new Map<string, BookmarkStatus>();
        const baseItems = isOwner ? [...prev.items] : [];

        if (nextState) {
          baseKeys.add(key);
          baseStatuses.set(key, "will_watch");
        } else {
          baseKeys.delete(key);
          baseStatuses.delete(key);
        }

        const nextItems = nextState
          ? baseItems
          : baseItems.filter(
              (item) =>
                makeKey(item.mediaType, item.mediaId) !== key &&
                (!item.slug || makeKey(item.mediaType, item.slug) !== key)
            );

        return {
          ownerId: targetUserId,
          keys: baseKeys,
          statuses: baseStatuses,
          items: nextItems,
          ready: isOwner ? prev.ready : false,
        };
      });

      try {
        if (nextState) {
          const res = await api.post("/auth/bookmarks", {
            mediaType,
            mediaId: raw,
            status: "will_watch",
          });
          const rawSaved = res.data?.bookmark as BookmarkItem | undefined;
          const savedItem = rawSaved
            ? { ...rawSaved, status: normalizeStatus(rawSaved.status) }
            : undefined;

          setStore((prev) => {
            if (prev.ownerId !== targetUserId) return prev;
            const nextKeys = new Set(prev.keys);
            const nextStatuses = new Map(prev.statuses);
            const resolvedStatus = savedItem?.status ?? "will_watch";

            nextKeys.add(key);
            nextStatuses.set(key, resolvedStatus);

            if (savedItem?.mediaId) {
              const mk = makeKey(mediaType, savedItem.mediaId);
              nextKeys.add(mk);
              nextStatuses.set(mk, resolvedStatus);
            }
            if (savedItem?.slug) {
              const sk = makeKey(mediaType, savedItem.slug);
              nextKeys.add(sk);
              nextStatuses.set(sk, resolvedStatus);
            }

            const nextItems = savedItem
              ? [
                  savedItem,
                  ...prev.items.filter(
                    (i) =>
                      makeKey(i.mediaType, i.mediaId) !==
                      makeKey(mediaType, savedItem.mediaId)
                  ),
                ]
              : prev.items;

            return {
              ...prev,
              keys: nextKeys,
              statuses: nextStatuses,
              items: nextItems,
            };
          });
        } else {
          await api.delete(
            `/auth/bookmarks/${mediaType}/${encodeURIComponent(raw)}`
          );
        }
        return nextState;
      } catch {
        setStore((prev) => {
          if (prev.ownerId !== targetUserId) return prev;
          const nextKeys = new Set(prev.keys);
          const nextStatuses = new Map(prev.statuses);
          if (wasBookmarked) {
            nextKeys.add(key);
            nextStatuses.set(key, previousStatus ?? "will_watch");
          } else {
            nextKeys.delete(key);
            nextStatuses.delete(key);
          }
          return {
            ...prev,
            keys: nextKeys,
            statuses: nextStatuses,
            items: previousItems,
          };
        });
        return wasBookmarked;
      } finally {
        setPendingKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [
      activeUserId,
      bookmarkedKeys,
      pendingKeys,
      statusMap,
      store.items,
      store.ownerId,
    ]
  );

  const updateBookmarkStatus = useCallback(
    async (
      mediaType: BookmarkMediaType,
      mediaId: string | number | undefined,
      nextStatus: BookmarkStatus
    ): Promise<BookmarkStatus | null> => {
      const raw = String(mediaId ?? "").trim();
      if (!activeUserId || !raw) return null;

      const targetUserId = activeUserId;
      const key = makeKey(mediaType, raw);
      if (pendingKeys.has(key)) {
        return statusMap.get(key) ?? null;
      }

      const previousStatus = statusMap.get(key) ?? "will_watch";
      const previousItems =
        store.ownerId === targetUserId ? store.items : EMPTY_ITEMS;

      setPendingKeys((prev) => new Set(prev).add(key));
      setStore((prev) => {
        if (prev.ownerId !== targetUserId) return prev;
        const nextKeys = new Set(prev.keys);
        const nextStatuses = new Map(prev.statuses);
        nextKeys.add(key);
        nextStatuses.set(key, nextStatus);

        const nextItems = prev.items.map((item) => {
          const matchesPrimary = makeKey(item.mediaType, item.mediaId) === key;
          const matchesSlug =
            Boolean(item.slug) && makeKey(item.mediaType, item.slug) === key;
          return matchesPrimary || matchesSlug
            ? { ...item, status: nextStatus }
            : item;
        });

        return {
          ...prev,
          keys: nextKeys,
          statuses: nextStatuses,
          items: nextItems,
        };
      });

      try {
        const res = await api.patch(
          `/auth/bookmarks/${mediaType}/${encodeURIComponent(raw)}`,
          { status: nextStatus }
        );
        const rawUpdated = res.data?.bookmark as BookmarkItem | undefined;
        const confirmedStatus = normalizeStatus(
          rawUpdated?.status ?? nextStatus
        );

        setStore((prev) => {
          if (prev.ownerId !== targetUserId) return prev;
          const nextStatuses = new Map(prev.statuses);
          nextStatuses.set(key, confirmedStatus);
          if (rawUpdated?.mediaId) {
            nextStatuses.set(
              makeKey(mediaType, rawUpdated.mediaId),
              confirmedStatus
            );
          }
          if (rawUpdated?.slug) {
            nextStatuses.set(
              makeKey(mediaType, rawUpdated.slug),
              confirmedStatus
            );
          }

          const nextItems = prev.items.map((item) => {
            const matchesPrimary =
              makeKey(item.mediaType, item.mediaId) === key;
            const matchesSlug =
              Boolean(item.slug) && makeKey(item.mediaType, item.slug) === key;
            return matchesPrimary || matchesSlug
              ? {
                  ...item,
                  status: confirmedStatus,
                  updatedAt: rawUpdated?.updatedAt ?? item.updatedAt,
                }
              : item;
          });

          return {
            ...prev,
            statuses: nextStatuses,
            items: nextItems,
          };
        });

        return confirmedStatus;
      } catch {
        setStore((prev) => {
          if (prev.ownerId !== targetUserId) return prev;
          const nextStatuses = new Map(prev.statuses);
          nextStatuses.set(key, previousStatus);
          return {
            ...prev,
            statuses: nextStatuses,
            items: previousItems,
          };
        });
        return previousStatus;
      } finally {
        setPendingKeys((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    },
    [activeUserId, pendingKeys, statusMap, store.items, store.ownerId]
  );

  const value = useMemo(
    () => ({
      bookmarks,
      bookmarkedKeys,
      statusMap,
      bookmarksLoading,
      bookmarksReady,
      isBookmarked,
      getBookmarkStatus,
      isPending,
      toggleBookmark,
      updateBookmarkStatus,
      syncSingleStatus,
      refreshBookmarks,
    }),
    [
      bookmarks,
      bookmarkedKeys,
      statusMap,
      bookmarksLoading,
      bookmarksReady,
      isBookmarked,
      getBookmarkStatus,
      isPending,
      toggleBookmark,
      updateBookmarkStatus,
      syncSingleStatus,
      refreshBookmarks,
    ]
  );

  return (
    <BookmarksContext.Provider value={value}>
      {children}
    </BookmarksContext.Provider>
  );
}

export function useBookmarks(): BookmarksContextValue {
  const ctx = useContext(BookmarksContext);
  if (!ctx) {
    throw new Error("useBookmarks must be used inside <BookmarksProvider>");
  }
  return ctx;
}