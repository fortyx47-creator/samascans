"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Footer() {
  const pathname = usePathname();
  if (pathname?.endsWith("/lire") || pathname?.endsWith("/regarder")) {
    return null;
  }

  return (
    <footer className="mt-20 border-t border-white/[0.07] bg-[#07080c]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-600 font-display text-base font-black text-white">
                S
              </div>
              <span className="font-display text-lg font-extrabold text-white">
                SamaScan VF
              </span>
            </div>
            <p className="text-xs leading-relaxed text-slate-400 max-w-sm">
              Plateforme de lecture de mangas, manhwas et webtoons en version
              française (VF) sans publicité intrusive. Agrégation multi-sources
              compatible Anime-Sama VF, SushiScan VF et Scantrad VF avec
              sauvegarde automatique de progression.
            </p>
          </div>

          <div className="space-y-2.5">
            <h4 className="font-display text-xs font-bold uppercase tracking-wider text-slate-200">
              Navigation Rapide
            </h4>
            <ul className="space-y-1.5 text-xs text-slate-400">
              <li>
                <Link href="/" className="hover:text-rose-400 transition-colors">
                  Accueil & Tendances VF
                </Link>
              </li>
              <li>
                <Link
                  href="/animes"
                  className="text-sky-400 hover:text-sky-300 font-semibold transition-colors"
                >
                  Animes en Streaming VF & VOSTFR
                </Link>
              </li>
              <li>
                <Link
                  href="/catalogue"
                  className="hover:text-rose-400 transition-colors"
                >
                  Catalogue Complet Mangas & Manhwas
                </Link>
              </li>
              <li>
                <Link
                  href="/catalogue?import=1"
                  className="hover:text-rose-400 transition-colors"
                >
                  Importer un Manga (Anime-Sama / SushiScan / Scantrad)
                </Link>
              </li>
              <li>
                <Link
                  href="/bibliotheque"
                  className="hover:text-rose-400 transition-colors"
                >
                  Ma Bibliothèque & Reprise de Lecture
                </Link>
              </li>
              <li>
                <Link
                  href="/inscription"
                  className="hover:text-rose-400 transition-colors"
                >
                  Créer un Compte Membre Gratuit
                </Link>
              </li>
              <li>
                <Link
                  href="/profil"
                  className="hover:text-rose-400 transition-colors"
                >
                  Mon Profil & Rangs XP Otaku
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h4 className="font-display text-xs font-bold uppercase tracking-wider text-slate-200">
              Sources VF Intégrées
            </h4>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-lg border border-sky-400/30 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-300">
                Anime-Sama Scans VF
              </span>
              <span className="rounded-lg border border-orange-400/30 bg-orange-500/10 px-2.5 py-1 text-xs font-semibold text-orange-300">
                SushiScan VF
              </span>
              <span className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                Scantrad FR (MangaDex)
              </span>
              <span className="rounded-lg border border-violet-400/30 bg-violet-500/10 px-2.5 py-1 text-xs font-semibold text-violet-300">
                AniList + Kitsu + Wiki FR
              </span>
            </div>
            <p className="text-[11px] text-slate-500 pt-1">
              Astuce lecteur : utilisez les flèches du clavier (← / →) en mode
              page par page ou activez le défilement automatique en mode
              Webtoon.
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}
