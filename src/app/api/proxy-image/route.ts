import { NextRequest } from "next/server";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const ALLOWED_HOST_SUFFIXES = [
  "githubusercontent.com",
  "jsdelivr.net",
  "anime-sama.to",
  "anime-sama.org",
  "anime-sama.tv",
  "anime-sama.si",
  "anime-sama.fr",
  "sushiscan.net",
  "sushiscan.fr",
  "mangadex.org",
  "mangadex.network",
  "anilist.co",
  "kitsu.io",
  "kitsu.app",
];

function isAllowedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return ALLOWED_HOST_SUFFIXES.some(
    (suffix) => lower === suffix || lower.endsWith(`.${suffix}`)
  );
}

function fallbackSvgResponse(label: string) {
  const safeLabel = label.replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1120" viewBox="0 0 800 1120">
    <rect width="800" height="1120" fill="#11131c"/>
    <rect x="32" y="32" width="736" height="1056" rx="16" fill="#181b28" stroke="#2a3045" stroke-width="2"/>
    <text x="400" y="520" text-anchor="middle" fill="#f43f5e" font-family="sans-serif" font-size="28" font-weight="bold">SAMASCAN VF</text>
    <text x="400" y="570" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="18">${safeLabel}</text>
    <text x="400" y="605" text-anchor="middle" fill="#64748b" font-family="sans-serif" font-size="14">Changez de source VF en haut du lecteur si nécessaire</text>
  </svg>`;
  return new Response(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60",
    },
  });
}

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get("url");
  const refKind = request.nextUrl.searchParams.get("ref") || "github";

  if (!rawUrl) {
    return fallbackSvgResponse("URL d'image manquante");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return fallbackSvgResponse("URL d'image invalide");
  }

  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    !isAllowedHost(parsed.hostname)
  ) {
    return fallbackSvgResponse("Source externe non autorisée");
  }

  const headers: Record<string, string> = {
    Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
  };

  if (refKind === "mangadex" || parsed.hostname.includes("mangadex")) {
    headers["User-Agent"] = "SamaScanVF/1.0 (https://samascan.local)";
  } else if (refKind === "sushiscan" || parsed.hostname.includes("sushiscan")) {
    headers["User-Agent"] = BROWSER_UA;
    headers["Referer"] = "https://sushiscan.net/";
  } else if (refKind === "animesama" || parsed.hostname.includes("anime-sama")) {
    headers["User-Agent"] = BROWSER_UA;
    headers["Referer"] = `${parsed.origin}/`;
  } else {
    headers["User-Agent"] = BROWSER_UA;
  }

  const candidateUrls = [parsed.toString()];
  if (parsed.hostname === "anime-sama.to") {
    candidateUrls.push(
      parsed.toString().replace("https://anime-sama.to", "https://anime-sama.org")
    );
  }

  for (const targetUrl of candidateUrls) {
    try {
      const upstream = await fetch(targetUrl, {
        headers,
        signal: AbortSignal.timeout(12000),
      });

      if (!upstream.ok) {
        continue;
      }

      const contentType = upstream.headers.get("content-type") || "image/jpeg";
      if (contentType.includes("text/html")) {
        continue;
      }

      const buf = await upstream.arrayBuffer();
      if (buf.byteLength < 100) {
        continue;
      }

      return new Response(buf, {
        status: 200,
        headers: {
          "Content-Type": contentType,
          "Cache-Control":
            "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
        },
      });
    } catch {
      // Try next mirror if available
    }
  }

  return fallbackSvgResponse("Image momentanément indisponible");
}
