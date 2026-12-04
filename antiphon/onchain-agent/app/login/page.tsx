"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sent" | "error">("idle");
  const [message, setMessage] = useState("");

  const signInWithGoogle = async () => {
    const supabase = createClient();
    const origin = window.location.origin;
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback`,
      },
    });
  };

  const signInWithEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setStatus("idle");
    const supabase = createClient();
    const origin = window.location.origin;
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: `${origin}/auth/callback`,
      },
    });
    if (error) {
      setStatus("error");
      setMessage(error.message);
      return;
    }
    setStatus("sent");
    setMessage("Check your email for the magic link.");
  };

  return (
    <div className="w-full max-w-[26rem]">
      <div className="reveal surface-raised rounded-2xl p-7 sm:p-8">
        <p className="label-caps mb-4">Access</p>
        <h1 className="font-display text-2xl font-medium tracking-tight text-primary">
          Sign in to Antiphon
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-secondary">
          Run agents, settle tasks, and keep your brief history.
        </p>

        <button
          type="button"
          onClick={signInWithGoogle}
          className="btn btn-ghost btn-block mt-7 gap-2.5"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden>
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/[0.09]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">or</span>
          <div className="h-px flex-1 bg-white/[0.09]" />
        </div>

        <form onSubmit={signInWithEmail} className="space-y-3">
          <label htmlFor="login-email" className="sr-only">
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="field"
          />
          <button type="submit" className="btn btn-primary btn-block">
            Send magic link
          </button>
        </form>

        {status === "sent" && (
          <p className="mt-4 rounded-lg border border-[#7ee2b8]/25 bg-[#7ee2b8]/[0.08] px-3 py-2 text-[12px] text-[#7ee2b8]">
            {message}
          </p>
        )}
        {status === "error" && (
          <p className="mt-4 rounded-lg border border-red-400/25 bg-red-400/[0.08] px-3 py-2 text-[12px] text-red-300">
            {message}
          </p>
        )}

        <p className="mt-7 text-center text-[11px] text-muted">
          <Link href="/" className="transition-colors hover:text-secondary">
            Back to home
          </Link>
        </p>
      </div>
    </div>
  );
}
