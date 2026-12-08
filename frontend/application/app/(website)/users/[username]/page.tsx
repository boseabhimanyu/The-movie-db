import { cache } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import UserProfileClient, {
  type PublicUserProfileData,
} from "./user-profile-client";

interface PageProps {
  params: Promise<{ username: string }>;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000/api/v1";

const fetchPublicUserProfile = cache(
  async (rawUsername: string): Promise<PublicUserProfileData | null> => {
    const cleanUsername = decodeURIComponent(rawUsername).replace(/^@/, "").trim();
    if (!cleanUsername) return null;

    const cookieStore = await cookies();
    const cookieHeader = cookieStore.toString();

    try {
      const res = await fetch(
        `${API_BASE}/user/${encodeURIComponent(cleanUsername)}`,
        {
          cache: "no-store",
          headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
        },
      );

      if (res.status === 404) {
        return null;
      }

      if (!res.ok) {
        throw new Error(`Failed to fetch profile: ${res.status}`);
      }

      return (await res.json()) as PublicUserProfileData;
    } catch {
      return null;
    }
  },
);

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { username } = await params;
  const profile = await fetchPublicUserProfile(username);

  if (!profile) {
    return {
      title: "User Not Found",
      robots: { index: false, follow: false },
    };
  }

  const canonicalUsername = profile.username;
  const hasActivity =
    Boolean(profile.bio?.trim()) ||
    (profile.stats?.totalReviews ?? 0) > 0 ||
    (profile.stats?.totalBookmarks ?? 0) > 0;

  // Prevent indexing private profiles or empty/thin profiles
  const shouldIndex = profile.isProfilePublic && hasActivity;

  const description =
    profile.isProfilePublic && profile.bio?.trim()
      ? profile.bio.trim().slice(0, 160)
      : `Public profile, reviews, and bookmarks by @${canonicalUsername} on CineDB.`;

  return {
    title: `@${canonicalUsername} — User Profile`,
    description,
    alternates: {
      canonical: `/users/${encodeURIComponent(canonicalUsername)}`,
    },
    robots: shouldIndex
      ? { index: true, follow: true }
      : { index: false, follow: false },
  };
}

export default async function PublicUserProfilePage({ params }: PageProps) {
  const { username } = await params;
  const profile = await fetchPublicUserProfile(username);

  if (!profile) {
    notFound();
  }

  return <UserProfileClient profile={profile} />;
}