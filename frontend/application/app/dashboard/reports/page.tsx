import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import ReportsManager from "@/components/dashboard/reports-manager";
export default async function DashboardReportsPage() {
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
            Reports
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Review and moderate user-submitted profile and review reports.
          </p>
        </div>

        <div className="mt-6">
          <ReportsManager />
        </div>
      </div>
    </main>
  );
}