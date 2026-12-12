import Link from "next/link";
import { Star, BookOpen, Sparkles, Bot } from "lucide-react";
import type { MangaRow } from "@/db/schema";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";

interface MangaCardProps {
  manga: MangaRow;
  rank?: number;
}

export function MangaCard({ manga, rank }: MangaCardProps) {
  const coverSrc = toProxiedImageUrl(
    manga.coverUrl,
    detectImageRef(manga.coverUrl)
  );
  const hasAnimeSama = Boolean(
    manga.animeSamaOeuvreName ||
      (manga.animeSamaEditions && manga.animeSamaEditions.length > 0)
  );
  const hasSushiScan = Boolean(manga.sushiScanSlug);
  const hasColorEdition = Boolean(
    manga.type === "Manhwa" ||
      manga.animeSamaEditions?.some((e) =>
        e.label.toLowerCase().includes("couleur")
      )
  );

  return (
    <div className="group relative flex flex-col rounded-xl bg-[#11131c] border border-white/[0.07] overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:border-rose-500/50 hover:shadow-[0_14px_34px_-10px_rgba(225,29,72,0.28)]">
      <Link
        href={`/manga/${manga.slug}`}
        className="relative aspect-[3/4.2] w-full overflow-hidden bg-[#181b28]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={coverSrc}
          alt={manga.title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-[#090a0f]/25 to-transparent opacity-90" />

        {typeof rank === "number" && (
          <div className="absolute top-2.5 left-2.5 flex h-8 min-w-8 items-center justify-center rounded-lg bg-rose-600/95 px-2 font-mono text-xs font-extrabold text-white shadow-lg">
            #{String(rank).padStart(2, "0")}
          </div>
        )}

        <div className="absolute top-2.5 right-2.5 flex flex-col items-end gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md bg-black/75 backdrop-blur-md px-2 py-0.5 text-[11px] font-bold text-amber-400 border border-white/10">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            {manga.ratingAvg}
          </span>
          {hasColorEdition && (
            <span className="inline-flex items-center gap-1 rounded-md bg-fuchsia-600/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white shadow">
              <Sparkles className="h-2.5 w-2.5" />
              Couleur
            </span>
          )}
        </div>

        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex flex-wrap items-center gap-1">
          {hasAnimeSama && (
            <span className="rounded bg-sky-500/20 border border-sky-400/35 px-1.5 py-0.5 text-[10px] font-semibold text-sky-300 backdrop-blur-sm">
              Anime-Sama
            </span>
          )}
          {hasSushiScan && (
            <span className="rounded bg-orange-500/20 border border-orange-400/35 px-1.5 py-0.5 text-[10px] font-semibold text-orange-300 backdrop-blur-sm">
              SushiScan
            </span>
          )}
          <span className="ml-auto rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
            VF
          </span>
        </div>
      </Link>

      <div className="flex flex-1 flex-col justify-between p-3.5 gap-2.5">
        <div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-1">
            <span className="font-medium text-rose-400">{manga.type}</span>
            <span className="truncate">{manga.status}</span>
          </div>
          <Link href={`/manga/${manga.slug}`}>
            <h3 className="font-display text-[15px] font-bold leading-snug text-slate-100 line-clamp-1 group-hover:text-rose-400 transition-colors">
              {manga.title}
            </h3>
          </Link>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
          <Link
            href={`/manga/${manga.slug}/lire?chapter=latest`}
            className="inline-flex flex-1 items-center justify-between rounded-lg bg-white/[0.04] hover:bg-rose-600/20 border border-white/[0.06] hover:border-rose-500/40 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-rose-200 transition-colors"
          >
            <span className="truncate font-mono text-[11px]">
              {manga.latestChapterLabel || "Lire en VF"}
            </span>
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-rose-400 ml-1.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
