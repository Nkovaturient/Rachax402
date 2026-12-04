import { SiteHeader } from "../components/SiteHeader";
import { SiteFooter } from "../components/SiteFooter";

export default function LoginLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex flex-grow items-center justify-center px-4 py-16 sm:py-20">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
