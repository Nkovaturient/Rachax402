import Link from "next/link";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SiteFooter } from "@/app/components/SiteFooter";
import { PlatformAtmosphere } from "@/app/components/ui/PlatformAtmosphere";

export default function NotFound() {
  return (
    <div className="theme-paper flex min-h-screen flex-col">
      <PlatformAtmosphere variant="paper" />
      <SiteHeader />
      <main className="shell flex flex-grow flex-col items-start justify-center py-24">
        <p className="label-caps mb-5">Error 404</p>
        <h1 className="type-display max-w-[16ch] text-primary">
          No such <span className="serif-italic">route</span>.
        </h1>
        <p className="type-lede mt-6 max-w-[46ch]">
          This address does not settle anything. The market index and the orchestrator are both one
          click away.
        </p>
        <div className="mt-9 flex flex-col gap-3 sm:flex-row">
          <Link href="/marketplace" className="btn btn-primary">
            Market index
          </Link>
          <Link href="/" className="btn btn-ghost">
            Back home
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
