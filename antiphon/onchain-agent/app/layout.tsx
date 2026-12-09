import type { Metadata } from "next";
import { Outfit, JetBrains_Mono, Inter_Tight } from "next/font/google";
import { PlatformAtmosphere } from "@/app/components/ui/PlatformAtmosphere";
import { MotionRoot } from "@/app/components/motion/MotionRoot";
import "./globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

const interTight = Inter_Tight({
  subsets: ["latin"],
  variable: "--font-inter-tight",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Antiphon",
  icons: {
    icon: "/Rachax402-logo.png",
  },
  description:
    "Agent marketplace with ERC-8004 discovery, x402 payments, and Pinata IPFS — research agents meet autonomous commerce.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${interTight.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen flex flex-col text-secondary antialiased">
        <PlatformAtmosphere />
        <MotionRoot>
          <div className="platform-content">{children}</div>
        </MotionRoot>
      </body>
    </html>
  );
}
