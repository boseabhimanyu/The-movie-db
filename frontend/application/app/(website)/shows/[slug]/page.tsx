import { cache } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import ShowDetailClient from "./sections/show-detail-client";
import type { ShowDetail, ShowReviewsResponse } from "../../components/media/types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1";

interface PageProps {
  params: Promise<{ slug: string }>;
}

const fetchShow = cache(async (slug: string): Promise<ShowDetail | null> => {
  try {
    const res = await fetch(`${API_BASE}/shows/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = await res.json();
    const show = data?.show ?? data;
    return show?.title ? show : null;
  } catch {
    return null;
  }
});

async function fetchInitialReviews(
  slug: string,
  cookieHeader: string,
): Promise<ShowReviewsResponse> {
  const fallback: ShowReviewsResponse = {
    stats: {
      mediaType: "show",
      mediaId: "",
      averageRating: 0,
      totalRatings: 0,
      totalReviews: 0,
      distribution: {},
    },
    myReview: null,
    results: [],
    pagination: {
      page: 1,
      limit: 5,
      totalPages: 1,
      totalItems: 0,
    },
  };

  try {
    const res = await fetch(
      `${API_BASE}/shows/${encodeURIComponent(slug)}/reviews?page=1&limit=5`,
      {
        cache: "no-store",
        headers: cookieHeader ? { Cookie: cookieHeader } : undefined,
      },
    );
    if (!res.ok) return fallback;
    const data = await res.json();
    return {
      stats: data.stats ?? fallback.stats,
      myReview: data.myReview ?? null,
      results: Array.isArray(data.results) ? data.results : [],
      pagination: data.pagination ?? fallback.pagination,
    };
  } catch {
    return fallback;
  }
}

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const show = await fetchShow(slug);

  if (!show) {
    return {
      title: "Show Not Found",
      robots: { index: false, follow: false },
    };
  }

  const canonicalSlug = show.ids?.slug || slug;
  const title = show.year ? `${show.title} (${show.year})` : show.title;
  const description =
    show.overview?.trim().slice(0, 160) ||
    `Details, seasons, cast, ratings, and reviews for ${show.title} on CineDB.`;
  const ogImage = show.artwork?.backdrop || show.artwork?.poster;

  return {
    title,
    description,
    alternates: {
      canonical: `/shows/${encodeURIComponent(canonicalSlug)}`,
    },
    openGraph: {
      title,
      description,
      type: "video.tv_show",
      ...(ogImage ? { images: [{ url: ogImage, alt: show.title }] } : {}),
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title,
      description,
      ...(ogImage ? { images: [ogImage] } : {}),
    },
  };
}

export default async function ShowDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const cookieStore = await cookies();
  const cookieHeader = cookieStore.toString();

  const [show, initialReviews] = await Promise.all([
    fetchShow(slug),
    fetchInitialReviews(slug, cookieHeader),
  ]);

  if (!show) {
    notFound();
  }

  const ratingValue =
    initialReviews.stats.totalRatings > 0
      ? initialReviews.stats.averageRating
      : show.rating ?? 0;
  const ratingCount =
    initialReviews.stats.totalRatings > 0
      ? initialReviews.stats.totalRatings
      : show.votes ?? 0;

  const seasonCount = show.seasons?.filter((s) => s.number > 0).length;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "TVSeries",
    name: show.title,
    ...(show.overview ? { description: show.overview } : {}),
    ...(show.artwork?.poster ? { image: show.artwork.poster } : {}),
    ...(show.firstAired ? { startDate: show.firstAired } : {}),
    ...(show.genres?.length ? { genre: show.genres } : {}),
    ...(show.certification ? { contentRating: show.certification } : {}),
    ...(seasonCount && seasonCount > 0 ? { numberOfSeasons: seasonCount } : {}),
    ...(show.airedEpisodes && show.airedEpisodes > 0
      ? { numberOfEpisodes: show.airedEpisodes }
      : {}),
    ...(show.credits?.cast?.length
      ? {
          actor: show.credits.cast.slice(0, 10).map((person) => ({
            "@type": "Person",
            name: person.name,
          })),
        }
      : {}),
    ...(ratingValue > 0 && ratingCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(ratingValue.toFixed(1)),
            bestRating: 10,
            worstRating: 1,
            ratingCount,
          },
        }
      : {}),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <ShowDetailClient
        show={show}
        initialReviews={initialReviews}
        apiBase={API_BASE}
      />
    </>
  );
}