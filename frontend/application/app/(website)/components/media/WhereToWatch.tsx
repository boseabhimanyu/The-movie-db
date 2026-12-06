"use client";

import React, { useEffect, useMemo, useState } from "react";

export interface StreamingOptionItem {
  serviceId: string;
  serviceName: string;
  type: "subscription" | "free" | "addon" | "rent" | "buy" | string;
  link: string;
  videoLink?: string;
  quality?: string;
  price?: string;
  currency?: string;
  addonName?: string;
  logoLight?: string;
  logoDark?: string;
}

interface StreamingAvailabilityResponse {
  enabled?: boolean;
  mediaType: "movie" | "show";
  title?: string;
  country: string;
  availableCountries?: string[];
  cached: boolean;
  verified?: boolean;
  options: StreamingOptionItem[];
}

interface WhereToWatchProps {
  mediaType: "movie" | "show";
  mediaId: string;
}

const TYPE_PRIORITY: Record<string, number> = {
  subscription: 0,
  free: 1,
  addon: 2,
  rent: 3,
  buy: 4,
};

const TYPE_BADGE: Record<string, string> = {
  subscription: "Stream",
  free: "Free",
  addon: "Channel",
  rent: "Rent",
  buy: "Buy",
};

function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1";
  return raw.replace(/\/+$/, "");
}

function formatCountryLabel(code: string): string {
  const upper = code.toUpperCase();
  try {
    const displayNames = new Intl.DisplayNames(["en"], { type: "region" });
    const name = displayNames.of(upper);
    if (name && name !== upper) {
      return `${name} (${upper})`;
    }
  } catch {
    // Fallback to raw ISO code if Intl.DisplayNames is unavailable
  }
  return upper;
}

export default function WhereToWatch({
  mediaType,
  mediaId,
}: WhereToWatchProps) {
  const [selectedCountry, setSelectedCountry] = useState<string>("");
  const [data, setData] = useState<StreamingAvailabilityResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!mediaId) return;

    const controller = new AbortController();
    setLoading(true);
    setBrokenLogos({});

    const segment = mediaType === "show" ? "shows" : "movies";
    const query = selectedCountry
      ? `?country=${encodeURIComponent(selectedCountry)}`
      : "";
    const url = `${getApiBaseUrl()}/${segment}/${encodeURIComponent(mediaId)}/streaming${query}`;

    fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.json();
      })
      .then(
        (
          raw: {
            availability?: StreamingAvailabilityResponse;
            data?: StreamingAvailabilityResponse;
          } & StreamingAvailabilityResponse
        ) => {
          const payload = raw?.availability ?? raw?.data ?? raw;
          setData(payload);
        }
      )
      .catch((err) => {
        if (err?.name !== "AbortError") {
          setData(null);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [mediaType, mediaId, selectedCountry]);

  const sortedOptions = useMemo(() => {
    const options = data?.options ?? [];
    if (options.length === 0) return [];

    return [...options].sort((a, b) => {
      const pa = TYPE_PRIORITY[(a.type || "").toLowerCase()] ?? 99;
      const pb = TYPE_PRIORITY[(b.type || "").toLowerCase()] ?? 99;
      return pa - pb;
    });
  }, [data?.options]);

  const countryList = useMemo(() => {
    const set = new Set<string>();
    for (const code of data?.availableCountries ?? []) {
      const clean = (code || "").trim().toUpperCase();
      if (clean.length === 2) set.add(clean);
    }
    if (data?.country && data.country.length === 2) {
      set.add(data.country.toUpperCase());
    }
    if (selectedCountry && selectedCountry.length === 2) {
      set.add(selectedCountry.toUpperCase());
    }

    return Array.from(set)
      .map((code) => ({
        code,
        label: formatCountryLabel(code),
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [data?.availableCountries, data?.country, selectedCountry]);

  // Skeleton placeholder while loading initial check
  if (loading && !data) {
    return (
      <div className="mt-4 min-h-[168px] rounded-2xl border border-white/10 bg-zinc-900/70 px-6 py-5 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div className="h-4 w-36 animate-pulse rounded bg-white/10" />
          <div className="h-8 w-36 animate-pulse rounded-lg bg-white/5" />
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          <div className="h-14 w-44 animate-pulse rounded-xl bg-white/5" />
          <div className="h-14 w-44 animate-pulse rounded-xl bg-white/5" />
          <div className="h-14 w-44 animate-pulse rounded-xl bg-white/5" />
        </div>
      </div>
    );
  }

  // Switch 1: Master visibility disabled from admin settings
  if (!loading && data?.enabled === false) {
    return null;
  }

  // Hide completely when unverified/unavailable and no country override was chosen
  if (!loading && sortedOptions.length === 0 && !data?.verified && !selectedCountry) {
    return null;
  }

  const activeRegion = data?.country || selectedCountry || "IN";

  return (
    <div className="mt-4 min-h-[168px] rounded-2xl border border-white/10 bg-zinc-900/90 px-6 py-5 backdrop-blur-xl">
      {/* Header Row: Title + Dynamic Region Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          <h2 className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
            Where to Watch
          </h2>
          <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-zinc-400">
            {activeRegion}
          </span>
          {countryList.length > 0 && (
            <span className="text-[11px] text-zinc-500">
              • {countryList.length}{" "}
              {countryList.length === 1 ? "region" : "regions"}
            </span>
          )}
        </div>

        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <span>Region:</span>
          <select
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value)}
            aria-label="Select streaming region"
            className="max-w-[220px] rounded-lg border border-white/15 bg-zinc-950/90 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-400/50 focus:border-amber-400 focus:outline-none"
          >
            <option value="">
              Auto ({data?.country ? formatCountryLabel(data.country) : "Detected"})
            </option>
            {countryList.map((c) => (
              <option key={c.code} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Wrapped Provider Grid (No Horizontal Scrolling) */}
      {loading ? (
        <div className="mt-4 flex flex-wrap gap-3">
          <div className="h-14 w-44 animate-pulse rounded-xl bg-white/5" />
          <div className="h-14 w-44 animate-pulse rounded-xl bg-white/5" />
          <div className="h-14 w-44 animate-pulse rounded-xl bg-white/5" />
        </div>
      ) : sortedOptions.length === 0 ? (
        <div className="mt-5 flex min-h-[76px] items-center">
          <p className="text-xs text-zinc-400">
            No streaming, rental, or purchase options currently listed in{" "}
            <span className="font-semibold text-zinc-300">
              {formatCountryLabel(activeRegion)}
            </span>
            .
          </p>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3 overflow-x-hidden">
          {sortedOptions.map((opt, idx) => {
            const normalizedType = (opt.type || "").toLowerCase();
            const logoUrl = opt.logoDark || opt.logoLight || "";
            const logoKey = `${opt.serviceId}-${normalizedType}-${idx}`;
            const showLogo = Boolean(logoUrl) && !brokenLogos[logoKey];
            const href = opt.videoLink || opt.link;

            const badgeLabel = TYPE_BADGE[normalizedType] || opt.type || "Watch";
            const detailParts: string[] = [badgeLabel];
            if (normalizedType === "addon" && opt.addonName) {
              detailParts.push(`via ${opt.addonName}`);
            } else if (opt.price) {
              detailParts.push(opt.price);
            }
            if (opt.quality && normalizedType !== "free") {
              detailParts.push(opt.quality);
            }
            const subLabel = detailParts.join(" • ");

            return (
              <a
                key={logoKey}
                href={href}
                target="_blank"
                rel="noopener noreferrer nofollow sponsored"
                title={`Watch on ${opt.serviceName} (${subLabel})`}
                className="group inline-flex min-h-[54px] items-center gap-3 rounded-xl border border-white/10 bg-zinc-950/85 px-4 py-2.5 text-left transition hover:border-amber-400/50 hover:bg-zinc-900"
              >
                {showLogo ? (
                  <div className="flex h-7 w-12 shrink-0 items-center justify-center overflow-hidden">
                    <img
                      src={logoUrl}
                      alt={opt.serviceName}
                      loading="lazy"
                      onError={() =>
                        setBrokenLogos((prev) => ({
                          ...prev,
                          [logoKey]: true,
                        }))
                      }
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ) : (
                  <span className="text-xs font-bold text-white group-hover:text-amber-300">
                    {opt.serviceName}
                  </span>
                )}

                <div className="flex flex-col">
                  {showLogo && (
                    <span className="text-xs leading-tight font-semibold text-zinc-100 group-hover:text-amber-300">
                      {opt.serviceName}
                    </span>
                  )}
                  <span className="mt-0.5 text-[11px] leading-tight text-zinc-400">
                    {subLabel}
                  </span>
                </div>

                <span className="ml-1 text-xs text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-amber-300">
                  ↗
                </span>
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}