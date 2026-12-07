"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import api from "@/lib/api";
import {
  Check,
  Copy,
  Eye,
  ExternalLink,
  Filter,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";

type AuditAction =
  | "admin.user.updated"
  | "admin.user.status_changed"
  | "admin.user.password_reset"
  | "admin.user.2fa_reset"
  | "user.self_deleted"
  | "review.deleted"
  | "moderation.word_blocked";

type AuditActor = {
  id: string;
  type: "admin" | "user";
  username: string;
  ip?: string;
  userAgent?: string;
};

type AuditTarget = {
  id: string;
  type: string;
  label?: string;
};

type AuditFieldChange = {
  old: unknown;
  new: unknown;
};

type AuditLogItem = {
  id: string;
  action: AuditAction;
  actor: AuditActor;
  target: AuditTarget;
  changes?: Record<string, AuditFieldChange>;
  metadata?: Record<string, unknown>;
  hitCount: number;
  createdAt: string;
  lastAttemptAt?: string;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

type AuditConfigMeta = {
  enabled: boolean;
  retentionDays: number;
};

const ACTION_META: Record<
  AuditAction,
  { label: string; badge: string }
> = {
  "admin.user.updated": {
    label: "User Profile Updated",
    badge: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  "admin.user.status_changed": {
    label: "Account Status Changed",
    badge: "bg-amber-50 text-amber-700 border-amber-200",
  },
  "admin.user.password_reset": {
    label: "Password Reset",
    badge: "bg-purple-50 text-purple-700 border-purple-200",
  },
  "admin.user.2fa_reset": {
    label: "2FA Reset",
    badge: "bg-sky-50 text-sky-700 border-sky-200",
  },
  "user.self_deleted": {
    label: "User Self-Deleted",
    badge: "bg-red-50 text-red-700 border-red-200",
  },
  "review.deleted": {
    label: "Review Deleted",
    badge: "bg-rose-50 text-rose-700 border-rose-200",
  },
  "moderation.word_blocked": {
    label: "Blocked Word Triggered",
    badge: "bg-orange-50 text-orange-700 border-orange-200",
  },
  
};

const ACTION_OPTIONS: { value: "" | AuditAction; label: string }[] = [
  { value: "", label: "All Events" },
  { value: "admin.user.updated", label: "Profile Updated" },
  { value: "admin.user.status_changed", label: "Status Changed" },
  { value: "admin.user.password_reset", label: "Password Reset" },
  { value: "admin.user.2fa_reset", label: "2FA Reset" },
  { value: "user.self_deleted", label: "Self-Deleted" },
  { value: "review.deleted", label: "Review Deleted" },
  { value: "moderation.word_blocked", label: "Word Blocked" },
];

const BSON_HEX_REGEX = /^[a-f0-9]{24}$/i;

function isRawId(val?: string): boolean {
  if (!val) return true;
  const cleaned = val.replace(/^(movie|show|tv|review|user):/i, "");
  return BSON_HEX_REGEX.test(cleaned);
}

function formatDate(dateStr?: string) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatValue(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? "true" : "false";
  if (Array.isArray(val)) return val.join(", ") || "—";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

function resolveTargetDisplay(log: AuditLogItem): {
  badge: string;
  text: string;
  href: string | null;
} {
  const meta = log.metadata || {};
  const targetUsername =
    typeof meta.targetUsername === "string" && meta.targetUsername
      ? meta.targetUsername
      : log.target.type === "user" && log.target.label?.startsWith("@")
      ? log.target.label.slice(1)
      : "";

  if (log.target.type === "user" || targetUsername) {
    const cleanName =
      targetUsername ||
      (!isRawId(log.target.label) ? log.target.label!.replace(/^@/, "") : "User");
    const isDeletedAccount = log.action === "user.self_deleted";

    return {
      badge: "User",
      text: `@${cleanName}`,
      href: isDeletedAccount
        ? null
        : targetUsername
        ? `/users/${encodeURIComponent(targetUsername)}`
        : log.target.id
        ? `/dashboard/customers/${encodeURIComponent(log.target.id)}`
        : null,
    };
  }

  const mediaTitle =
    typeof meta.mediaTitle === "string" && meta.mediaTitle ? meta.mediaTitle : "";
  const mediaSlug =
    typeof meta.mediaSlug === "string" && meta.mediaSlug ? meta.mediaSlug : "";
  const mediaId =
    typeof meta.mediaId === "string" && meta.mediaId ? meta.mediaId : "";
  const mediaType = String(meta.mediaType || "").toLowerCase();
  const isShow =
    mediaType === "show" ||
    mediaType === "tv" ||
    log.target.id.startsWith("show:");
  const routeSegment = isShow ? "shows" : "movies";
  const linkTarget = mediaSlug || mediaId;

  if (mediaTitle) {
    return {
      badge: isShow ? "Show" : "Movie",
      text: mediaTitle,
      href: linkTarget ? `/${routeSegment}/${encodeURIComponent(linkTarget)}` : null,
    };
  }

  if (log.target.label && !isRawId(log.target.label)) {
    return {
      badge: log.target.type === "review" ? "Review" : isShow ? "Show" : "Movie",
      text: log.target.label,
      href: linkTarget ? `/${routeSegment}/${encodeURIComponent(linkTarget)}` : null,
    };
  }

  return {
    badge: log.target.type === "review" ? "Review" : isShow ? "Show" : "Media",
    text: log.target.type === "review" ? "Deleted Review" : "Media Title",
    href: linkTarget ? `/${routeSegment}/${encodeURIComponent(linkTarget)}` : null,
  };
}

export default function AuditLogsManager() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });
  const [configMeta, setConfigMeta] = useState<AuditConfigMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters matching GET /api/v1/admin/audit-logs
  const [actionFilter, setActionFilter] = useState<"" | AuditAction>("");
  const [actorIdInput, setActorIdInput] = useState("");
  const [targetIdInput, setTargetIdInput] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [appliedFilters, setAppliedFilters] = useState({
    actorId: "",
    targetId: "",
    from: "",
    to: "",
  });
  const [page, setPage] = useState(1);

  // Inspection Modal
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params: Record<string, string | number> = {
        page,
        limit: 20,
      };
      if (actionFilter) params.action = actionFilter;
      if (appliedFilters.actorId) params.actorId = appliedFilters.actorId;
      if (appliedFilters.targetId) params.targetId = appliedFilters.targetId;
      if (appliedFilters.from) params.from = appliedFilters.from;
      if (appliedFilters.to) params.to = appliedFilters.to;

      const res = await api.get("/admin/audit-logs", { params });
      setLogs(res.data.results ?? []);
      setPagination(
        res.data.pagination ?? { page: 1, limit: 20, total: 0, totalPages: 0 }
      );
      if (res.data.config) {
        setConfigMeta(res.data.config);
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error || "Failed to load audit logs.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [page, actionFilter, appliedFilters]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setAppliedFilters({
      actorId: actorIdInput.trim(),
      targetId: targetIdInput.trim(),
      from: fromDate,
      to: toDate,
    });
  };

  const handleResetFilters = () => {
    setActionFilter("");
    setActorIdInput("");
    setTargetIdInput("");
    setFromDate("");
    setToDate("");
    setPage(1);
    setAppliedFilters({
      actorId: "",
      targetId: "",
      from: "",
      to: "",
    });
  };

  const handleCopyText = async (key: string, value?: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const hasActiveFilters =
    Boolean(actionFilter) ||
    Boolean(appliedFilters.actorId) ||
    Boolean(appliedFilters.targetId) ||
    Boolean(appliedFilters.from) ||
    Boolean(appliedFilters.to);

  return (
    <div className="space-y-6">
      {/* Status & Retention Banner */}
      {configMeta && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-sm">
          <div className="flex items-center gap-2">
            {configMeta.enabled ? (
              <>
                <ShieldCheck size={16} className="text-emerald-600" />
                <span className="font-semibold text-slate-900">
                  Audit Logging Active
                </span>
                <span className="text-slate-500">
                  • Tamper-proof read-only mode
                </span>
              </>
            ) : (
              <>
                <ShieldAlert size={16} className="text-amber-600" />
                <span className="font-semibold text-amber-800">
                  Audit Logging Paused
                </span>
                <span className="text-slate-500">
                  • Set AUDIT_LOGS_ENABLED=true in server environment to capture new events
                </span>
              </>
            )}
          </div>

          <span className="rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
            Retention: {configMeta.retentionDays} days
          </span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {ACTION_OPTIONS.map((opt) => (
            <button
              key={opt.value || "all"}
              type="button"
              onClick={() => {
                setActionFilter(opt.value);
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                actionFilter === opt.value
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleApplyFilters}
          className="grid gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <input
            type="text"
            value={actorIdInput}
            onChange={(e) => setActorIdInput(e.target.value)}
            placeholder="Filter by Actor ID..."
            className="rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-slate-400"
          />

          <input
            type="text"
            value={targetIdInput}
            onChange={(e) => setTargetIdInput(e.target.value)}
            placeholder="Filter by Target ID..."
            className="rounded-lg border border-slate-200 px-3 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-slate-400"
          />

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500">From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-slate-400"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium text-slate-500">To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-slate-400"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-700"
            >
              <Filter size={13} />
              Apply
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                title="Reset filters"
                className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50"
              >
                <RotateCcw size={13} />
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Audit Logs Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Details</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    Loading audit logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No audit log entries match the current filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const meta = ACTION_META[log.action] ?? {
                    label: log.action,
                    badge: "bg-slate-100 text-slate-700 border-slate-200",
                  };

                  const hasActorUsername =
                    Boolean(log.actor.username) &&
                    log.actor.username !== "unknown";

                  const targetInfo = resolveTargetDisplay(log);

                  const matchedWords = Array.isArray(log.metadata?.matchedWords)
                    ? (log.metadata?.matchedWords as string[])
                    : [];

                  const changedFields = log.changes
                    ? Object.keys(log.changes)
                    : [];

                  const reviewAuthorUsername =
                    typeof log.metadata?.reviewAuthorUsername === "string"
                      ? log.metadata.reviewAuthorUsername
                      : "";

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.badge}`}
                          >
                            {meta.label}
                          </span>
                          {log.hitCount > 1 && (
                            <span
                              title="Repeated attempts within 10-minute cooldown window"
                              className="rounded-md bg-orange-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-orange-800"
                            >
                              {log.hitCount}x
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Actor (@username) */}
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                            {log.actor.type}
                          </span>
                          {hasActorUsername ? (
                            log.action === "user.self_deleted" ? (
                              <span className="font-mono font-medium text-slate-700">
                                @{log.actor.username}
                              </span>
                            ) : (
                              <Link
                                href={`/users/${encodeURIComponent(log.actor.username)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
                              >
                                @{log.actor.username}
                                <ExternalLink size={11} />
                              </Link>
                            )
                          ) : (
                            <span className="font-medium text-slate-500">
                              Deleted User
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Target (@username or Movie/Show Title) */}
                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                            {targetInfo.badge}
                          </span>
                          {targetInfo.href ? (
                            <Link
                              href={targetInfo.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex max-w-[210px] items-center gap-1 truncate font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
                            >
                              <span className="truncate">{targetInfo.text}</span>
                              <ExternalLink size={11} className="shrink-0" />
                            </Link>
                          ) : (
                            <span className="max-w-[210px] truncate font-medium text-slate-800">
                              {targetInfo.text}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Context Summary */}
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {log.action === "moderation.word_blocked" &&
                        matchedWords.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-slate-500">Blocked:</span>
                            {matchedWords.slice(0, 3).map((w) => (
                              <span
                                key={w}
                                className="rounded bg-rose-50 px-1.5 py-0.5 font-mono text-[11px] font-medium text-rose-700"
                              >
                                {w}
                              </span>
                            ))}
                            {matchedWords.length > 3 && (
                              <span className="text-[11px] text-slate-400">
                                +{matchedWords.length - 3} more
                              </span>
                            )}
                          </div>
                        ) : changedFields.length > 0 ? (
                          <span>
                            Updated:{" "}
                            <span className="font-medium text-slate-800">
                              {changedFields.join(", ")}
                            </span>
                          </span>
                        ) : log.action === "review.deleted" ? (
                          <span className="text-slate-600">
                            {reviewAuthorUsername
                              ? `By @${reviewAuthorUsername} • `
                              : ""}
                            Rating {String(log.metadata?.rating ?? "—")}/10
                          </span>
                        ) : log.action === "user.self_deleted" ? (
                          <span className="text-slate-600">
                            Purged {Number(log.metadata?.reviewsDeleted ?? 0)}{" "}
                            reviews,{" "}
                            {Number(log.metadata?.bookmarksDeleted ?? 0)}{" "}
                            bookmarks
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            Click inspect for details
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatDate(log.lastAttemptAt || log.createdAt)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedLog(log);
                            setCopiedKey(null);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                        >
                          <Eye size={14} />
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {pagination.page} of {pagination.totalPages} (
              {pagination.total} total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() =>
                  setPage((p) => Math.min(pagination.totalPages, p + 1))
                }
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Inspection Modal */}
      {selectedLog && (() => {
        const hasActorUsername =
          Boolean(selectedLog.actor.username) &&
          selectedLog.actor.username !== "unknown";
        const targetInfo = resolveTargetDisplay(selectedLog);
        const reviewAuthorUsername =
          typeof selectedLog.metadata?.reviewAuthorUsername === "string"
            ? selectedLog.metadata.reviewAuthorUsername
            : "";

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                        (ACTION_META[selectedLog.action] ?? {
                          badge: "bg-slate-100 text-slate-700 border-slate-200",
                        }).badge
                      }`}
                    >
                      {(ACTION_META[selectedLog.action] ?? {
                        label: selectedLog.action,
                      }).label}
                    </span>

                    {selectedLog.hitCount > 1 && (
                      <span className="rounded-md bg-orange-100 px-2 py-0.5 font-mono text-xs font-semibold text-orange-800">
                        {selectedLog.hitCount} attempts
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-xs text-slate-500">
                    Logged {formatDate(selectedLog.createdAt)}
                    {selectedLog.lastAttemptAt &&
                      selectedLog.lastAttemptAt !== selectedLog.createdAt &&
                      ` • Last attempt ${formatDate(selectedLog.lastAttemptAt)}`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Actor & Target Cards */}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Actor ({selectedLog.actor.type})
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    {hasActorUsername ? (
                      selectedLog.action === "user.self_deleted" ? (
                        <span className="truncate font-mono text-sm font-semibold text-slate-800">
                          @{selectedLog.actor.username}
                        </span>
                      ) : (
                        <Link
                          href={`/users/${encodeURIComponent(selectedLog.actor.username)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-w-0 items-center gap-1 truncate text-sm font-semibold text-indigo-600 hover:underline"
                        >
                          <span className="truncate">
                            @{selectedLog.actor.username}
                          </span>
                          <ExternalLink size={13} className="shrink-0" />
                        </Link>
                      )
                    ) : (
                      <span className="truncate text-sm font-semibold text-slate-700">
                        Deleted User
                      </span>
                    )}

                    {hasActorUsername && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            "actorUsername",
                            selectedLog.actor.username
                          )
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                      >
                        {copiedKey === "actorUsername" ? (
                          <>
                            <Check size={12} className="text-emerald-600" />
                            <span className="text-emerald-600">Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={12} />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  {selectedLog.actor.ip && (
                    <p className="mt-1.5 font-mono text-[11px] text-slate-500">
                      IP: {selectedLog.actor.ip}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Target ({targetInfo.badge})
                  </p>
                  <div className="mt-1 flex items-center justify-between gap-2">
                    {targetInfo.href ? (
                      <Link
                        href={targetInfo.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-w-0 items-center gap-1 truncate text-sm font-semibold text-indigo-600 hover:underline"
                      >
                        <span className="truncate">{targetInfo.text}</span>
                        <ExternalLink size={13} className="shrink-0" />
                      </Link>
                    ) : (
                      <span className="truncate text-sm font-semibold text-slate-900">
                        {targetInfo.text}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        handleCopyText("targetText", targetInfo.text)
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                    >
                      {copiedKey === "targetText" ? (
                        <>
                          <Check size={12} className="text-emerald-600" />
                          <span className="text-emerald-600">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy size={12} />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* User-Agent */}
              {selectedLog.actor.userAgent && (
                <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    User Agent
                  </p>
                  <p className="mt-0.5 break-all font-mono text-[11px] text-slate-600">
                    {selectedLog.actor.userAgent}
                  </p>
                </div>
              )}

              {/* Field Changes Diff Table */}
              {selectedLog.changes &&
                Object.keys(selectedLog.changes).length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs font-semibold text-slate-700">
                      Field Changes
                    </p>
                    <div className="mt-1.5 overflow-hidden rounded-xl border border-slate-200">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                        <thead className="bg-slate-50 font-semibold text-slate-600">
                          <tr>
                            <th className="px-3 py-2">Field</th>
                            <th className="px-3 py-2">Previous</th>
                            <th className="px-3 py-2">New</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {Object.entries(selectedLog.changes).map(
                            ([field, diff]) => (
                              <tr key={field}>
                                <td className="px-3 py-2 font-mono font-medium text-slate-800">
                                  {field}
                                </td>
                                <td className="px-3 py-2 text-rose-700 line-through">
                                  {formatValue(diff.old)}
                                </td>
                                <td className="px-3 py-2 font-medium text-emerald-700">
                                  {formatValue(diff.new)}
                                </td>
                              </tr>
                            )
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

              {/* Event Metadata */}
              {selectedLog.metadata &&
                Object.keys(selectedLog.metadata).length > 0 && (
                  <div className="mt-4">
                    <p className="text-xs font-semibold text-slate-700">
                      Event Details
                    </p>

                    {selectedLog.action === "review.deleted" ? (
                      <div className="mt-1.5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900">
                            {String(
                              selectedLog.metadata.title || "Untitled Review"
                            )}
                          </span>
                          <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 shadow-2xs">
                            Rating: {String(selectedLog.metadata.rating ?? "—")}/10
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-slate-600">
                          {String(
                            selectedLog.metadata.body || "(Rating only — no text)"
                          )}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 pt-2 text-[11px] text-slate-500">
                          <span>
                            Review Author:{" "}
                            {reviewAuthorUsername ? (
                              <Link
                                href={`/users/${encodeURIComponent(reviewAuthorUsername)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-indigo-600 hover:underline"
                              >
                                @{reviewAuthorUsername}
                              </Link>
                            ) : (
                              "Deleted User"
                            )}
                          </span>
                        </div>
                      </div>
                    ) : selectedLog.action === "moderation.word_blocked" ? (
                      <div className="mt-1.5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                        <div>
                          <span className="font-semibold text-slate-700">
                            Source:{" "}
                          </span>
                          <span className="rounded bg-white px-2 py-0.5 font-mono text-slate-800 ring-1 ring-slate-200">
                            {String(selectedLog.metadata.source ?? "—")}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-700">
                            Blocked Words:
                          </span>
                          {Array.isArray(selectedLog.metadata.matchedWords) &&
                            (selectedLog.metadata.matchedWords as string[]).map(
                              (word) => (
                                <span
                                  key={word}
                                  className="rounded bg-rose-100 px-2 py-0.5 font-mono font-medium text-rose-800"
                                >
                                  {word}
                                </span>
                              )
                            )}
                        </div>
                      </div>
                    ) : selectedLog.action === "user.self_deleted" ? (
                      <div className="mt-1.5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                        <p className="text-slate-600">
                          Customer initiated permanent self-service account
                          deletion. All personal data, credentials, and active
                          sessions were scrubbed.
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-800">
                            Reviews Deleted:{" "}
                            <span className="font-mono font-semibold">
                              {Number(selectedLog.metadata.reviewsDeleted ?? 0)}
                            </span>
                          </span>
                          <span className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-800">
                            Bookmarks Deleted:{" "}
                            <span className="font-mono font-semibold">
                              {Number(selectedLog.metadata.bookmarksDeleted ?? 0)}
                            </span>
                          </span>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}

              <div className="mt-5 flex justify-end border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-700"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}