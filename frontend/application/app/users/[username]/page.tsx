import type { Metadata } from "next";
import UserProfileClient, {
  type PublicUserProfileData,
} from "./user-profile-client";

interface PageProps {
  params: Promise<{ username: string }>;
}

function getDummyUserProfile(rawUsername: string): PublicUserProfileData {
  const cleanUsername = decodeURIComponent(rawUsername).replace(/^@/, "");

  return {
    id: "67483a1b9c2d4e5f6a7b8c99", // Placeholder ObjectID until backend endpoint is live
    username: cleanUsername || "rana",
    firstName: "Rana",
    lastName: "Das",
    bio: "Sci-fi enthusiast, late-night thriller watcher, and unapologetic defender of practical effects.",
    joinedAt: "2025-08-14T10:30:00Z",
    stats: {
      totalReviews: 24,
      averageRating: 7.8,
      helpfulVotes: 63,
    },
    recentReviews: [
      {
        id: "67483a1b9c2d4e5f6a7b8d01",
        mediaType: "movie",
        mediaSlug: "dune-part-two",
        mediaTitle: "Dune: Part Two",
        mediaYear: 2024,
        rating: 9,
        title: "Pure theatrical scale done right",
        body: "The sound design and desert cinematography pull you in from the first frame. Every sequence feels earned rather than rushed.",
        isSpoiler: false,
        helpfulCount: 18,
        createdAt: "2026-11-12T18:20:00Z",
      },
      {
        id: "67483a1b9c2d4e5f6a7b8d02",
        mediaType: "movie",
        mediaSlug: "arrival",
        mediaTitle: "Arrival",
        mediaYear: 2016,
        rating: 10,
        title: "Still the smartest sci-fi film of the decade",
        body: "Rewatching it changes the emotional weight of every single opening scene once you understand how language reshapes perception.",
        isSpoiler: false,
        helpfulCount: 31,
        createdAt: "2026-10-03T14:05:00Z",
      },
    ],
  };
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { username } = await params;
  const clean = decodeURIComponent(username).replace(/^@/, "");

  return {
    title: `@${clean} — User Profile`,
    description: `Public profile and reviews by @${clean}.`,
  };
}

export default async function PublicUserProfilePage({ params }: PageProps) {
  const { username } = await params;

  // Future backend swap:
  // const res = await fetch(`${API_BASE}/users/${encodeURIComponent(username)}`, { cache: "no-store" });
  const profile = getDummyUserProfile(username);

  return <UserProfileClient profile={profile} />;
}