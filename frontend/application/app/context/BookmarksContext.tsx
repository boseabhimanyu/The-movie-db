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

export interface BookmarkItem {
  id: string;
  mediaType: BookmarkMediaType;
  mediaId: string;
  slug?: string;
  title?: string;
  year?: number;
  poster?: string;
  rating?: number;
  createdAt: string;
}

const EMPTY_ITEMS: BookmarkItem[] = [];
const EMPTY_SET = new Set<string>();

interface BookmarksContextValue {
  bookmarks: BookmarkItem[];
  bookmarkedKeys: Set<string>;
  bookmarksLoading: boolean;
  bookmarksReady: boolean;
  isBookmarked: (mediaType: BookmarkMediaType, mediaId?: string | number) => boolean;
  isPending: (mediaType: BookmarkMediaType, mediaId?: string | number) => boolean;
  toggleBookmark: (
    mediaType: BookmarkMediaType,
    mediaId?: string | number
  ) => Promise<boolean>;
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

export function extractBookmarkList(payload: unknown): BookmarkItem[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];

  const obj = payload as Record<string, unknown>;
  if (Array.isArray(obj.bookmarks)) return obj.bookmarks as BookmarkItem[];
  if (Array.isArray(obj.results)) return obj.results as BookmarkItem[];
  if (Array.isArray(obj.items)) return obj.items as BookmarkItem[];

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

  // Once auth finishes loading on client, trust contextUser (which becomes null on logout)
  const effectiveUser = authLoading ? (contextUser ?? initialUser ?? null) : contextUser;
  const activeUserId = effectiveUser?.id ?? null;

  const [store, setStore] = useState<{
    ownerId: string | null;
    keys: Set<string>;
    items: BookmarkItem[];
    ready: boolean;
  }>({ ownerId: null, keys: EMPTY_SET, items: EMPTY_ITEMS, ready: false });

  const [pendingKeys, setPendingKeys] = useState<Set<string>>(EMPTY_SET);
  const [bookmarksLoading, setBookmarksLoading] = useState<boolean>(false);
  const loadedUserIdRef = useRef<string | null>(null);

  const isCurrentOwner = Boolean(activeUserId && store.ownerId === activeUserId);
  const bookmarkedKeys = isCurrentOwner ? store.keys : EMPTY_SET;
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
        const next = new Set<string>();
        for (const item of list) {
          if (item.mediaType && item.mediaId) {
            next.add(makeKey(item.mediaType, item.mediaId));
          }
          if (item.mediaType && item.slug) {
            next.add(makeKey(item.mediaType, item.slug));
          }
        }
        if (prev.ownerId === targetUserId) {
          for (const pKey of pendingKeys) {
            if (prev.keys.has(pKey)) next.add(pKey);
          }
        }
        return { ownerId: targetUserId, keys: next, items: list, ready: true };
      });

      return list;
    } catch {
      setStore((prev) =>
        prev.ownerId === targetUserId
          ? { ...prev, ready: true }
          : { ownerId: targetUserId, keys: EMPTY_SET, items: EMPTY_ITEMS, ready: true }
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
        const res = await api.get<{ bookmarked?: boolean }>(
          `/auth/bookmarks/${mediaType}/${encodeURIComponent(raw)}/status`
        );
        setStore((prev) => {
          const isOwner = prev.ownerId === targetUserId;
          const baseKeys = isOwner ? new Set(prev.keys) : new Set<string>();
          const baseItems = isOwner ? prev.items : EMPTY_ITEMS;
          if (res.data?.bookmarked) {
            baseKeys.add(key);
          } else {
            baseKeys.delete(key);
          }
          return {
            ownerId: targetUserId,
            keys: baseKeys,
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
      const nextState = !wasBookmarked;

      // Capture previous items so rollback restores them cleanly on error
      const previousItems =
        store.ownerId === targetUserId ? store.items : EMPTY_ITEMS;

      setPendingKeys((prev) => new Set(prev).add(key));
      setStore((prev) => {
        const isOwner = prev.ownerId === targetUserId;
        const baseKeys = isOwner ? new Set(prev.keys) : new Set<string>();
        const baseItems = isOwner ? [...prev.items] : [];

        if (nextState) {
          baseKeys.add(key);
        } else {
          baseKeys.delete(key);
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
          items: nextItems,
          ready: isOwner ? prev.ready : false,
        };
      });

      try {
        if (nextState) {
          const res = await api.post("/auth/bookmarks", {
            mediaType,
            mediaId: raw,
          });
          const savedItem = res.data?.bookmark as BookmarkItem | undefined;
          setStore((prev) => {
            if (prev.ownerId !== targetUserId) return prev;
            const next = new Set(prev.keys);
            next.add(key);
            if (savedItem?.mediaId) {
              next.add(makeKey(mediaType, savedItem.mediaId));
            }
            if (savedItem?.slug) {
              next.add(makeKey(mediaType, savedItem.slug));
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
            return { ...prev, keys: next, items: nextItems };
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
          const next = new Set(prev.keys);
          if (wasBookmarked) {
            next.add(key);
          } else {
            next.delete(key);
          }
          return { ...prev, keys: next, items: previousItems };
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
    [activeUserId, bookmarkedKeys, pendingKeys, store.items, store.ownerId]
  );

  const value = useMemo(
    () => ({
      bookmarks,
      bookmarkedKeys,
      bookmarksLoading,
      bookmarksReady,
      isBookmarked,
      isPending,
      toggleBookmark,
      syncSingleStatus,
      refreshBookmarks,
    }),
    [
      bookmarks,
      bookmarkedKeys,
      bookmarksLoading,
      bookmarksReady,
      isBookmarked,
      isPending,
      toggleBookmark,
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