import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import AuditLogsManager from "@/components/dashboard/audit-logs-manager";

export default async function DashboardAuditLogsPage() {
  const user = await getCurrentUser();
  const isAdmin = user?.role?.toLowerCase() === "admin";

  if (!isAdmin) {
    redirect("/");
  }

  return (
    <main className="p-4 sm:p-6 lg:p-8">
      <div className="mx-auto max-w-7xl">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Audit Logs
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Immutable security trail of admin account updates, review deletions, and blocked moderation words.
          </p>
        </div>

        <div className="mt-6">
          <AuditLogsManager />
        </div>
      </div>
    </main>
  );
}