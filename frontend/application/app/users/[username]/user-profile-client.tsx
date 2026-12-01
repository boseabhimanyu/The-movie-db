"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/app/context/AuthContext";
import ReportModal from "@/app/(website)/components/reports/report-modal";
import { Calendar, Flag, MessageSquare, Star, ThumbsUp } from "lucide-react";

export interface PublicUserReviewItem {
  id: string;
  mediaType: "movie" | "tv";
  mediaSlug: string;
  mediaTitle: string;
  mediaYear: number;
  rating: number;
  title: string;
  body: string;
  isSpoiler: boolean;
  helpfulCount: number;
  createdAt: string;
}

export interface PublicUserProfileData {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  bio: string;
  joinedAt: string;
  stats: {
    totalReviews: number;
    averageRating: number;
    helpfulVotes: number;
  };
  recentReviews: PublicUserReviewItem[];
}

interface UserProfileClientProps {
  profile: PublicUserProfileData;
}

function getInitials(firstName: string, lastName: string, username: string) {
  const full = `${firstName} ${lastName}`.trim();
  if (!full) return username.slice(0, 2).toUpperCase();
  const parts = full.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatDate(dateStr: string) {
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function UserProfileClient({ profile }: UserProfileClientProps) {
  const { user, isAuthenticated } = useAuth();
  const [reportOpen, setReportOpen] = useState(false);

  const fullName =
    `${profile.firstName} ${profile.lastName}`.trim() || profile.username;

  const isOwnProfile =
    Boolean(user) &&
    (user?.id === profile.id ||
      user?.username?.toLowerCase() === profile.username.toLowerCase());

  const handleOpenReport = () => {
    if (!isAuthenticated) {
      window.location.href = `/login?redirect=${encodeURIComponent(
        `/users/${profile.username}`
      )}`;
      return;
    }
    setReportOpen(true);
  };

  return (
    <main className="min-h-screen bg-zinc-950 px-4 pt-10 pb-20 text-zinc-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Profile Header Card */}
        <section className="rounded-3xl border border-white/10 bg-zinc-900/90 p-6 backdrop-blur-xl sm:p-8">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4 sm:gap-5">
              {/* Initials Avatar (No profile picture) */}
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-400/10 text-xl font-bold text-amber-300 sm:h-20 sm:w-20 sm:text-2xl">
                {getInitials(
                  profile.firstName,
                  profile.lastName,
                  profile.username
                )}
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-xl font-bold text-white sm:text-2xl">
                    {fullName}
                  </h1>
                  {isOwnProfile && (
                    <span className="rounded-md bg-amber-400/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
                      You
                    </span>
                  )}
                </div>

                <p className="mt-0.5 text-sm text-zinc-400">
                  @{profile.username}
                </p>

                <div className="mt-2 inline-flex items-center gap-1.5 text-xs text-zinc-500">
                  <Calendar size={13} />
                  <span>Joined {formatDate(profile.joinedAt)}</span>
                </div>
              </div>
            </div>

            {/* Action Button */}
            <div className="flex shrink-0 items-center gap-2">
              {isOwnProfile ? (
                <Link
                  href="/dashboard/profile"
                  className="rounded-xl border border-white/15 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-amber-400/40 hover:text-amber-300"
                >
                  Edit Profile
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenReport}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                >
                  <Flag size={13} />
                  <span>Report User</span>
                </button>
              )}
            </div>
          </div>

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
          <div className="mt-6 grid grid-cols-3 gap-3 border-t border-white/10 pt-5">
            <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <MessageSquare size={13} className="text-amber-300" />
                <span>Reviews</span>
              </div>
              <p className="mt-1.5 text-xl font-bold text-white">
                {profile.stats.totalReviews}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Star size={13} className="text-amber-300" />
                <span>Avg Rating</span>
              </div>
              <p className="mt-1.5 text-xl font-bold text-white">
                {profile.stats.averageRating.toFixed(1)}
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-4">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <ThumbsUp size={13} className="text-amber-300" />
                <span>Helpful Votes</span>
              </div>
              <p className="mt-1.5 text-xl font-bold text-white">
                {profile.stats.helpfulVotes}
              </p>
            </div>
          </div>
        </section>

        {/* Recent Public Reviews */}
        <section className="rounded-3xl border border-white/10 bg-zinc-900/90 p-6 backdrop-blur-xl">
          <div className="border-b border-white/10 pb-4">
            <h2 className="text-lg font-bold text-white">
              Recent Reviews ({profile.recentReviews.length})
            </h2>
          </div>

          {profile.recentReviews.length === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-400">
              No public reviews yet.
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {profile.recentReviews.map((review) => {
                const mediaHref =
                  review.mediaType === "tv"
                    ? `/tv/${review.mediaSlug}`
                    : `/movies/${review.mediaSlug}`;

                return (
                  <article
                    key={review.id}
                    className="rounded-2xl border border-white/10 bg-zinc-950/70 p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <Link
                          href={mediaHref}
                          className="text-sm font-bold text-amber-300 hover:underline"
                        >
                          {review.mediaTitle} ({review.mediaYear})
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
                      <p className="mt-1.5 text-sm leading-relaxed text-zinc-300">
                        {review.body}
                      </p>
                    )}

                    <div className="mt-3 flex items-center gap-1.5 text-xs text-zinc-500">
                      <span>👍</span>
                      <span>{review.helpfulCount} found this helpful</span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Report User Modal */}
      <ReportModal
        open={reportOpen}
        targetType="user"
        targetId={profile.id}
        targetLabel={`@${profile.username} (${fullName})`}
        onClose={() => setReportOpen(false)}
      />
    </main>
  );
}