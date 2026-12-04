"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#0a0908] p-6 text-[#e9e4d9]">
        <div className="max-w-md space-y-4 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#756f65]">
            Antiphon
          </p>
          <h1 className="font-display text-2xl font-medium text-[#f6f1e6]">Something went wrong</h1>
          <p className="text-[13px] leading-relaxed text-[#a9a296]">
            An unexpected error occurred. The team has been notified.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex h-10 items-center rounded-full border border-white/15 px-5 text-[13px] font-medium text-[#f6f1e6] transition-colors hover:border-white/30"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
