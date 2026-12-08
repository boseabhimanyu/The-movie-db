import type { MetadataRoute } from "next";
import { normalizeMediaList } from "./(website)/components/home/media-types";
import type { Page } from "@/lib/types";
import type { PersonSearchResponse } from "./(website)/people/types";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:3000";
const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:8000/api/v1";

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_URL}${path}`, {
      next: { revalidate: 3600 }, // Cache sitemap for 1 hour
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE_URL, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${SITE_URL}/movies`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/shows`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${SITE_URL}/people`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
  ];

  const [
    pagesPayload,
    trendingMoviesPayload,
    popularMoviesPayload,
    trendingShowsPayload,
    popularShowsPayload,
    popularPeoplePayload,
  ] = await Promise.all([
    fetchJson<{ pages?: Page[]; data?: Page[] } | Page[]>("/pages"),
    fetchJson<unknown>("/movies/trending?limit=100&page=1"),
    fetchJson<unknown>("/movies/popular?limit=100&page=1"),
    fetchJson<unknown>("/shows/trending?limit=100&page=1"),
    fetchJson<unknown>("/shows/popular?limit=100&page=1"),
    fetchJson<PersonSearchResponse>("/people/popular?limit=100&page=1"),
  ]);

  // 1. Public CMS pages (/[slug]) — exclude registered-only pages and homepage duplicate
  const rawPages: Page[] = Array.isArray(pagesPayload)
    ? pagesPayload
    : pagesPayload?.pages ?? pagesPayload?.data ?? [];

  const cmsRoutes: MetadataRoute.Sitemap = rawPages
    .filter((p) => p.slug && p.visibility === "public" && !p.isHomepage)
    .map((p) => ({
      url: `${SITE_URL}/${encodeURIComponent(p.slug)}`,
      lastModified: p.updatedAt ? new Date(p.updatedAt) : now,
      changeFrequency: "monthly",
      priority: 0.5,
    }));

  // 2. Deduplicated Movies (/movies/[slug])
  const movieSlugs = new Set<string>();
  for (const item of [
    ...normalizeMediaList(trendingMoviesPayload, "movie"),
    ...normalizeMediaList(popularMoviesPayload, "movie"),
  ]) {
    if (item.slug) movieSlugs.add(item.slug);
  }

  const movieRoutes: MetadataRoute.Sitemap = Array.from(movieSlugs).map((slug) => ({
    url: `${SITE_URL}/movies/${encodeURIComponent(slug)}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  // 3. Deduplicated Shows (/shows/[slug])
  const showSlugs = new Set<string>();
  for (const item of [
    ...normalizeMediaList(trendingShowsPayload, "show"),
    ...normalizeMediaList(popularShowsPayload, "show"),
  ]) {
    if (item.slug) showSlugs.add(item.slug);
  }

  const showRoutes: MetadataRoute.Sitemap = Array.from(showSlugs).map((slug) => ({
    url: `${SITE_URL}/shows/${encodeURIComponent(slug)}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  // 4. Popular People (/people/[slug]) — slug lives under person.ids.slug
  const peopleRoutes: MetadataRoute.Sitemap = (popularPeoplePayload?.results ?? [])
    .map((person) => person.ids?.slug)
    .filter((slug): slug is string => Boolean(slug))
    .map((slug) => ({
      url: `${SITE_URL}/people/${encodeURIComponent(slug)}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.6,
    }));

  return [
    ...staticRoutes,
    ...cmsRoutes,
    ...movieRoutes,
    ...showRoutes,
    ...peopleRoutes,
  ];
}