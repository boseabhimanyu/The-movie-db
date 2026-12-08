import { cache } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import MovieDetailClient from "./movie-detail-client";
import type { MovieDetail, MovieReviewsResponse } from "../../components/media/types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1";

interface PageProps {
  params: Promise<{ slug: string }>;
}

const fetchMovie = cache(async (slug: string): Promise<MovieDetail | null> => {
  try {
    const res = await fetch(`${API_BASE}/movies/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = await res.json();
    const movie = data?.movie ?? data;
    return movie?.title ? movie : null;
  } catch {
    return null;
  }
});

async function fetchInitialReviews(
  slug: string,
  cookieHeader: string,
): Promise<MovieReviewsResponse> {
  const fallback: MovieReviewsResponse = {
    stats: {
      mediaType: "movie",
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
      limit: 10,
      totalPages: 1,
      totalItems: 0,
    },
  };

  try {
    const res = await fetch(
      `${API_BASE}/movies/${encodeURIComponent(slug)}/reviews?page=1&limit=10`,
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
  const movie = await fetchMovie(slug);

  if (!movie) {
    return {
      title: "Movie Not Found",
      robots: { index: false, follow: false },
    };
  }

  const canonicalSlug = movie.ids?.slug || slug;
  const title = movie.year ? `${movie.title} (${movie.year})` : movie.title;
  const description =
    movie.overview?.trim().slice(0, 160) ||
    `Details, cast, ratings, and reviews for ${movie.title} on CineDB.`;
  const ogImage = movie.artwork?.backdrop || movie.artwork?.poster;

  return {
    title,
    description,
    alternates: {
      canonical: `/movies/${encodeURIComponent(canonicalSlug)}`,
    },
    openGraph: {
      title,
      description,
      type: "video.movie",
      ...(ogImage ? { images: [{ url: ogImage, alt: movie.title }] } : {}),
    },
    twitter: {
      card: ogImage ? "summary_large_image" : "summary",
      title,
      description,
      ...(ogImage ? { images: [ogImage] } : {}),
    },
  };
}

export default async function MovieDetailPage({ params }: PageProps) {
  const { slug } = await params;
  const cookieStore = await cookies();
  const cookieHeader = cookieStore.toString();

  const [movie, initialReviews] = await Promise.all([
    fetchMovie(slug),
    fetchInitialReviews(slug, cookieHeader),
  ]);

  if (!movie) {
    notFound();
  }

  const ratingValue =
    initialReviews.stats.totalRatings > 0
      ? initialReviews.stats.averageRating
      : movie.rating;
  const ratingCount =
    initialReviews.stats.totalRatings > 0
      ? initialReviews.stats.totalRatings
      : movie.votes;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Movie",
    name: movie.title,
    ...(movie.overview ? { description: movie.overview } : {}),
    ...(movie.artwork?.poster ? { image: movie.artwork.poster } : {}),
    ...(movie.released ? { datePublished: movie.released } : {}),
    ...(movie.runtime > 0 ? { duration: `PT${movie.runtime}M` } : {}),
    ...(movie.genres?.length ? { genre: movie.genres } : {}),
    ...(movie.certification ? { contentRating: movie.certification } : {}),
    ...(movie.credits?.directors?.length
      ? {
          director: movie.credits.directors.slice(0, 5).map((person) => ({
            "@type": "Person",
            name: person.name,
          })),
        }
      : {}),
    ...(movie.credits?.cast?.length
      ? {
          actor: movie.credits.cast.slice(0, 10).map((person) => ({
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
      <MovieDetailClient
        movie={movie}
        initialReviews={initialReviews}
        apiBase={API_BASE}
      />
    </>
  );
}