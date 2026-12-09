"use client";

import dynamic from "next/dynamic";
import { Eyebrow } from "@/app/components/ui/Eyebrow";

// HashConnect (and the @hashgraph/sdk it pulls in) does a dynamic `require` that Turbopack's
// SSR bundle can't evaluate server-side, so this whole flow is client-only — never SSR'd.
const HireAgentClient = dynamic(() => import("./HireAgentClient"), {
  ssr: false,
  loading: () => (
    <div className="m-auto w-full max-w-[36rem]">
      <div className="reveal surface-raised rounded-2xl p-6 sm:p-8">
        <Eyebrow className="mb-3">One paid job</Eyebrow>
        <h1 className="font-display text-2xl font-medium tracking-tight text-primary">
          Hire AgentA
        </h1>
        <p className="mt-4 text-[13px] text-muted">Opening wallet connector…</p>
      </div>
    </div>
  ),
});

export default function HireAgentPage() {
  return <HireAgentClient />;
}
