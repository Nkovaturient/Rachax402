"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { NetworkSwitch } from "@/app/components/NetworkSwitch";
import { ScrollProgress } from "@/app/components/motion/ScrollProgress";
import { clearAllChats } from "@/lib/chat/session-cache";

const NAV_LINKS = [
  { label: "Marketplace", href: "/marketplace" },
  { label: "AgentA", href: "/agent/agenta" },
  { label: "Hire", href: "/hire" },
  { label: "Ledger", href: "/ledger" },
] as const;

const DRAWER_ITEM =
  "rounded-lg px-2 py-2.5 text-sm text-secondary transition-colors duration-150 hover:bg-[color:var(--panel)] hover:text-primary";

export function SiteHeader() {
  const pathname = usePathname();
  const onAgentRoute = pathname.startsWith("/agent");
  const [user, setUser] = useState<User | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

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

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const signOut = async () => {
    clearAllChats();
    const supabase = createClient();
    await supabase.auth.signOut();
    window.location.href = "/";
  };

  return (
    <header
      className="site-header sticky top-0 z-50"
      data-scrolled={scrolled}
      style={{
        backdropFilter: "blur(18px) saturate(1.1)",
        WebkitBackdropFilter: "blur(18px) saturate(1.1)",
      }}
    >
      <div className="shell flex h-16 items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-5">
          <Link href="/" className="flex shrink-0 items-center gap-2.5" aria-label="Antiphon home">
            <Image
              src="/Rachax402-logo.png"
              alt=""
              width={26}
              height={26}
              className="rounded-md ring-1 ring-[color:var(--rule)]"
              priority
              unoptimized
            />
            <span className="font-display text-[15px] font-medium tracking-tight text-primary">
              Antiphon
            </span>
          </Link>

          <nav className="hidden items-center gap-0.5 md:flex" aria-label="Primary">
            {NAV_LINKS.map((link) => {
              const active =
                pathname === link.href ||
                (link.href !== "/marketplace" && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className="nav-pill"
                  data-active={active}
                  aria-current={active ? "page" : undefined}
                >
                  {link.label}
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

          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <button type="button" onClick={signOut} className="btn btn-quiet btn-sm">
                Sign out
              </button>
            ) : (
              <Link href="/login" className="btn btn-ghost btn-sm">
                Sign in
              </Link>
            )}
          </div>

          <button
            type="button"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="site-mobile-nav"
            onClick={() => setMenuOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[color:var(--rule-strong)] text-secondary transition-colors duration-150 hover:border-[color:var(--fg-3)] hover:text-primary md:hidden"
          >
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

      <ScrollProgress />

      <div
        id="site-mobile-nav"
        className="mobile-drawer border-t border-[color:var(--rule)] md:hidden"
        data-open={menuOpen}
      >
        <div className="overflow-hidden">
          <nav className="shell flex flex-col gap-1 py-4" aria-label="Mobile">
            {NAV_LINKS.map((link) => {
              const active =
                pathname === link.href ||
                (link.href !== "/marketplace" && pathname.startsWith(link.href));
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={DRAWER_ITEM}
                  aria-current={active ? "page" : undefined}
                >
                  {link.label}
                </Link>
              );
            })}

            <div className="mt-2 border-t border-[color:var(--rule)] pt-3">
              {user ? (
                <button type="button" onClick={signOut} className={`${DRAWER_ITEM} w-full text-left`}>
                  Sign out
                </button>
              ) : (
                <Link href="/login" className={DRAWER_ITEM}>
                  Sign in
                </Link>
              )}
            </div>

            <div className="mt-3 sm:hidden">
              <NetworkSwitch />
            </div>
          </nav>
        </div>
      </div>
    </header>
  );
}
