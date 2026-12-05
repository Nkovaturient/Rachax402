"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { NetworkSwitch } from "@/app/components/NetworkSwitch";
import { clearAllChats } from "@/lib/chat/session-cache";

const NAV_LINKS = [
  { label: "Marketplace", href: "/marketplace" },
  { label: "AgentA", href: "/agent/agenta" },
  { label: "Hire", href: "/hire" },
  { label: "Ledger", href: "/ledger" },
] as const;

export function SiteHeader() {
  const pathname = usePathname();
  const onAgentRoute = pathname.startsWith("/agent");
  const [user, setUser] = useState<User | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => setUser(data.user));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const signOut = async () => {
    clearAllChats();
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = "/";
  };

  return (
    <header className="sticky top-0 z-50 glass-rail border-b border-white/[0.07]">
      <div className="shell flex h-16 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Antiphon home">
            <Image
              src="/Rachax402-logo.png"
              alt=""
              width={26}
              height={26}
              className="rounded-md"
              priority
              unoptimized
            />
            <span className="font-display text-[15px] font-medium tracking-tight text-primary">
              Antiphon
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {NAV_LINKS.map((link) => {
              const active =
                pathname === link.href ||
                (link.href !== "/marketplace" && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`group relative rounded-full px-3 py-1.5 text-[13px] font-medium transition-colors duration-150 ${
                    active ? "text-primary" : "text-secondary hover:text-primary"
                  }`}
                >
                  {link.label}
                  <span
                    aria-hidden
                    className={`absolute inset-x-3 -bottom-0.5 h-px transition-opacity duration-200 ${
                      active ? "bg-[#dfff00] opacity-90" : "bg-white/25 opacity-0 group-hover:opacity-100"
                    }`}
                  />
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden sm:block">
            <NetworkSwitch />
          </div>

          {onAgentRoute && user && (
            <span className="hidden max-w-[9rem] truncate text-[11px] text-muted lg:inline">
              {user.email}
            </span>
          )}

          {user ? (
            <button type="button" onClick={signOut} className="btn btn-quiet btn-sm">
              Sign out
            </button>
          ) : (
            <Link href="/login" className="btn btn-ghost btn-sm">
              Sign in
            </Link>
          )}

          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/12 text-secondary transition-colors hover:text-primary md:hidden"
          >
            <span className="sr-only">Menu</span>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              {menuOpen ? (
                <path
                  d="M4 4l8 8M12 4l-8 8"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              ) : (
                <path
                  d="M2.5 5h11M2.5 11h11"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              )}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-white/[0.07] bg-[rgba(10,9,8,0.97)] md:hidden">
          <div className="shell flex flex-col gap-1 py-4">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="rounded-lg px-2 py-2.5 text-sm text-secondary transition-colors hover:bg-white/[0.04] hover:text-primary"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="/login"
              className="rounded-lg px-2 py-2.5 text-sm text-secondary transition-colors hover:bg-white/[0.04] hover:text-primary"
            >
              Sign in
            </Link>
            <div className="mt-2 sm:hidden">
              <NetworkSwitch />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
