"use client";

import React, { useState } from "react";
import api from "@/lib/api";
import { Check, Copy, Flag, X } from "lucide-react";

export type ReportTargetType = "review" | "user";

interface ReportModalProps {
  open: boolean;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel?: string;
  onClose: () => void;
}

const REVIEW_REASONS = [
  { value: "spam", label: "Spam or self-promotion" },
  { value: "spoilers", label: "Unmarked spoilers" },
  { value: "harassment", label: "Harassment or personal attacks" },
  { value: "hate_speech", label: "Hate speech or discrimination" },
  { value: "inappropriate_content", label: "Explicit or inappropriate content" },
  { value: "off_topic", label: "Off-topic or irrelevant" },
  { value: "other", label: "Other" },
] as const;

const USER_REASONS = [
  { value: "offensive_bio_or_username", label: "Offensive bio or username" },
  { value: "harassment", label: "Harassment" },
  { value: "hate_speech", label: "Hate speech" },
  { value: "spam", label: "Spam" },
  { value: "impersonation", label: "Impersonation" },
  { value: "other", label: "Other" },
] as const;

export default function ReportModal({
  open,
  targetType,
  targetId,
  targetLabel,
  onClose,
}: ReportModalProps) {
  const reasons = targetType === "review" ? REVIEW_REASONS : USER_REASONS;

  const [reason, setReason] = useState<string>(reasons[0].value);
  const [description, setDescription] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [reportCode, setReportCode] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  if (!open) return null;

  const resetAndClose = () => {
    setReason(reasons[0].value);
    setDescription("");
    setError(null);
    setReportCode(null);
    setCopied(false);
    onClose();
  };

  const handleCopyCode = async () => {
    if (!reportCode) return;
    try {
      await navigator.clipboard.writeText(reportCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard errors in restricted contexts
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const res = await api.post("/auth/reports", {
        targetType,
        targetId,
        reason,
        description: description.trim(),
      });

      setReportCode(res.data?.reportCode || "Submitted");
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: { status?: number; data?: { error?: string } };
      };
      const status = axiosErr.response?.status;
      const serverMsg = axiosErr.response?.data?.error;
      
      if (status === 409) {
        setError("You already have an open report for this item.");
      } else if (status === 429) {
        setError(
          serverMsg ||
            "You have reached the daily report limit. Please try again later."
        );
      } else if (status === 401) {
        setError("Please sign in to submit a report.");
      } else {
        setError(serverMsg || "Could not submit report. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/15 bg-zinc-900 p-6 text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400">
              <Flag size={16} />
            </span>
            <div>
              <h2 id="report-modal-title" className="text-base font-bold text-white">
                Report {targetType === "review" ? "Review" : "User"}
              </h2>
              {targetLabel && (
                <p className="mt-0.5 text-xs text-zinc-400">{targetLabel}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close report modal"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>

        {/* Success State */}
        {reportCode ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <p className="text-sm font-semibold text-emerald-300">
                Report submitted
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                Thank you for helping keep the community safe. Our moderation
                team will review this report shortly.
              </p>

              <div className="mt-3 flex items-center justify-between rounded-lg border border-white/10 bg-zinc-950/80 px-3 py-2">
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-zinc-500">
                    Reference Code
                  </span>
                  <span className="font-mono text-xs font-semibold text-white">
                    {reportCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-300 transition hover:border-white/25 hover:text-white"
                >
                  {copied ? (
                    <>
                      <Check size={13} className="text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy size={13} />
                      Copy
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          /* Report Form */
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300">
                {error}
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-zinc-300">
                Why are you reporting this?
              </label>
              <div className="mt-2 space-y-2">
                {reasons.map((item) => (
                  <label
                    key={item.value}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium transition ${
                      reason === item.value
                        ? "border-amber-400/50 bg-amber-400/10 text-white"
                        : "border-white/10 bg-zinc-950/60 text-zinc-300 hover:border-white/20"
                    }`}
                  >
                    <input
                      type="radio"
                      name="reportReason"
                      value={item.value}
                      checked={reason === item.value}
                      onChange={() => setReason(item.value)}
                      className="accent-amber-400"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="report-description"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  Additional details{" "}
                  <span className="font-normal text-zinc-500">(optional)</span>
                </label>
                <span className="text-[11px] text-zinc-500">
                  {description.length} / 500
                </span>
              </div>
              <textarea
                id="report-description"
                rows={3}
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Provide any context that will help moderators review this..."
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-400/50"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="rounded-xl border border-white/15 bg-zinc-950 px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/30 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-400 disabled:opacity-50"
              >
                {submitting ? "Submitting..." : "Submit Report"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}