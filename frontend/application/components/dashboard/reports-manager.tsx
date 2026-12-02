"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import api from "@/lib/api";
import { AdminReviewActions } from "@/app/(website)/components/admin/AdminReviewActions";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Search,
  X,
  XCircle,
} from "lucide-react";

type ReportTargetType = "user" | "review";
type ReportStatus = "pending" | "under_review" | "resolved" | "dismissed";
type ReportAction =
  | "none"
  | "review_deleted"
  | "profile_cleared"
  | "user_warned"
  | "user_suspended";

type ReportUserSummary = {
  id: string;
  username: string;
  firstName?: string;
  lastName?: string;
};

type AdminReportItem = {
  id: string;
  reportCode: string;
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  targetOwnerId: string;
  reason: string;
  description?: string;
  targetSnapshot: Record<string, unknown>;
  status: ReportStatus;
  actionTaken: ReportAction;
  resolutionNote?: string;
  reviewedBy?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
  reporter?: ReportUserSummary;
  targetOwner?: ReportUserSummary;
  reviewedByUser?: ReportUserSummary;
  openReportsOnTarget: number;
};

type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

const STATUS_BADGES: Record<ReportStatus, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  under_review: "bg-blue-50 text-blue-700 border-blue-200",
  resolved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  dismissed: "bg-slate-100 text-slate-600 border-slate-200",
};

function formatLabel(value: string) {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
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

export default function ReportsManager() {
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [pagination, setPagination] = useState<Pagination>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters ("All" is default)
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [targetTypeFilter, setTargetTypeFilter] = useState<string>("");
  const [searchInput, setSearchInput] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [page, setPage] = useState<number>(1);

  // Inspection / Moderation Modal
  const [selectedReport, setSelectedReport] = useState<AdminReportItem | null>(
    null
  );
  const [nextStatus, setNextStatus] =
    useState<Exclude<ReportStatus, "pending">>("resolved");
  const [actionTaken, setActionTaken] = useState<ReportAction>("none");
  const [resolutionNote, setResolutionNote] = useState<string>("");
  const [closeDuplicates, setCloseDuplicates] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [modalError, setModalError] = useState<string>("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params: Record<string, string | number> = {
        page,
        limit: 20,
      };
      if (statusFilter) params.status = statusFilter;
      if (targetTypeFilter) {
        params.targetType = targetTypeFilter;
        params.target_type = targetTypeFilter;
      }
      if (searchQuery.trim()) params.search = searchQuery.trim();

      const res = await api.get("/admin/reports", { params });
      setReports(res.data.results ?? []);
      setPagination(
        res.data.pagination ?? { page: 1, limit: 20, total: 0, totalPages: 1 }
      );
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error || "Failed to load reports.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, targetTypeFilter, searchQuery]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const openModal = (report: AdminReportItem) => {
    setSelectedReport(report);
    setNextStatus(
      report.status === "pending" || report.status === "under_review"
        ? "resolved"
        : report.status
    );
    setActionTaken(report.actionTaken || "none");
    setResolutionNote(report.resolutionNote || "");
    setCloseDuplicates(true);
    setModalError("");
    setCopiedKey(null);
  };

  const handleCopyUsername = async (key: string, username?: string) => {
    if (!username) return;
    try {
      await navigator.clipboard.writeText(username);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearchQuery(searchInput);
  };

  const handleUpdateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReport) return;

    setSubmitting(true);
    setModalError("");
    try {
      await api.patch(`/admin/reports/${selectedReport.id}/status`, {
        status: nextStatus,
        actionTaken: nextStatus === "resolved" ? actionTaken : "none",
        resolutionNote,
        closeDuplicates: nextStatus !== "under_review" ? closeDuplicates : false,
      });

      setSelectedReport(null);
      await fetchReports();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error || "Failed to update report.";
      setModalError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            {(
              ["", "pending", "under_review", "resolved", "dismissed"] as const
            ).map((status) => (
              <button
                key={status || "all"}
                type="button"
                onClick={() => {
                  setStatusFilter(status);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  statusFilter === status
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {status ? formatLabel(status) : "All"}
              </button>
            ))}

            <select
              value={targetTypeFilter}
              onChange={(e) => {
                setTargetTypeFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by target type"
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-slate-400"
            >
              <option value="">All Targets</option>
              <option value="review">Reviews</option>
              <option value="user">User Profiles</option>
            </select>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1 md:w-64">
              <Search
                size={15}
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search REP-YYYYMMDD-..."
                className="w-full rounded-lg border border-slate-200 py-1.5 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-slate-400"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-700"
            >
              Search
            </button>
          </form>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Reports Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Report Code</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Reported User</th>
                <th className="px-4 py-3">Reporter</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    Loading reports...
                  </td>
                </tr>
              ) : reports.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-sm text-slate-500"
                  >
                    No reports match the current filters.
                  </td>
                </tr>
              ) : (
                reports.map((report) => {
                  const targetOwnerUsername = report.targetOwner?.username;
                  const reporterUsername = report.reporter?.username;

                  const targetOwnerHref = targetOwnerUsername
                    ? `/users/${encodeURIComponent(targetOwnerUsername)}`
                    : `/dashboard/customers/${report.targetOwnerId}`;
                  const reporterHref = reporterUsername
                    ? `/users/${encodeURIComponent(reporterUsername)}`
                    : `/dashboard/customers/${report.reporterId}`;

                  return (
                    <tr key={report.id} className="hover:bg-slate-50/70">
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                        <button
  type="button"
  onClick={() => openModal(report)}
  className="cursor-pointer text-left font-mono text-xs font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
>
  {report.reportCode}
</button>
                        {report.openReportsOnTarget > 1 && (
                          <span className="mt-1 inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 font-sans text-[11px] font-medium text-rose-700">
                            <AlertTriangle size={11} />
                            {report.openReportsOnTarget} open on target
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium capitalize text-slate-700">
                          {report.targetType}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-xs font-medium text-slate-800">
                        {formatLabel(report.reason)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <Link
                          href={targetOwnerHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
                        >
                          @
                          {targetOwnerUsername ||
                            report.targetOwnerId.slice(-6)}
                          <ExternalLink size={12} />
                        </Link>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-xs">
                        <Link
                          href={reporterHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-slate-700 hover:text-indigo-600 hover:underline"
                        >
                          @{reporterUsername || report.reporterId.slice(-6)}
                          <ExternalLink size={12} />
                        </Link>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                            STATUS_BADGES[report.status]
                          }`}
                        >
                          {formatLabel(report.status)}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">
                        {formatDate(report.createdAt)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openModal(report)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                        >
                          <Eye size={14} />
                          Review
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

      {/* Review / Status Modal */}
      {selectedReport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-mono text-base font-semibold text-slate-900">
                    {selectedReport.reportCode}
                  </h2>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                      STATUS_BADGES[selectedReport.status]
                    }`}
                  >
                    {formatLabel(selectedReport.status)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Submitted {formatDate(selectedReport.createdAt)} • Reason:{" "}
                  <span className="font-medium text-slate-800">
                    {formatLabel(selectedReport.reason)}
                  </span>
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            {/* Involved Users */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Reported Account
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  {selectedReport.targetOwner?.username ? (
                    <Link
                      href={`/users/${encodeURIComponent(selectedReport.targetOwner.username)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-w-0 items-center gap-1 truncate text-sm font-semibold text-indigo-600 hover:underline"
                    >
                      <span className="truncate">
                        @{selectedReport.targetOwner.username}
                      </span>
                      <ExternalLink size={13} className="shrink-0" />
                    </Link>
                  ) : (
                    <span className="truncate text-sm font-semibold text-slate-700">
                      {selectedReport.targetOwnerId}
                    </span>
                  )}

                  {selectedReport.targetOwner?.username && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyUsername(
                          "targetOwner",
                          selectedReport.targetOwner?.username
                        )
                      }
                      title="Copy username"
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
                    >
                      {copiedKey === "targetOwner" ? (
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
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Reported By
                </p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  {selectedReport.reporter?.username ? (
                    <Link
                      href={`/users/${encodeURIComponent(selectedReport.reporter.username)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-w-0 items-center gap-1 truncate text-sm font-semibold text-slate-800 hover:text-indigo-600 hover:underline"
                    >
                      <span className="truncate">
                        @{selectedReport.reporter.username}
                      </span>
                      <ExternalLink size={13} className="shrink-0" />
                    </Link>
                  ) : (
                    <span className="truncate text-sm font-semibold text-slate-700">
                      {selectedReport.reporterId}
                    </span>
                  )}

                  {selectedReport.reporter?.username && (
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyUsername(
                          "reporter",
                          selectedReport.reporter?.username
                        )
                      }
                      title="Copy username"
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:text-slate-900"
                    >
                      {copiedKey === "reporter" ? (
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
              </div>
            </div>

            {/* Reporter Description */}
            {selectedReport.description && (
              <div className="mt-4">
                <p className="text-xs font-semibold text-slate-700">
                  Reporter Note
                </p>
                <p className="mt-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
                  {selectedReport.description}
                </p>
              </div>
            )}

            {/* Frozen Target Snapshot */}
            <div className="mt-4">
              <p className="text-xs font-semibold text-slate-700">
                Captured Snapshot ({formatLabel(selectedReport.targetType)})
              </p>
              <div className="mt-1 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700">
                {selectedReport.targetType === "review" ? (
  (() => {
    const snap = selectedReport.targetSnapshot || {};
    const mediaType = String(snap.mediaType ?? snap.media_type ?? "movie");
    const mediaId = String(snap.mediaId ?? snap.media_id ?? "");
    const mediaSlug = String(snap.mediaSlug ?? snap.media_slug ?? "").trim();
    const mediaTitle = String(snap.mediaTitle ?? snap.media_title ?? "").trim();
    const isShow = mediaType === "show" || mediaType === "tv";
    const routeSegment = isShow ? "shows" : "movies";
    const linkTarget = mediaSlug || mediaId;
    const mediaHref = linkTarget
      ? `/${routeSegment}/${encodeURIComponent(linkTarget)}`
      : "";

    return (
      <div className="space-y-2.5">
        {(mediaTitle || mediaSlug || mediaId) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px]">
              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-semibold uppercase text-slate-700">
                {isShow ? "Show" : "Movie"}
              </span>

              {mediaHref ? (
                <Link
                  href={mediaHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:text-indigo-800 hover:underline"
                >
                  <span>
                    {mediaTitle ||
                      mediaSlug ||
                      `${isShow ? "Show" : "Movie"} #${mediaId.slice(-6)}`}
                  </span>
                  <ExternalLink size={11} />
                </Link>
              ) : (
                <span className="font-semibold text-slate-800">
                  {mediaTitle}
                </span>
              )}

              {mediaSlug && (
                <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200">
                  /{routeSegment}/{mediaSlug}
                </span>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-900">
            {String(snap.title || "Untitled Review")}
          </span>
          <span className="rounded bg-white px-2 py-0.5 font-medium text-slate-700 shadow-2xs">
            Rating: {String(snap.rating ?? "—")}/10
          </span>
        </div>

        <p className="whitespace-pre-wrap text-slate-600">
          {String(snap.body || "(Rating only — no text)")}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2.5">
          <span className="text-[11px] font-medium text-slate-500">
            Direct Review Moderation:
          </span>
          <AdminReviewActions
            reviewId={selectedReport.targetId}
            isSpoiler={Boolean(snap.isSpoiler ?? snap.is_spoiler)}
            variant="light"
            onSpoilerUpdated={(_, nextIsSpoiler) => {
              setSelectedReport((prev) =>
                prev
                  ? {
                      ...prev,
                      targetSnapshot: {
                        ...prev.targetSnapshot,
                        isSpoiler: nextIsSpoiler,
                      },
                    }
                  : prev
              );
            }}
            onDeleted={async () => {
              setSelectedReport(null);
              await fetchReports();
            }}
          />
        </div>
      </div>
    );
  })()
) : (
                  (() => {
                    const firstName = String(
                      selectedReport.targetSnapshot?.first_name ??
                        selectedReport.targetSnapshot?.firstName ??
                        ""
                    );
                    const lastName = String(
                      selectedReport.targetSnapshot?.last_name ??
                        selectedReport.targetSnapshot?.lastName ??
                        ""
                    );
                    const fullName = `${firstName} ${lastName}`.trim();

                    return (
                      <div className="space-y-1">
                        <p>
                          <span className="font-semibold">Username:</span> @
                          {String(
                            selectedReport.targetSnapshot?.username || "—"
                          )}
                        </p>
                        <p>
                          <span className="font-semibold">Name:</span>{" "}
                          {fullName || "—"}
                        </p>
                        <p>
                          <span className="font-semibold">Bio:</span>{" "}
                          {String(
                            selectedReport.targetSnapshot?.bio || "(Empty bio)"
                          )}
                        </p>
                      </div>
                    );
                  })()
                )}
              </div>
            </div>

            {/* Status Form */}
            <form
              onSubmit={handleUpdateReport}
              className="mt-5 space-y-4 border-t border-slate-100 pt-4"
            >
              {modalError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  {modalError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    New Status
                  </label>
                  <select
                    value={nextStatus}
                    onChange={(e) =>
                      setNextStatus(
                        e.target.value as Exclude<ReportStatus, "pending">
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
                  >
                    <option value="under_review">Under Review</option>
                    <option value="resolved">Resolved</option>
                    <option value="dismissed">Dismissed</option>
                  </select>
                </div>

                {nextStatus === "resolved" && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Moderation Action
                    </label>
                    <select
                      value={actionTaken}
                      onChange={(e) =>
                        setActionTaken(e.target.value as ReportAction)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
                    >
                      <option value="none">None (Record Only)</option>
                      {selectedReport.targetType === "review" && (
                        <option value="review_deleted">
                          Delete Reported Review
                        </option>
                      )}
                      {selectedReport.targetType === "user" && (
                        <option value="profile_cleared">
                          Clear Profile Bio
                        </option>
                      )}
                      <option value="user_warned">Warn User</option>
                      <option value="user_suspended">Suspend User</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Admin Resolution Note
                </label>
                <textarea
                  rows={3}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Document why this report was updated, resolved, or dismissed..."
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400"
                />
              </div>

              {(nextStatus === "resolved" || nextStatus === "dismissed") &&
                selectedReport.openReportsOnTarget > 1 && (
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={closeDuplicates}
                      onChange={(e) => setCloseDuplicates(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Also close all {selectedReport.openReportsOnTarget - 1}{" "}
                    other open report(s) for this same{" "}
                    {selectedReport.targetType}
                  </label>
                )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedReport(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"
                >
                  {nextStatus === "resolved" ? (
                    <CheckCircle2 size={14} />
                  ) : nextStatus === "dismissed" ? (
                    <XCircle size={14} />
                  ) : (
                    <Clock size={14} />
                  )}
                  {submitting ? "Saving..." : "Save Decision"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}