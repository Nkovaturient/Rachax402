"use client";

import dynamic from "next/dynamic";

// HashConnect (and the @hashgraph/sdk it pulls in) does a dynamic `require` that Turbopack's
// SSR bundle can't evaluate server-side, so this whole flow is client-only — never SSR'd.
const HireAgentClient = dynamic(() => import("./HireAgentClient"), {
  ssr: false,
  loading: () => (
    <div className="w-full max-w-[32rem]">
      <div className="reveal surface-raised rounded-2xl p-7 sm:p-8">
        <p className="label-caps mb-4">Hire</p>
        <h1 className="font-display text-2xl font-medium tracking-tight text-primary">
          Hire AgentA
        </h1>
        <p className="mt-4 text-[13px] text-muted">Loading wallet connector...</p>
      </div>
    </div>
  ),
});

export default function HireAgentPage() {
  return <HireAgentClient />;
}
