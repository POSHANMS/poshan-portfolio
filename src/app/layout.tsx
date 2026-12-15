import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import Cursor from "@/components/ui/Cursor";

import { AudioProvider } from "@/context/AudioContext";

const actOneDisplay = localFont({
  src: "../../public/fonts/Belleza-Regular.ttf",
  weight: "400",
  style: "normal",
  display: "swap",
  variable: "--font-act-one-display",
});

const actOneUtility = localFont({
  src: "../../public/fonts/Jost-Variable.ttf",
  weight: "100 900",
  style: "normal",
  display: "swap",
  variable: "--font-act-one-ui",
});

export const metadata: Metadata = {
  title: "Poshan MS - Full Stack Engineer Portfolio",
  description:
    "Immersive cyberpunk portfolio of Poshan MS, Full Stack Engineer. Showcasing 3D WebGL experiences, responsive web engineering, and scalable backend solutions.",
  metadataBase: new URL("https://portfolio.poshanms.dev"),
  openGraph: {
    title: "Poshan MS - Full Stack Engineer Portfolio",
    description:
      "Immersive cyberpunk portfolio of Poshan MS, Full Stack Engineer. Showcasing 3D WebGL experiences, responsive web engineering, and scalable backend solutions.",
    type: "website",
    locale: "en_US",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${actOneDisplay.variable} ${actOneUtility.variable} scroll-smooth`} suppressHydrationWarning>
      <body className="font-sans bg-[#050508] text-[#f0f0f0] antialiased min-h-screen selection:bg-[var(--electric-blue)]/30 selection:text-white" suppressHydrationWarning>
        <AudioProvider>
          <Cursor />

          {children}
        </AudioProvider>
      </body>
    </html>
  );
}
