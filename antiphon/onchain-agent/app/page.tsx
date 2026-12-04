import { SiteHeader } from "./components/SiteHeader";
import { SiteFooter } from "./components/SiteFooter";
import { LandingHero } from "./components/landing/LandingHero";
import { LandingStats } from "./components/landing/LandingStats";
import { LandingFeatures } from "./components/landing/LandingFeatures";
import { LandingSDGTeaser } from "./components/landing/LandingSDGTeaser";
import { LandingCTA } from "./components/landing/LandingCTA";
import { LandingFAQ } from "./components/landing/LandingFAQ";

export default function LandingPage() {
  return (
    <div className="landing-smooth flex min-h-screen flex-col">
      <SiteHeader />
      <main className="relative flex-grow">
        <LandingHero />
        <LandingStats />
        <LandingFeatures />
        <LandingSDGTeaser />
        <LandingCTA />
        <LandingFAQ />
      </main>
      <SiteFooter />
    </div>
  );
}
