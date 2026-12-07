"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

type BackupCodesWarningData = {
  remaining: number;
};

export default function BackupCodesWarning() {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    const stored = sessionStorage.getItem("backupCodesLow");
    if (!stored) return;

    try {
      const data: BackupCodesWarningData = JSON.parse(stored);
      setRemaining(data.remaining);
    } catch {
      sessionStorage.removeItem("backupCodesLow");
    }

    return () => {
      sessionStorage.removeItem("backupCodesLow");
    };
  }, []);

  if (remaining === null) {
    return null;
  }

  return (
    <div
      role="alert"
      className="mb-6 flex items-start justify-between gap-4 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-5 py-4 text-rose-200 shadow-lg backdrop-blur-xl"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
        <div>
          <p className="text-sm font-semibold text-white">
            Backup codes low ({remaining} remaining)
          </p>
          <p className="mt-1 text-xs leading-relaxed text-rose-200/90">
            You have {remaining} backup code{remaining === 1 ? "" : "s"}{" "}
            remaining. Regenerate new backup codes or use your authenticator app
            to sign in/turn off 2FA — if all backup codes are used. You may lose recovery
            access to your account.{" "}
            <Link
              href="/security"
              className="font-semibold text-amber-300 underline underline-offset-4 hover:text-amber-200"
            >
              Regenerate in Security →
            </Link>
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => {
          sessionStorage.removeItem("backupCodesLow");
          setRemaining(null);
        }}
        aria-label="Dismiss warning"
        className="rounded-lg p-1 text-rose-300 transition hover:bg-white/10 hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}