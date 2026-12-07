import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "My Bookmarks", // Renders as "My Bookmarks | CineVault" initially
  description: "View and manage your saved movies and TV shows watchlist.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function BookmarksLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}