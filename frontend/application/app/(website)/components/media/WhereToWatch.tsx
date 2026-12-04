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
  mediaType: "movie" | "show";
  title: string;
  country: string;
  cached: boolean;
  verified?: boolean;
  options: StreamingOptionItem[];
}

interface WhereToWatchProps {
  mediaType: "movie" | "show";
  mediaId: string;
}

const COUNTRY_OPTIONS = [
  { code: "", label: "Auto (Detected)" },
  { code: "IN", label: "India (IN)" },
  { code: "US", label: "United States (US)" },
  { code: "GB", label: "United Kingdom (GB)" },
  { code: "CA", label: "Canada (CA)" },
  { code: "AU", label: "Australia (AU)" },
];

const GROUP_ORDER: Array<{
  key: string;
  label: string;
  types: string[];
}> = [
  { key: "stream", label: "Stream", types: ["subscription", "free"] },
  { key: "addon", label: "Channels", types: ["addon"] },
  { key: "rent", label: "Rent", types: ["rent"] },
  { key: "buy", label: "Buy", types: ["buy"] },
];

function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080/api/v1";
  return raw.replace(/\/+$/, "");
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
      .then((raw: {
        availability?: StreamingAvailabilityResponse;
        data?: StreamingAvailabilityResponse;
      } & StreamingAvailabilityResponse) => {
        const payload = raw?.availability ?? raw?.data ?? raw;
        setData(payload);
      })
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

  const groupedOptions = useMemo(() => {
    const options = data?.options ?? [];
    if (options.length === 0) return [];

    return GROUP_ORDER.map((group) => ({
      ...group,
      items: options.filter((opt) =>
        group.types.includes((opt.type || "").toLowerCase())
      ),
    })).filter((group) => group.items.length > 0);
  }, [data?.options]);

  // Subtle skeleton placeholder while loading initial check
  if (loading && !data) {
    return (
      <div className="mt-4 rounded-2xl border border-white/10 bg-zinc-900/70 px-6 py-4 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div className="h-4 w-36 animate-pulse rounded bg-white/10" />
          <div className="h-7 w-28 animate-pulse rounded-lg bg-white/5" />
        </div>
        <div className="mt-3 flex gap-3">
          <div className="h-12 w-36 animate-pulse rounded-xl bg-white/5" />
          <div className="h-12 w-36 animate-pulse rounded-xl bg-white/5" />
        </div>
      </div>
    );
  }

  // Hide completely when unverified/unavailable and no country override was chosen
  const options = data?.options ?? [];
  if (!loading && options.length === 0 && !data?.verified && !selectedCountry) {
    return null;
  }

  const activeRegion = data?.country || selectedCountry || "IN";

  return (
    <div className="mt-4 rounded-2xl border border-white/10 bg-zinc-900/90 px-6 py-4 backdrop-blur-xl">
      {/* Header Row: Title + Region Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          <h2 className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
            Where to Watch
          </h2>
          <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-zinc-400">
            {activeRegion}
          </span>
        </div>

        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <span>Region:</span>
          <select
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value)}
            aria-label="Select streaming region"
            className="rounded-lg border border-white/15 bg-zinc-950/90 px-2.5 py-1 text-xs font-medium text-zinc-200 transition hover:border-amber-400/50 focus:border-amber-400 focus:outline-none"
          >
            {COUNTRY_OPTIONS.map((c) => (
              <option key={c.code || "auto"} value={c.code}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Body: Grouped Provider Pills or Confirmed Regional Notice */}
      {loading ? (
        <div className="mt-3 flex gap-3">
          <div className="h-12 w-36 animate-pulse rounded-xl bg-white/5" />
          <div className="h-12 w-36 animate-pulse rounded-xl bg-white/5" />
        </div>
      ) : groupedOptions.length === 0 ? (
        <p className="mt-3 text-xs text-zinc-400">
          No streaming, rental, or purchase options currently listed in{" "}
          <span className="font-semibold text-zinc-300">{activeRegion}</span>.
        </p>
      ) : (
        <div className="mt-3.5 space-y-3">
          {groupedOptions.map((group) => (
            <div
              key={group.key}
              className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4"
            >
              <span className="w-20 shrink-0 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                {group.label}
              </span>

              <div className="flex flex-wrap items-center gap-2.5">
                {group.items.map((opt, idx) => {
                  const logoUrl = opt.logoDark || opt.logoLight || "";
                  const logoKey = `${opt.serviceId}-${idx}`;
                  const showLogo = Boolean(logoUrl) && !brokenLogos[logoKey];
                  const href = opt.videoLink || opt.link;

                  const subLabel =
                    opt.type === "free"
                      ? "Free"
                      : opt.type === "addon" && opt.addonName
                        ? `via ${opt.addonName}`
                        : opt.price
                          ? opt.price
                          : opt.quality
                            ? opt.quality
                            : "";

                  return (
                    <a
                      key={`${opt.serviceId}-${opt.type}-${idx}`}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer nofollow sponsored"
                      title={`Watch on ${opt.serviceName}${subLabel ? ` (${subLabel})` : ""}`}
                      className="group inline-flex items-center gap-2.5 rounded-xl border border-white/10 bg-zinc-950/80 px-3.5 py-2 text-left transition hover:border-amber-400/50 hover:bg-zinc-900"
                    >
                      {showLogo ? (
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
                          className="h-6 w-auto max-w-[72px] object-contain"
                        />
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
                        {(subLabel || (opt.price && opt.quality)) && (
                          <span className="text-[11px] leading-tight text-zinc-400">
                            {opt.price && opt.quality
                              ? `${opt.price} • ${opt.quality}`
                              : subLabel}
                          </span>
                        )}
                      </div>

                      <span className="ml-0.5 text-xs text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-amber-300">
                        ↗
                      </span>
                    </a>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}