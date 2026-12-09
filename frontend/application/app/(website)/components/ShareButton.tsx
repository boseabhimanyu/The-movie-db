"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Share2, Smartphone } from "lucide-react";

type ShareButtonProps = {
  title: string;
  text?: string;
  /** Relative path like "/movies/inception-2010" or full URL */
  url?: string;
  variant?: "default" | "compact";
  /** Use "up" inside bottom hero bars so menus never clip below the section */
  direction?: "up" | "down";
  className?: string;
};

export default function ShareButton({
  title,
  text,
  url,
  variant = "default",
  direction = "up",
  className = "",
}: ShareButtonProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [canNativeShare, setCanNativeShare] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const baseUrl = (
      process.env.NEXT_PUBLIC_SITE_URL || window.location.origin
    ).replace(/\/$/, "");

    setShareUrl(
      url
        ? url.startsWith("http")
          ? url
          : `${baseUrl}${url}`
        : `${baseUrl}${window.location.pathname}`
    );

    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function"
    );
  }, [url]);

  useEffect(() => {
    if (!open) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const shareText = text || `${title} — CineDB`;
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedText = encodeURIComponent(shareText);

  async function handleCopyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const input = document.createElement("input");
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
    }
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setOpen(false);
    }, 1200);
  }

  async function handleNativeShare() {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title,
        text: shareText,
        url: shareUrl,
      });
      setOpen(false);
    } catch {
      // Ignore user cancel
    }
  }

  const menuPositionClass =
    direction === "up" ? "bottom-full mb-2" : "top-full mt-2";

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Share ${title}`}
        className={
          variant === "compact"
            ? "inline-flex cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/5 p-2.5 text-zinc-200 transition hover:border-amber-400/40 hover:bg-amber-400/10 hover:text-amber-300"
            : "inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white transition hover:border-amber-400/40 hover:bg-amber-400/10 hover:text-amber-300"
        }
      >
        <Share2 className="h-4 w-4 text-amber-400" />
        {variant === "default" && <span>Share</span>}
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute right-0 z-50 w-48 overflow-hidden rounded-xl border border-white/15 bg-zinc-900/95 py-1.5 shadow-2xl shadow-black/80 backdrop-blur-xl ${menuPositionClass}`}
        >
          <a
            role="menuitem"
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 hover:text-white"
          >
            <span className="inline-flex h-4 w-4 items-center justify-center font-bold text-blue-400">
              f
            </span>
            <span>Facebook</span>
          </a>

          <a
            role="menuitem"
            href={`https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 hover:text-white"
          >
            <span className="inline-flex h-4 w-4 items-center justify-center font-bold text-zinc-100">
              𝕏
            </span>
            <span>X (Twitter)</span>
          </a>

          <button
            type="button"
            role="menuitem"
            onClick={handleCopyLink}
            className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-zinc-200 transition hover:bg-white/10 hover:text-white"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                <span className="text-emerald-300">Link copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-amber-400" />
                <span>Copy Link</span>
              </>
            )}
          </button>

          {canNativeShare && (
            <>
              <div className="my-1 h-px bg-white/10" />
              <button
                type="button"
                role="menuitem"
                onClick={handleNativeShare}
                className="flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-zinc-300 transition hover:bg-white/10 hover:text-white"
              >
                <Smartphone className="h-4 w-4 text-zinc-400" />
                <span>More options…</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}