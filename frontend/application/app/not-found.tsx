import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-[80vh] items-center justify-center bg-zinc-950 px-4 py-16 text-zinc-100">
      <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-zinc-900/90 p-8 text-center shadow-2xl shadow-black/60 backdrop-blur-xl sm:p-10">
        <p className="text-xs font-semibold tracking-widest text-amber-400 uppercase">
          Error 404
        </p>

        <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Page Not Found
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-zinc-400 sm:text-base">
          The movie, show, person, or page you are looking for does not exist
          or may have been moved.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-amber-300"
          >
            Back to Home
          </Link>

          <Link
            href="/movies"
            className="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-white/10"
          >
            Browse Movies
          </Link>

          <Link
            href="/shows"
            className="rounded-xl border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:bg-white/10"
          >
            Browse Shows
          </Link>
        </div>
      </div>
    </main>
  );
}