import { SiteHeader } from "./components/SiteHeader";
import { SiteFooter } from "./components/SiteFooter";
import { LandingHero } from "./components/landing/LandingHero";
import { LandingStats } from "./components/landing/LandingStats";
import { LandingFeatures } from "./components/landing/LandingFeatures";
import { LandingSDGTeaser } from "./components/landing/LandingSDGTeaser";
import { LandingRoadmap } from "./components/landing/LandingRoadmap";
import { LandingCTA } from "./components/landing/LandingCTA";
import { LandingFAQ } from "./components/landing/LandingFAQ";
import { OrbField } from "./components/motion/OrbField";
import { Parallax } from "./components/motion/Parallax";

export default function LandingPage() {
  return (
    <div className="landing-smooth flex min-h-screen flex-col">
      <SiteHeader />
      <main className="relative flex-grow">
        <LandingHero />

        {/*
          Orb sits under both sections. Stats stays transparent; Features masks its
          wash so the top stays clear — otherwise the orb only shows in the seam gap.
        */}
        <div className="relative overflow-x-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-[min(9rem,12vw)] z-0 h-[min(140vw,1040px)] w-[min(140vw,1040px)] -translate-x-1/2 opacity-90"
            style={{
              maskImage: "radial-gradient(circle at 50% 46%, black 42%, transparent 78%)",
              WebkitMaskImage: "radial-gradient(circle at 50% 46%, black 42%, transparent 78%)",
            }}
          >
            <Parallax distance={28} scaleBy={0.035} className="h-full w-full">
              <OrbField className="h-full w-full" points={[120, 240]} />
            </Parallax>
          </div>

          <LandingStats />
          <LandingFeatures />
        </div>

        <LandingSDGTeaser />
        <LandingRoadmap />
        <LandingFAQ />
        <LandingCTA />
      </main>
      <SiteFooter />
    </div>
  );
}
