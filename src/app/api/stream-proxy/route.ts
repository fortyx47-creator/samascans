import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

function isSafePublicUrl(parsed: URL): boolean {
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return false;
  }
  const h = parsed.hostname.toLowerCase();
  if (
    h === "localhost" ||
    h === "0.0.0.0" ||
    h === "[::1]" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    /^127\./.test(h) ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  ) {
    return false;
  }
  return true;
}

function resolveRequestBaseOrigin(request: NextRequest): string {
  const fwdProto = request.headers.get("x-forwarded-proto");
  const fwdHost =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (fwdHost) {
    const proto = fwdProto ? fwdProto.split(",")[0].trim() : "https";
    return `${proto}://${fwdHost.split(",")[0].trim()}`;
  }
  return request.nextUrl.origin;
}

function buildAbsoluteProxyUrl(
  baseOrigin: string,
  targetUrl: string,
  originRef: string
): string {
  return `${baseOrigin}/api/stream-proxy?url=${encodeURIComponent(
    targetUrl
  )}&origin=${encodeURIComponent(originRef)}`;
}

function rewriteM3u8Manifest(
  manifestText: string,
  manifestUrl: string,
  originRef: string,
  baseOrigin: string
): string {
  const lines = manifestText.split(/\r?\n/);

  return lines
    .filter((l) => !l.trim().startsWith("#EXT-X-I-FRAME-STREAM-INF"))
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;

      if (trimmed.startsWith("#")) {
        if (trimmed.includes('URI="')) {
          return line.replace(/URI="([^"]+)"/g, (_match, rawUri: string) => {
            try {
              const resolved = new URL(rawUri, manifestUrl).toString();
              return `URI="${buildAbsoluteProxyUrl(
                baseOrigin,
                resolved,
                originRef
              )}"`;
            } catch {
              return _match;
            }
          });
        }
        return line;
      }

      try {
        const resolved = new URL(trimmed, manifestUrl).toString();
        return buildAbsoluteProxyUrl(baseOrigin, resolved, originRef);
      } catch {
        return line;
      }
    })
    .join("\n");
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, Content-Type, Accept",
      "Access-Control-Max-Age": "86400",
    },
  });
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const rawUrl = sp.get("url") || "";
  const originRef = sp.get("origin") || "https://ansembed.net";
  const isDownload = sp.get("download") === "1";
  const downloadFilename = (sp.get("filename") || "episode-vf.mp4").replace(
    /[^a-zA-Z0-9._-]/g,
    "_"
  );

  if (!rawUrl) {
    return new Response("Missing stream URL", { status: 400 });
  }

  let parsedTarget: URL;
  try {
    parsedTarget = new URL(rawUrl);
  } catch {
    return new Response("Invalid stream URL", { status: 400 });
  }

  if (!isSafePublicUrl(parsedTarget)) {
    return new Response("Forbidden target host", { status: 403 });
  }

  let safeOrigin = "https://ansembed.net";
  try {
    const o = new URL(originRef);
    if (isSafePublicUrl(o)) {
      safeOrigin = o.origin;
    }
  } catch {
    // Keep default
  }

  const upstreamHeaders: Record<string, string> = {
    "User-Agent": BROWSER_UA,
    Accept: "*/*",
    Referer: `${safeOrigin}/`,
    Origin: safeOrigin,
  };

  const rangeHeader = request.headers.get("range");
  if (rangeHeader) {
    upstreamHeaders["Range"] = rangeHeader;
  }

  try {
    const upstream = await fetch(parsedTarget.toString(), {
      headers: upstreamHeaders,
      redirect: "follow",
      signal: AbortSignal.timeout(30000),
    });

    if (!upstream.ok && upstream.status !== 206) {
      return new Response(`Upstream error ${upstream.status}`, {
        status: upstream.status,
        headers: { "Access-Control-Allow-Origin": "*" },
      });
    }

    const contentType = (
      upstream.headers.get("content-type") || ""
    ).toLowerCase();
    const looksLikeM3u8 =
      !isDownload &&
      (parsedTarget.pathname.toLowerCase().endsWith(".m3u8") ||
        contentType.includes("mpegurl") ||
        contentType.includes("x-mpegurl"));

    if (looksLikeM3u8) {
      const text = await upstream.text();
      if (text.trimStart().startsWith("#EXTM3U")) {
        const baseOrigin = resolveRequestBaseOrigin(request);
        const finalManifestUrl = upstream.url || parsedTarget.toString();
        const rewritten = rewriteM3u8Manifest(
          text,
          finalManifestUrl,
          safeOrigin,
          baseOrigin
        );
        return new Response(rewritten, {
          status: 200,
          headers: {
            "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-store",
          },
        });
      }
    }

    const resHeaders = new Headers();
    const isTsSegment =
      parsedTarget.pathname.toLowerCase().endsWith(".ts") ||
      contentType.includes("mp2t");

    resHeaders.set(
      "Content-Type",
      isTsSegment
        ? "video/mp2t"
        : upstream.headers.get("content-type") || "video/mp4"
    );
    resHeaders.set("Access-Control-Allow-Origin", "*");
    resHeaders.set(
      "Access-Control-Expose-Headers",
      "Content-Length, Content-Range, Accept-Ranges"
    );
    resHeaders.set(
      "Accept-Ranges",
      upstream.headers.get("accept-ranges") || "bytes"
    );

    const contentLength = upstream.headers.get("content-length");
    if (contentLength) {
      resHeaders.set("Content-Length", contentLength);
    }

    const contentRange = upstream.headers.get("content-range");
    if (contentRange) {
      resHeaders.set("Content-Range", contentRange);
    }

    if (isDownload) {
      resHeaders.set(
        "Content-Disposition",
        `attachment; filename="${downloadFilename}"`
      );
    } else if (isTsSegment || parsedTarget.pathname.endsWith(".m4s")) {
      resHeaders.set("Cache-Control", "public, max-age=3600");
    } else {
      resHeaders.set("Cache-Control", "no-cache");
    }

    return new Response(upstream.body, {
      status: upstream.status,
      headers: resHeaders,
    });
  } catch (err) {
    console.error("Stream proxy error:", err);
    return new Response("Stream proxy timeout or network error", {
      status: 502,
      headers: { "Access-Control-Allow-Origin": "*" },
    });
  }
}
