"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Application error:", error);
  }, [error]);

  return (
    <main className="flex min-h-[80vh] items-center justify-center bg-zinc-950 px-4 py-16 text-zinc-100">
      <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-zinc-900/90 p-8 text-center shadow-2xl shadow-black/60 backdrop-blur-xl sm:p-10">
        <p className="text-xs font-semibold tracking-widest text-rose-400 uppercase">
          Something Went Wrong
        </p>

        <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Unexpected Error
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-zinc-400 sm:text-base">
          We ran into an unexpected issue while loading this page. Try again,
          or head back to the home page.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="cursor-pointer rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-300"
          >
            Try Again
          </button>

          <Link
            href="/"
            className="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-white/10"
          >
            Back to Home
          </Link>
        </div>
      </div>
    </main>
  );
}