"use client";

import React, { useEffect, useState } from "react";

interface PosterLightboxProps {
  isOpen: boolean;
  title: string;
  posters: string[];
  initialIndex?: number;
  onClose: () => void;
}

function toPreviewUrl(url: string): string {
  if (!url) return "";
  if (url.includes("assets.fanart.tv/fanart/")) {
    return url.replace("assets.fanart.tv/fanart/", "assets.fanart.tv/preview/");
  }
  if (url.includes("image.tmdb.org/t/p/original/")) {
    return url.replace("/t/p/original/", "/t/p/w300/");
  }
  return url;
}

function toFullUrl(url: string): string {
  if (!url) return "";
  if (url.includes("assets.fanart.tv/preview/")) {
    return url.replace("assets.fanart.tv/preview/", "assets.fanart.tv/fanart/");
  }
  return url;
}

export default function PosterLightbox({
  isOpen,
  title,
  posters,
  initialIndex = 0,
  onClose,
}: PosterLightboxProps) {
  const [activeIndex, setActiveIndex] = useState(initialIndex);

  useEffect(() => {
    setActiveIndex(initialIndex);
  }, [initialIndex, isOpen]);

  useEffect(() => {
    if (!isOpen || posters.length === 0) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (posters.length > 1) {
        if (e.key === "ArrowRight") {
          setActiveIndex((prev) => (prev + 1) % posters.length);
        } else if (e.key === "ArrowLeft") {
          setActiveIndex((prev) => (prev - 1 + posters.length) % posters.length);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, posters.length, onClose]);

  if (!isOpen || posters.length === 0) return null;

  const currentFullUrl = toFullUrl(posters[activeIndex] ?? posters[0]);
  const hasMultiple = posters.length > 1;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${title} poster gallery`}
    >
      {/* Top Bar: Counter + Close */}
      <div
        className="mb-3 flex w-full max-w-4xl items-center justify-between text-sm text-zinc-300"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="font-medium text-zinc-200">
          {title}
          {hasMultiple && (
            <span className="ml-2 rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-xs text-zinc-400">
              {activeIndex + 1} / {posters.length}
            </span>
          )}
        </span>

        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-amber-400/50 hover:text-amber-300"
        >
          ✕ Close
        </button>
      </div>

      {/* Main Poster Stage */}
      <div
        className="relative flex max-h-[75vh] w-full max-w-4xl items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={() =>
              setActiveIndex((prev) => (prev - 1 + posters.length) % posters.length)
            }
            aria-label="Previous poster"
            className="absolute left-2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-zinc-950/85 text-lg font-bold text-white backdrop-blur-md transition hover:border-amber-400/60 hover:text-amber-300"
          >
            ‹
          </button>
        )}

        <img
          src={currentFullUrl}
          alt={`${title} poster ${activeIndex + 1}`}
          className="max-h-[75vh] w-auto rounded-2xl border border-white/15 object-contain shadow-2xl"
        />

        {hasMultiple && (
          <button
            type="button"
            onClick={() => setActiveIndex((prev) => (prev + 1) % posters.length)}
            aria-label="Next poster"
            className="absolute right-2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-zinc-950/85 text-lg font-bold text-white backdrop-blur-md transition hover:border-amber-400/60 hover:text-amber-300"
          >
            ›
          </button>
        )}
      </div>

      {/* Thumbnail Strip (only when more than 1 poster exists from the primary source) */}
      {hasMultiple && (
        <div
          className="mt-4 flex max-w-full gap-2.5 overflow-x-auto px-2 py-1"
          onClick={(e) => e.stopPropagation()}
        >
          {posters.map((url, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <button
                key={`${url}-${idx}`}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`relative h-16 w-11 shrink-0 overflow-hidden rounded-lg border transition ${
                  isSelected
                    ? "scale-105 border-amber-400 ring-2 ring-amber-400/50"
                    : "border-white/15 opacity-60 hover:opacity-100"
                }`}
              >
                <img
                  src={toPreviewUrl(url)}
                  alt={`Poster thumbnail ${idx + 1}`}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}