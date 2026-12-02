"use client";

import { useState } from "react";
import { AlertTriangle, EyeOff, Trash2 } from "lucide-react";
import { useAuth } from "@/app/context/AuthContext";
import {
  adminDeleteReview,
  adminSetReviewSpoiler,
} from "@/lib/admin-reviews";

interface AdminReviewActionsProps {
  reviewId: string;
  isSpoiler: boolean;
  onSpoilerUpdated?: (reviewId: string, nextIsSpoiler: boolean) => void;
  onDeleted?: (reviewId: string) => void;
  compact?: boolean;
  variant?: "dark" | "light";
}

export function AdminReviewActions({
  reviewId,
  isSpoiler,
  onSpoilerUpdated,
  onDeleted,
  compact = false,
  variant = "dark",
}: AdminReviewActionsProps) {
  const { user } = useAuth();
  const [busyAction, setBusyAction] = useState<"spoiler" | "delete" | null>(
    null,
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  if (user?.role !== "admin") return null;

  async function handleToggleSpoiler() {
    if (busyAction) return;
    setBusyAction("spoiler");
    try {
      const next = !isSpoiler;
      await adminSetReviewSpoiler(reviewId, next);
      onSpoilerUpdated?.(reviewId, next);
    } catch (err) {
      console.error("Failed to update spoiler status:", err);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDelete() {
    if (busyAction) return;
    setBusyAction("delete");
    try {
      await adminDeleteReview(reviewId);
      onDeleted?.(reviewId);
    } catch (err) {
      console.error("Failed to delete review:", err);
      setConfirmingDelete(false);
    } finally {
      setBusyAction(null);
    }
  }

  const isLight = variant === "light";

  const spoilerBtnClass = isSpoiler
    ? isLight
      ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
      : "border-amber-400/40 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25"
    : isLight
      ? "border-slate-300 bg-white text-slate-700 hover:border-amber-400 hover:text-amber-800"
      : "border-slate-600/50 bg-slate-800/70 text-slate-300 hover:border-amber-400/40 hover:text-amber-300";

  const deleteBtnClass = isLight
    ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
    : "border-rose-500/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20";

  const confirmBoxClass = isLight
    ? "border-rose-300 bg-rose-50 text-rose-800"
    : "border-rose-500/50 bg-rose-950/80 text-rose-200";

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        disabled={busyAction !== null}
        onClick={handleToggleSpoiler}
        title={isSpoiler ? "Unmark spoiler" : "Mark review as spoiler"}
        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition disabled:opacity-50 ${spoilerBtnClass}`}
      >
        <EyeOff size={12} />
        <span>
          {busyAction === "spoiler"
            ? "Saving..."
            : isSpoiler
              ? "Spoiler Marked"
              : compact
                ? "Spoiler"
                : "Mark Spoiler"}
        </span>
      </button>

      {!confirmingDelete ? (
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => setConfirmingDelete(true)}
          title="Delete review"
          className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition disabled:opacity-50 ${deleteBtnClass}`}
        >
          <Trash2 size={12} />
          <span>{compact ? "Delete" : "Delete Review"}</span>
        </button>
      ) : (
        <div
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] ${confirmBoxClass}`}
        >
          <AlertTriangle
            size={12}
            className={isLight ? "text-rose-600" : "text-rose-400"}
          />
          <span>Confirm?</span>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={handleDelete}
            className={`cursor-pointer font-semibold underline disabled:opacity-50 ${
              isLight
                ? "text-rose-700 hover:text-rose-900"
                : "text-rose-300 hover:text-white"
            }`}
          >
            {busyAction === "delete" ? "..." : "Yes"}
          </button>
          <span className="opacity-50">/</span>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => setConfirmingDelete(false)}
            className={`cursor-pointer ${
              isLight
                ? "text-slate-600 hover:text-slate-900"
                : "text-slate-300 hover:text-white"
            }`}
          >
            No
          </button>
        </div>
      )}
    </div>
  );
}