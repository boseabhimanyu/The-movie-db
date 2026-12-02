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
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1";

async function fetchPublicUserProfile(
  rawUsername: string,
): Promise<PublicUserProfileData | null> {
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
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { username } = await params;
  const clean = decodeURIComponent(username).replace(/^@/, "").trim();

  return {
    title: `@${clean} — User Profile`,
    description: `Public profile, reviews, and bookmarks by @${clean}.`,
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