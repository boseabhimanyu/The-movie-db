"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  Play,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import {
  BOOKMARK_STATUS_LABELS,
  BOOKMARK_STATUS_OPTIONS,
  type BookmarkMediaType,
  type BookmarkStatus,
  useBookmarks,
} from "@/app/context/BookmarksContext";

interface BookmarkButtonProps {
  mediaType: BookmarkMediaType;
  mediaId?: string | number;
  title?: string;
  variant?: "card" | "detail";
  className?: string;
}

const DETAIL_STATUS_STYLES: Record<
  BookmarkStatus,
  {
    button: string;
    iconClass: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  will_watch: {
    button:
      "border-amber-400/50 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25",
    iconClass: "text-amber-400",
    Icon: Clock,
  },
  watching: {
    button: "border-sky-400/50 bg-sky-400/15 text-sky-300 hover:bg-sky-400/25",
    iconClass: "text-sky-400",
    Icon: Play,
  },
  watched: {
    button:
      "border-emerald-400/50 bg-emerald-400/15 text-emerald-300 hover:bg-emerald-400/25",
    iconClass: "text-emerald-400",
    Icon: CheckCircle2,
  },
};

export default function BookmarkButton({
  mediaType,
  mediaId,
  title,
  variant = "card",
  className = "",
}: BookmarkButtonProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, authLoading } = useAuth();
  const {
    isBookmarked,
    getBookmarkStatus,
    isPending,
    toggleBookmark,
    updateBookmarkStatus,
  } = useBookmarks();

  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [menuOpen]);

  if (!mediaId) return null;

  const saved = isAuthenticated && isBookmarked(mediaType, mediaId);
  const currentStatus = isAuthenticated
    ? getBookmarkStatus(mediaType, mediaId)
    : null;
  const pending = isPending(mediaType, mediaId);

  function redirectToLogin() {
    const redirectTo =
      pathname || `/${mediaType === "movie" ? "movies" : "shows"}/${mediaId}`;
    router.push(`/login?redirect=${encodeURIComponent(redirectTo)}`);
  }

  async function handleCardClick(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();

    if (authLoading || pending) return;
    if (!isAuthenticated) {
      redirectToLogin();
      return;
    }

    await toggleBookmark(mediaType, mediaId);
  }

  async function handleDetailPrimaryClick(
    e: React.MouseEvent<HTMLButtonElement>
  ) {
    e.preventDefault();
    e.stopPropagation();

    if (authLoading || pending) return;
    if (!isAuthenticated) {
      redirectToLogin();
      return;
    }

    if (!saved) {
      await toggleBookmark(mediaType, mediaId);
      return;
    }

    setMenuOpen((prev) => !prev);
  }

  async function handleSelectStatus(nextStatus: BookmarkStatus) {
    setMenuOpen(false);
    if (pending || nextStatus === currentStatus) return;
    await updateBookmarkStatus(mediaType, mediaId, nextStatus);
  }

  async function handleRemove() {
    setMenuOpen(false);
    if (pending) return;
    await toggleBookmark(mediaType, mediaId);
  }

  const label = saved
    ? `Manage ${title ?? mediaType} bookmark status`
    : `Bookmark ${title ?? mediaType}`;

  if (variant === "detail") {
    if (!saved || !currentStatus) {
      return (
        <button
          type="button"
          onClick={handleDetailPrimaryClick}
          disabled={pending}
          aria-pressed={false}
          aria-label={label}
          className={`inline-flex min-w-[168px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-amber-400/40 hover:text-amber-300 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" />
          ) : (
            <Bookmark className="h-4 w-4 shrink-0 text-amber-400" />
          )}
          <span>Bookmark</span>
        </button>
      );
    }

    const activeStyle = DETAIL_STATUS_STYLES[currentStatus];
    const ActiveIcon = activeStyle.Icon;

    return (
      <div ref={dropdownRef} className={`relative inline-block ${className}`}>
        <button
          type="button"
          onClick={handleDetailPrimaryClick}
          disabled={pending}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          aria-label={label}
          className={`inline-flex min-w-[168px] cursor-pointer items-center justify-between gap-3 whitespace-nowrap rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${activeStyle.button}`}
        >
          <span className="inline-flex items-center gap-2">
            {pending ? (
              <Loader2
                className={`h-4 w-4 shrink-0 animate-spin ${activeStyle.iconClass}`}
              />
            ) : (
              <ActiveIcon
                className={`h-4 w-4 shrink-0 ${activeStyle.iconClass}`}
              />
            )}
            <span>{BOOKMARK_STATUS_LABELS[currentStatus]}</span>
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 opacity-80 transition-transform ${
              menuOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {menuOpen && (
          <div
            role="menu"
            className="absolute right-0 bottom-full z-50 mb-2 w-52 overflow-hidden rounded-xl border border-white/15 bg-zinc-950/95 p-1.5 shadow-2xl shadow-black/80 backdrop-blur-xl"
          >
            <div className="px-2.5 py-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              Watch Status
            </div>

            {BOOKMARK_STATUS_OPTIONS.map((opt) => {
              const isSelected = opt.value === currentStatus;
              const OptIcon = DETAIL_STATUS_STYLES[opt.value].Icon;
              const optIconClass = DETAIL_STATUS_STYLES[opt.value].iconClass;

              return (
                <button
                  key={opt.value}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelectStatus(opt.value)}
                  className={`flex w-full cursor-pointer items-center justify-between whitespace-nowrap rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition ${
                    isSelected
                      ? "bg-white/10 text-white"
                      : "text-zinc-300 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <OptIcon className={`h-3.5 w-3.5 shrink-0 ${optIconClass}`} />
                    <span>{opt.label}</span>
                  </span>
                  {isSelected && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                  )}
                </button>
              );
            })}

            <div className="my-1.5 border-t border-white/10" />

            <button
              type="button"
              role="menuitem"
              onClick={handleRemove}
              className="flex w-full cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-2.5 py-2 text-left text-xs font-semibold text-rose-400 transition hover:bg-rose-500/10"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>Remove Bookmark</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={handleCardClick}
      disabled={pending}
      aria-pressed={saved}
      aria-label={label}
      title={saved ? "Bookmarked" : "Bookmark"}
      className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border backdrop-blur-md transition disabled:cursor-not-allowed ${
        saved
          ? "border-amber-400/60 bg-zinc-950/90 text-amber-400 shadow-md shadow-amber-500/10"
          : "border-white/15 bg-zinc-950/75 text-zinc-200 opacity-90 hover:border-amber-400/50 hover:text-amber-300 group-hover:opacity-100"
      } ${className}`}
    >
      {pending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
      ) : (
        <Bookmark
          className={`h-3.5 w-3.5 ${
            saved ? "fill-amber-400 text-amber-400" : ""
          }`}
        />
      )}
    </button>
  );
}