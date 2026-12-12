import Link from "next/link";
import { Play, Star, Tv, Bot } from "lucide-react";
import type { AnimeRow } from "@/db/schema";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";

interface AnimeCardProps {
  anime: AnimeRow;
  rank?: number;
}

export function AnimeCard({ anime, rank }: AnimeCardProps) {
  const coverSrc = toProxiedImageUrl(
    anime.coverUrl,
    detectImageRef(anime.coverUrl)
  );
  const seasonsCount = anime.seasons?.length || 1;

  return (
    <div className="group relative flex flex-col rounded-xl bg-[#11131c] border border-white/[0.07] overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:border-sky-500/55 hover:shadow-[0_14px_34px_-10px_rgba(14,165,233,0.28)]">
      <Link
        href={`/anime/${anime.slug}`}
        className="relative aspect-[3/4.2] w-full overflow-hidden bg-[#181b28]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={coverSrc}
          alt={anime.title}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />

        <div className="absolute inset-0 bg-gradient-to-t from-[#090a0f] via-[#090a0f]/25 to-transparent opacity-90" />

        {/* Hover Play Overlay */}
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-black/35">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-500 text-white shadow-xl shadow-sky-500/40 scale-90 group-hover:scale-100 transition-transform">
            <Play className="h-5 w-5 fill-white ml-0.5" />
          </div>
        </div>

        {typeof rank === "number" && (
          <div className="absolute top-2.5 left-2.5 flex h-8 min-w-8 items-center justify-center rounded-lg bg-sky-600/95 px-2 font-mono text-xs font-extrabold text-white shadow-lg">
            #{String(rank).padStart(2, "0")}
          </div>
        )}

        <div className="absolute top-2.5 right-2.5 flex flex-col items-end gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-md bg-black/75 backdrop-blur-md px-2 py-0.5 text-[11px] font-bold text-amber-400 border border-white/10">
            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
            {anime.ratingAvg}
          </span>
        </div>

        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex flex-wrap items-center gap-1">
          <span className="inline-flex items-center gap-1 rounded bg-sky-500/25 border border-sky-400/40 px-1.5 py-0.5 text-[10px] font-bold text-sky-200 backdrop-blur-sm">
            <Tv className="h-2.5 w-2.5" />
            {seasonsCount} {seasonsCount > 1 ? "Saisons" : "Saison"}
          </span>
          {anime.hasVf && (
            <span className="ml-auto rounded bg-rose-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
              VF
            </span>
          )}
          {anime.hasVostfr && (
            <span
              className={`${
                !anime.hasVf ? "ml-auto " : ""
              }rounded bg-indigo-600/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white`}
            >
              VO
            </span>
          )}
        </div>
      </Link>

      <div className="flex flex-1 flex-col justify-between p-3.5 gap-2.5">
        <div>
          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 mb-1">
            <span className="font-semibold text-sky-400 truncate">
              {anime.studio || "Anime"}
            </span>
            <span className="shrink-0">{anime.releaseYear || anime.status}</span>
          </div>
          <Link href={`/anime/${anime.slug}`}>
            <h3 className="font-display text-[15px] font-bold leading-snug text-slate-100 line-clamp-1 group-hover:text-sky-400 transition-colors">
              {anime.title}
            </h3>
          </Link>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
          <Link
            href={`/anime/${anime.slug}/regarder`}
            className="inline-flex flex-1 items-center justify-between rounded-lg bg-white/[0.04] hover:bg-sky-500/20 border border-white/[0.06] hover:border-sky-400/40 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:text-sky-200 transition-colors"
          >
            <span className="truncate font-mono text-[11px]">
              {anime.latestEpisodeLabel || anime.episodesInfo || "Regarder"}
            </span>
            <Play className="h-3.5 w-3.5 shrink-0 text-sky-400 fill-sky-400 ml-1.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
