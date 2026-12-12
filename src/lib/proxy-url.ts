export type ImageRefererKind =
  | "animesama"
  | "sushiscan"
  | "mangadex"
  | "anilist"
  | "kitsu"
  | "github";

// Hosts that serve images directly from global CDNs with permissive CORS and zero Referer block.
// Loading these directly in the browser is 5-10x faster and avoids serverless function invocations on Netlify!
const DIRECT_CDN_HOSTS = [
  "raw.githubusercontent.com",
  "cdn.jsdelivr.net",
  "s4.anilist.co",
  "media.kitsu.io",
  "media.kitsu.app",
];

export function toProxiedImageUrl(
  rawUrl: string | null | undefined,
  ref: ImageRefererKind = "github"
): string {
  if (!rawUrl) return "/images/hero-ink-banner.jpg";
  if (rawUrl.startsWith("/") && !rawUrl.startsWith("//")) {
    return rawUrl;
  }
  const normalized = rawUrl.startsWith("//") ? `https:${rawUrl}` : rawUrl;

  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    if (DIRECT_CDN_HOSTS.some((d) => host === d || host.endsWith(`.${d}`))) {
      return normalized;
    }
  } catch {
    // Fallback to proxy
  }

  return `/api/proxy-image?url=${encodeURIComponent(normalized)}&ref=${ref}`;
}

export function detectImageRef(url: string): ImageRefererKind {
  if (url.includes("sushiscan")) return "sushiscan";
  if (url.includes("mangadex")) return "mangadex";
  if (url.includes("anime-sama")) return "animesama";
  if (url.includes("anilist")) return "anilist";
  if (url.includes("kitsu")) return "kitsu";
  return "github";
}
