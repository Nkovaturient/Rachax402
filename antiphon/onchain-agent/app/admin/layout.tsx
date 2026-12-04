import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/auth/is-admin";
import { SiteHeader } from "@/app/components/SiteHeader";
import { SiteFooter } from "@/app/components/SiteFooter";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (!(await isAdmin())) {
    redirect("/login?next=/admin");
  }
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <div className="flex-grow">{children}</div>
      <SiteFooter />
    </div>
  );
}
