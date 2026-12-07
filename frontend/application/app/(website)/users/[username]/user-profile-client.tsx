"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import api from "@/lib/api";
import { useAuth } from "@/app/context/AuthContext";
import ReportModal from "@/app/(website)/components/reports/report-modal";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  Film,
  Flag,
  Loader2,
  Lock,
  MessageSquare,
  Star,
  Tv,
} from "lucide-react";
import { AdminReviewActions } from "@/app/(website)/components/admin/AdminReviewActions";
import type { UserAvatar as UserAvatarConfig } from "@/lib/types";
import UserAvatar from "@/components/UserAvatar";

export interface PublicUserStats {
  totalReviews: number;
  averageRating: number;
  totalBookmarks: number;
}

export interface PublicUserProfileData {
  id: string;
  username: string;
  avatar?: UserAvatarConfig | null;
  bio?: string;
  isProfilePublic: boolean;
  isOwner: boolean;
  memberSince?: string;
  stats?: PublicUserStats;
}

interface MediaSummary {
  id: string;
  type: "movie" | "show" | "tv";
  slug: string;
  title: string;
  year: number;
  poster?: string;
}

interface PublicReviewResponseItem {
  id: string;
  mediaType?: "movie" | "show" | "tv";
  mediaId?: string;
  mediaSlug?: string;
  mediaTitle?: string;
  mediaYear?: number;
  media?: MediaSummary;
  rating: number;
  title: string;
  body: string;
  isSpoiler?: boolean;
  helpfulCount: number;
  createdAt: string;
}

interface PublicBookmarkResponseItem {
  id: string;
  mediaType: "movie" | "show";
  mediaId: string;
  media?: MediaSummary;
  createdAt: string;
}

interface PaginationMeta {
  page: number;
  limit: number;
  totalPages: number;
  totalItems: number;
}

interface UserProfileClientProps {
  profile: PublicUserProfileData;
}

function formatDate(dateStr?: string) {
  if (!dateStr) return "";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function getMediaHref(type: string | undefined, slugOrId: string) {
  const normalized = type === "show" || type === "tv" ? "shows" : "movies";
  return `/${normalized}/${encodeURIComponent(slugOrId)}`;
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

export default function UserProfileClient({ profile }: UserProfileClientProps) {
  const { user, isAuthenticated } = useAuth();
  const [reportOpen, setReportOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"reviews" | "bookmarks">("reviews");
  const [revealedSpoilers, setRevealedSpoilers] = useState<
    Record<string, boolean>
  >({});

  // Reviews tab state
  const [reviews, setReviews] = useState<PublicReviewResponseItem[]>([]);
  const [reviewsPagination, setReviewsPagination] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    totalPages: 0,
    totalItems: profile.stats?.totalReviews ?? 0,
  });
  const [reviewsLoading, setReviewsLoading] = useState(false);

  // Bookmarks tab state
  const [bookmarks, setBookmarks] = useState<PublicBookmarkResponseItem[]>([]);
  const [bookmarksPagination, setBookmarksPagination] =
    useState<PaginationMeta>({
      page: 1,
      limit: 12,
      totalPages: 0,
      totalItems: profile.stats?.totalBookmarks ?? 0,
    });
  const [bookmarksLoading, setBookmarksLoading] = useState(false);
  const [bookmarksLoadedOnce, setBookmarksLoadedOnce] = useState(false);

  const isOwnProfile =
    profile.isOwner ||
    (Boolean(user) &&
      (user?.id === profile.id ||
        user?.username?.toLowerCase() === profile.username.toLowerCase()));

  const isAdminViewer = user?.role === "admin";
  const canViewContent = profile.isProfilePublic || isOwnProfile || isAdminViewer;
  const [stats, setStats] = useState<PublicUserStats | undefined>(profile.stats);

  const fetchReviews = useCallback(
    async (page: number) => {
      if (!canViewContent) return;
      setReviewsLoading(true);
      try {
        const res = await api.get(
          `/user/${encodeURIComponent(profile.username)}/reviews`,
          { params: { page, limit: 10 } },
        );
        setReviews(Array.isArray(res.data?.results) ? res.data.results : []);
        if (res.data?.pagination) {
          setReviewsPagination(res.data.pagination);
        }
      } catch {
        setReviews([]);
      } finally {
        setReviewsLoading(false);
      }
    },
    [canViewContent, profile.username],
  );

  const fetchBookmarks = useCallback(
    async (page: number) => {
      if (!canViewContent) return;
      setBookmarksLoading(true);
      try {
        const res = await api.get(
          `/user/${encodeURIComponent(profile.username)}/bookmarks`,
          { params: { page, limit: 12 } },
        );
        setBookmarks(Array.isArray(res.data?.results) ? res.data.results : []);
        if (res.data?.pagination) {
          setBookmarksPagination(res.data.pagination);
        }
        setBookmarksLoadedOnce(true);
      } catch {
        setBookmarks([]);
      } finally {
        setBookmarksLoading(false);
      }
    },
    [canViewContent, profile.username],
  );

  useEffect(() => {
    if (canViewContent) {
      fetchReviews(1);
    }
  }, [canViewContent, fetchReviews]);

  useEffect(() => {
    if (canViewContent && activeTab === "bookmarks" && !bookmarksLoadedOnce) {
      fetchBookmarks(1);
    }
  }, [activeTab, bookmarksLoadedOnce, canViewContent, fetchBookmarks]);

  const handleOpenReport = () => {
    if (!isAuthenticated) {
      window.location.href = `/login?redirect=${encodeURIComponent(
        `/user/${profile.username}`,
      )}`;
      return;
    }
    setReportOpen(true);
  };

  return (
    <main className="min-h-screen bg-zinc-950 px-4 pt-10 pb-20 text-zinc-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Owner Private Profile Banner */}
        {isOwnProfile && !profile.isProfilePublic && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 px-5 py-3.5 text-xs text-amber-200">
            <div className="flex items-center gap-2.5">
              <EyeOff size={15} className="shrink-0 text-amber-400" />
              <span>
                Your profile is currently <strong>private</strong>. Other users
                cannot view your bio, stats, reviews, or bookmarks.
              </span>
            </div>
            <Link
              href="/dashboard/profile"
              className="font-semibold text-amber-300 underline hover:text-amber-200"
            >
              Change in settings
            </Link>
          </div>
        )}

        {/* Profile Header Card */}
        <section className="rounded-3xl border border-white/10 bg-zinc-900/90 p-6 backdrop-blur-xl sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4 sm:gap-5">
              <UserAvatar
                avatar={profile.avatar}
                username={profile.username}
                size="lg"
                className="h-16 w-16 rounded-2xl border-2 border-amber-400/40 sm:h-20 sm:w-20"
              />

              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-bold text-white sm:text-2xl">
                  @{profile.username}
                </h1>

                {isOwnProfile && (
                  <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
                    You
                  </span>
                )}

                {!profile.isProfilePublic && (isOwnProfile || isAdminViewer) && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-indigo-400/30 bg-indigo-400/15 px-2 py-0.5 text-xs font-semibold text-indigo-300">
                    <Lock size={11} />
                    Private Profile
                  </span>
                )}
              </div>
            </div>

            {/* Action Button */}
            <div className="flex shrink-0 items-center gap-2">
              {isOwnProfile ? (
                <Link
                  href="/profile"
                  className="rounded-xl border border-white/15 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-amber-400/40 hover:text-amber-300"
                >
                  Edit Profile
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenReport}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                >
                  <Flag size={13} />
                  <span>Report User</span>
                </button>
              )}
            </div>
          </div>

          {!canViewContent ? (
            <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-zinc-950/70 px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-zinc-900 text-zinc-400">
                <Lock size={20} />
              </div>
              <h2 className="mt-4 text-base font-bold text-white">
                This profile is private
              </h2>
              <p className="mt-1 max-w-sm text-xs leading-relaxed text-zinc-400">
                @{profile.username} has chosen to keep their bio, reviews, and
                bookmarks private.
              </p>
            </div>
          ) : (
            <>
              {/* Bio */}
              <div className="mt-6 border-t border-white/10 pt-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Bio
                </p>
                <p className="mt-2 text-sm leading-relaxed text-zinc-300">
                  {profile.bio || "This user hasn't added a bio yet."}
                </p>
              </div>

              {/* Activity Stats */}
              {stats && (
                <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/10 pt-5">
                  <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                      <MessageSquare size={13} className="text-amber-300" />
                      <span>Reviews</span>
                    </div>
                    <p className="mt-1.5 text-xl font-bold text-white">
                      {stats.totalReviews}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                      <Star size={13} className="text-amber-300" />
                      <span>Avg Rating</span>
                    </div>
                    <p className="mt-1.5 text-xl font-bold text-white">
                      {stats.averageRating.toFixed(1)}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                      <Bookmark size={13} className="text-amber-300" />
                      <span>Bookmarks</span>
                    </div>
                    <p className="mt-1.5 text-xl font-bold text-white">
                      {stats.totalBookmarks}
                    </p>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* Reviews & Bookmarks Tabs */}
        {canViewContent && (
          <section className="rounded-3xl border border-white/10 bg-zinc-900/90 p-6 backdrop-blur-xl">
            <div className="flex items-center gap-2 border-b border-white/10 pb-4">
              <button
                type="button"
                onClick={() => setActiveTab("reviews")}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  activeTab === "reviews"
                    ? "bg-amber-400 text-zinc-950"
                    : "bg-zinc-950/70 text-zinc-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                <MessageSquare size={14} />
                <span>Reviews ({reviewsPagination.totalItems})</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("bookmarks")}
                className={`inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  activeTab === "bookmarks"
                    ? "bg-amber-400 text-zinc-950"
                    : "bg-zinc-950/70 text-zinc-300 hover:bg-white/5 hover:text-white"
                }`}
              >
                <Bookmark size={14} />
                <span>Bookmarks ({bookmarksPagination.totalItems})</span>
              </button>
            </div>

            {/* TAB 1: REVIEWS */}
            {activeTab === "reviews" && (
              <>
                {reviewsLoading ? (
                  <div className="flex items-center justify-center py-12 text-zinc-400">
                    <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                  </div>
                ) : reviews.length === 0 ? (
                  <p className="py-10 text-center text-sm text-zinc-400">
                    No reviews yet.
                  </p>
                ) : (
                  <div className="mt-5 space-y-4">
                    {reviews.map((review) => {
                      const mType =
                        review.media?.type ?? review.mediaType ?? "movie";
                      const mSlug =
                        review.media?.slug ||
                        review.mediaSlug ||
                        review.media?.id ||
                        review.mediaId ||
                        "";
                      const mTitle =
                        review.media?.title ||
                        review.mediaTitle ||
                        "Untitled";
                      const mYear = review.media?.year || review.mediaYear;
                      const spoilerHidden =
                        Boolean(review.isSpoiler) &&
                        !revealedSpoilers[review.id];

                      return (
                        <article
                          key={review.id}
                          className="rounded-2xl border border-white/10 bg-zinc-950/70 p-5"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <Link
                                href={getMediaHref(mType, mSlug)}
                                className="text-sm font-bold text-amber-300 hover:underline"
                              >
                                {mTitle}
                                {mYear ? ` (${mYear})` : ""}
                              </Link>
                              <p className="mt-0.5 text-xs text-zinc-500">
                                {formatDate(review.createdAt)}
                              </p>
                            </div>

                            <span className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs font-bold text-amber-300">
                              ★ {review.rating} / 10
                            </span>
                          </div>

                          {review.title && (
                            <h3 className="mt-3 text-base font-bold text-white">
                              {review.title}
                            </h3>
                          )}

                          {review.body && (
                            <div className="mt-1.5">
                              {spoilerHidden ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedSpoilers((prev) => ({
                                      ...prev,
                                      [review.id]: true,
                                    }))
                                  }
                                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/20"
                                >
                                  <EyeOff size={13} />
                                  <span>Contains spoilers — Click to reveal</span>
                                </button>
                              ) : (
                                <p className="text-sm leading-relaxed text-zinc-300">
                                  {review.body}
                                </p>
                              )}
                            </div>
                          )}

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-3">
                            <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                              <span>👍</span>
                              <span>{review.helpfulCount} found this helpful</span>
                            </div>

                            <AdminReviewActions
                              reviewId={review.id}
                              isSpoiler={Boolean(review.isSpoiler)}
                              compact
                              onSpoilerUpdated={(reviewId, nextIsSpoiler) => {
                                setReviews((prev) =>
                                  prev.map((r) =>
                                    r.id === reviewId
                                      ? { ...r, isSpoiler: nextIsSpoiler }
                                      : r,
                                  ),
                                );
                                setRevealedSpoilers((prev) => ({
                                  ...prev,
                                  [reviewId]: false,
                                }));
                              }}
                              onDeleted={(reviewId) => {
                                setReviews((prev) =>
                                  prev.filter((r) => r.id !== reviewId),
                                );
                                setReviewsPagination((prev) => ({
                                  ...prev,
                                  totalItems: Math.max(0, prev.totalItems - 1),
                                }));
                                setStats((prev) =>
                                  prev
                                    ? {
                                        ...prev,
                                        totalReviews: Math.max(
                                          0,
                                          prev.totalReviews - 1,
                                        ),
                                      }
                                    : prev,
                                );
                              }}
                            />
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}

                {reviewsPagination.totalPages > 1 && (
                  <PaginationControls
                    page={reviewsPagination.page}
                    totalPages={reviewsPagination.totalPages}
                    disabled={reviewsLoading}
                    onPageChange={fetchReviews}
                  />
                )}
              </>
            )}

            {/* TAB 2: BOOKMARKS */}
            {activeTab === "bookmarks" && (
              <>
                {bookmarksLoading ? (
                  <div className="flex items-center justify-center py-12 text-zinc-400">
                    <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                  </div>
                ) : bookmarks.length === 0 ? (
                  <p className="py-10 text-center text-sm text-zinc-400">
                    No bookmarks yet.
                  </p>
                ) : (
                  <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4">
                    {bookmarks.map((item) => {
                      const title = item.media?.title || item.mediaId;
                      const slug = item.media?.slug || item.mediaId;
                      const year = item.media?.year;
                      const posterUrl = toPreviewPosterUrl(item.media?.poster);

                      return (
                        <Link
                          key={item.id}
                          href={getMediaHref(item.mediaType, slug)}
                          className="group overflow-hidden rounded-2xl border border-white/10 bg-zinc-950/70 transition hover:border-amber-400/40"
                        >
                          <div className="relative aspect-[2/3] w-full overflow-hidden bg-zinc-900">
                            {posterUrl ? (
                              <img
                                src={posterUrl}
                                alt={title}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-zinc-600">
                                {item.mediaType === "show" ? (
                                  <Tv size={28} />
                                ) : (
                                  <Film size={28} />
                                )}
                              </div>
                            )}
                            <span className="absolute top-2 left-2 rounded-md border border-white/10 bg-zinc-950/80 px-2 py-0.5 text-[10px] font-semibold uppercase text-zinc-300 backdrop-blur-md">
                              {item.mediaType}
                            </span>
                          </div>

                          <div className="p-3">
                            <p className="line-clamp-1 text-xs font-bold text-white group-hover:text-amber-300">
                              {title}
                            </p>
                            {year ? (
                              <p className="mt-0.5 text-[11px] text-zinc-500">
                                {year}
                              </p>
                            ) : null}
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                )}

                {bookmarksPagination.totalPages > 1 && (
                  <PaginationControls
                    page={bookmarksPagination.page}
                    totalPages={bookmarksPagination.totalPages}
                    disabled={bookmarksLoading}
                    onPageChange={fetchBookmarks}
                  />
                )}
              </>
            )}
          </section>
        )}
      </div>

      {/* Report User Modal */}
      <ReportModal
        open={reportOpen}
        targetType="user"
        targetId={profile.id}
        targetLabel={`@${profile.username}`}
        onClose={() => setReportOpen(false)}
      />
    </main>
  );
}

function PaginationControls({
  page,
  totalPages,
  disabled,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  disabled: boolean;
  onPageChange: (nextPage: number) => void;
}) {
  return (
    <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-zinc-400">
      <span>
        Page {page} of {totalPages}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled || page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-zinc-950 px-3 py-1.5 font-semibold text-zinc-300 transition hover:border-amber-400/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft size={14} />
          <span>Prev</span>
        </button>
        <button
          type="button"
          disabled={disabled || page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-zinc-950 px-3 py-1.5 font-semibold text-zinc-300 transition hover:border-amber-400/40 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <span>Next</span>
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}