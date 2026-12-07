import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { NotificationProvider } from "@/components/notifications/notification-provider";
import { AuthProvider } from "./context/AuthContext";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || "CineVault";
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Discover Movies & TV Shows`,
    template: `%s | ${SITE_NAME}`,
  },
  description:
    "Discover trending movies and TV shows, search cast and crew, curate your personal watchlist, and share reviews.",
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} — Discover Movies & TV Shows`,
    description:
      "Discover trending movies and TV shows, search cast and crew, curate your personal watchlist, and share reviews.",
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} — Discover Movies & TV Shows`,
    description:
      "Discover trending movies and TV shows, search cast and crew, curate your personal watchlist, and share reviews.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <AuthProvider>
          <NotificationProvider>{children}</NotificationProvider>
        </AuthProvider>
      </body>
    </html>
  );
}