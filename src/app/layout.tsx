import type { Metadata } from "next";
import type { ReactNode } from "react";
import {
  Outfit,
  Plus_Jakarta_Sans,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { AuthProvider } from "@/components/AuthProvider";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  weight: ["600", "700", "800", "900"],
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  weight: ["500", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "SamaScan VF — Animes Streaming, Mangas, Manhwas & Scans VF",
  description:
    "Regardez vos animes en VF/VOSTFR avec option Twixtor & téléchargement et lisez vos mangas, manhwas et webtoons en version française (VF) sans publicité.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="fr"
      className={`${outfit.variable} ${jakarta.variable} ${jetbrains.variable} dark`}
    >
      <body className="min-h-screen flex flex-col bg-[#090a0f] text-slate-100 antialiased selection:bg-rose-600 selection:text-white">
        <AuthProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
