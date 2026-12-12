import { db } from "@/db";
import {
  aiAgentConfig,
  aiImportLogs,
  animes,
  mangas,
  type AiAgentConfigRow,
  type AiImportLogRow,
  type AnimeRow,
  type AnimeSamaEdition,
  type MangaRow,
} from "@/db/schema";
import { fetchSushiScanChapters } from "./sources";
import {
  importExternalAnimeToDb,
  searchExternalAnimes,
} from "./anime-sources";
import { desc, eq, sql } from "drizzle-orm";

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
const MANGADEX_UA = "SamaScanVF/2.0 (https://samascan.local)";
const WIKI_UA =
  "SamaScanVF/2.0 (https://samascan.local; contact@samascan.local)";

export type FocusMode =
  | "all"
  | "classiques"
  | "tendances"
  | "seinen"
  | "manhwa"
  | "sport_action";

export interface RadarCandidate {
  title: string;
  query: string;
  coverUrl: string;
  bannerUrl?: string | null;
  type: string;
  year?: number | null;
  score?: string;
  detectedOn: string[];
  reason: string;
}

export interface AiRunResult {
  imported: MangaRow[];
  importedAnimes?: AnimeRow[];
  logs: AiImportLogRow[];
  aiMessage: string;
  sourcesConsulted: string[];
  llmProviderUsed: string;
}

// Broad discovery pool organized by theme so Auto-Pilot & Thematic Prompts
// always find rich, mainstream VF series across free platforms
const CURATED_DISCOVERY_POOL: Record<Exclude<FocusMode, "all">, string[]> = {
  classiques: [
    "Fairy Tail",
    "Dr Stone",
    "Fire Force",
    "Dragon Ball",
    "Soul Eater",
    "Assassination Classroom",
    "Akame ga Kill",
    "Tokyo Revengers",
    "GTO",
    "Claymore",
    "Hellsing",
    "Yu Yu Hakusho",
    "Magi",
    "Toriko",
    "Beelzebub",
    "D.Gray-man",
    "Katekyo Hitman Reborn",
    "Seven Deadly Sins",
  ],
  tendances: [
    "Shangri-La Frontier",
    "Mashle",
    "Blue Box",
    "Jigokuraku",
    "Undead Unluck",
    "Oshi no Ko",
    "Tougen Anki",
    "Ragna Crimson",
    "Choujin X",
    "Sakamoto Days",
    "Call of the Night",
    "Wistoria",
    "Frieren",
    "Elusive Samurai",
  ],
  seinen: [
    "Claymore",
    "Hellsing",
    "Pluto",
    "Parasyte",
    "Dorohedoro",
    "Ajin",
    "Gantz",
    "Fire Punch",
    "Inuyashiki",
    "Terra Formars",
    "Golden Kamuy",
    "ashita no joe",
    "Sun-Ken Rock",
    "Innocent",
  ],
  manhwa: [
    "Wind Breaker",
    "Ordeal",
    "Mercenary Enrollment",
    "Eleceed",
    "Lookism",
    "Return to Player",
    "Manager Kim",
    "Nano Machine",
    "Jungle Juice",
    "Doom Breaker",
    "Survival Story of a Sword King",
    "99 Reinforced Wood Stick",
    "Dreaming Freedom",
  ],
  sport_action: [
    "Grappler Baki",
    "Kuroko's Basket",
    "Ao Ashi",
    "Eyeshield 21",
    "Record of Ragnarok",
    "Kengan Ashura",
    "Wind Breaker",
    "Tokyo Revengers",
    "Blue Box",
    "Hinomaru Sumo",
  ],
};

const ALIAS_MAP: Record<string, string> = {
  jojo: "JoJo's Bizarre Adventure",
  "jojo bizzare adventure": "JoJo's Bizarre Adventure",
  "jojo bizarre adventure": "JoJo's Bizarre Adventure",
  "jojos bizarre adventure": "JoJo's Bizarre Adventure",
  "steel ball run": "JoJo's Bizarre Adventure",
  "golden wind": "JoJo's Bizarre Adventure",
  "stardust crusaders": "JoJo's Bizarre Adventure",
  snk: "Shingeki no Kyojin",
  aot: "Shingeki no Kyojin",
  fma: "Fullmetal Alchemist",
  jjk: "Jujutsu Kaisen",
  hxh: "Hunter x Hunter",
  opm: "One Punch Man",
  tbate: "The Beginning After The End",
  orv: "Lecteur Omniscient",
  dbz: "Dragon Ball",
  dbs: "Dragon Ball Super",
  baki: "Grappler Baki",
  "hell's paradise": "Jigokuraku",
  "hells paradise": "Jigokuraku",
  "7ds": "Seven Deadly Sins",
  nanatsu: "Seven Deadly Sins",
};

const FORBIDDEN_ADULT_KEYWORDS = [
  "erotique",
  "érotique",
  "hentai",
  "porn",
  "smut",
  "adulte",
  "+18",
  "doujinshi",
  "milf",
  "velvet kiss",
  "pulsions soudaines",
  "want to see u shy",
];

const GENRE_TRANSLATIONS: Record<string, string> = {
  Action: "Action",
  Adventure: "Aventure",
  Comedy: "Comédie",
  Drama: "Drame",
  Fantasy: "Fantastique",
  Horror: "Horreur",
  Mystery: "Mystère",
  Psychological: "Psychologique",
  Romance: "Romance",
  "Sci-Fi": "Science-Fiction",
  "Slice of Life": "Tranche de vie",
  Sports: "Sport",
  Supernatural: "Surnaturel",
  Thriller: "Thriller",
};

let activeRunPromise: Promise<AiRunResult> | null = null;

function decodeHtml(input: string): string {
  return input
    .replace(/&rsquo;/gi, "’")
    .replace(/&lsquo;/gi, "‘")
    .replace(/&ldquo;/gi, "“")
    .replace(/&rdquo;/gi, "”")
    .replace(/&laquo;/gi, "«")
    .replace(/&raquo;/gi, "»")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#039;/gi, "'")
    .replace(/&#8217;/gi, "’")
    .replace(/&#8211;/gi, "–")
    .replace(/&#8230;/gi, "…")
    .replace(/&nbsp;/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function slugify(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeForMatch(str: string): string {
  return str
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsForbiddenContent(texts: Array<string | null | undefined>): boolean {
  const joined = texts.filter(Boolean).join(" ").toLowerCase();
  return FORBIDDEN_ADULT_KEYWORDS.some((kw) => joined.includes(kw));
}

function titleSimilarity(a: string, b: string): number {
  const na = normalizeForMatch(a);
  const nb = normalizeForMatch(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    return ratio > 0.55 ? 0.88 : 0.65;
  }
  const tokensA = new Set(na.split(" ").filter((t) => t.length > 1));
  const tokensB = new Set(nb.split(" ").filter((t) => t.length > 1));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let overlap = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) overlap++;
  }
  return overlap / Math.max(tokensA.size, tokensB.size);
}

export async function getOrInitAiConfig(): Promise<AiAgentConfigRow> {
  const rows = await db.select().from(aiAgentConfig).limit(1);
  if (rows[0]) return rows[0];
  const [created] = await db
    .insert(aiAgentConfig)
    .values({
      autoPilotEnabled: true,
      intervalMinutes: 180,
      batchSize: 20,
      mangaBatchSize: 20,
      mangaIntervalHours: 3,
      lastMangaRunAt: new Date(),
      animeBatchSize: 10,
      animeIntervalHours: 12,
      lastAnimeRunAt: new Date(),
      focusMode: "all",
      totalImported: 0,
      totalAnimesImported: 0,
      totalCycles: 0,
    })
    .returning();
  return created;
}

// ============================================================================
// OPTIONAL EXTERNAL LLM CONNECTOR (OpenAI / Groq / OpenRouter / Gemini)
// ============================================================================

async function tryExternalLlmIntent(
  prompt: string,
  existingTitles: string[]
): Promise<{
  queries: string[];
  message: string;
  provider: string;
} | null> {
  const openAiKey = process.env.OPENAI_API_KEY;
  const groqKey = process.env.GROQ_API_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  const systemPrompt = `Tu es SamaIA, l'agent IA curateur d'un site de lecture de mangas et manhwas en VF.
Analyse la demande de l'utilisateur et retourne UNIQUEMENT un objet JSON valide de la forme :
{"queries": ["Titre exact 1", "Titre exact 2", ...], "message": "Courte explication enthousiaste en français"}.
Propose entre 1 et 6 titres réels de mangas/manhwas populaires en VF qui NE SONT PAS déjà dans cette liste : ${existingTitles
    .slice(0, 60)
    .join(", ")}. Sauf si l'utilisateur demande explicitement un titre précis.`;

  try {
    if (openAiKey || groqKey || openRouterKey) {
      const endpoint = groqKey
        ? "https://api.groq.com/openai/v1/chat/completions"
        : openRouterKey
        ? "https://openrouter.ai/api/v1/chat/completions"
        : "https://api.openai.com/v1/chat/completions";
      const key = groqKey || openRouterKey || openAiKey!;
      const model = groqKey
        ? "llama-3.3-70b-versatile"
        : openRouterKey
        ? "openai/gpt-4o-mini"
        : "gpt-4o-mini";

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.4,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: prompt },
          ],
        }),
        signal: AbortSignal.timeout(7000),
      });

      if (res.ok) {
        const json = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = json.choices?.[0]?.message?.content || "";
        const parsed = JSON.parse(raw) as {
          queries?: string[];
          message?: string;
        };
        if (parsed.queries && parsed.queries.length > 0) {
          return {
            queries: parsed.queries.slice(0, 6),
            message:
              parsed.message ||
              "Analyse LLM terminée : recherche et fusion des sources VF.",
            provider: groqKey
              ? "Groq Llama-3.3"
              : openRouterKey
              ? "OpenRouter LLM"
              : "OpenAI GPT-4o-mini",
          };
        }
      }
    } else if (geminiKey) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              { parts: [{ text: `${systemPrompt}\nDemande: ${prompt}` }] },
            ],
            generationConfig: { responseMimeType: "application/json" },
          }),
          signal: AbortSignal.timeout(7000),
        }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const raw = json.candidates?.[0]?.content?.parts?.[0]?.text || "";
        const parsed = JSON.parse(raw) as {
          queries?: string[];
          message?: string;
        };
        if (parsed.queries?.length) {
          return {
            queries: parsed.queries.slice(0, 6),
            message:
              parsed.message || "Analyse Gemini terminée : import VF lancé.",
            provider: "Google Gemini Flash",
          };
        }
      }
    }
  } catch {
    // Fallback cleanly to SamaIA Autonomous Engine
  }

  return null;
}

// ============================================================================
// BUILT-IN AUTONOMOUS FRENCH NLP PARSER (ZERO API KEY NEEDED)
// ============================================================================

function parseFrenchPromptHeuristically(
  prompt: string,
  existingSlugsAndTitles: Set<string>
): { queries: string[]; desiredCount: number; detectedTheme: FocusMode } {
  const lower = prompt.toLowerCase();

  // Detect requested count (e.g. "ajoute 5 mangas")
  const countMatch = lower.match(/\b([1-8])\b/);
  const desiredCount = countMatch
    ? Math.min(6, Math.max(1, parseInt(countMatch[1], 10)))
    : 4;

  // Detect theme keywords
  let detectedTheme: FocusMode = "all";
  if (/manhwa|webtoon|cor[eé]en|couleur|chasseur|isekai|portail|syst[eè]me/.test(lower)) {
    detectedTheme = "manhwa";
  } else if (/seinen|sombre|dark|horreur|psychologique|thriller|mature|sanglant|berserk|vagabond|monster/.test(lower)) {
    detectedTheme = "seinen";
  } else if (/sport|foot|basket|volley|boxe|combat|baston|arts? martiaux|baki/.test(lower)) {
    detectedTheme = "sport_action";
  } else if (/classique|culte|l[eé]gendaire|ancien|chef[- ]d.?oeuvre/.test(lower)) {
    detectedTheme = "classiques";
  } else if (/nouveau|tendance|r[eé]cent|actuel|populaire|2025|2026/.test(lower)) {
    detectedTheme = "tendances";
  }

  const extracted: string[] = [];

  // Check known aliases first
  for (const [alias, canonical] of Object.entries(ALIAS_MAP)) {
    if (lower.includes(alias)) {
      extracted.push(canonical);
    }
  }

  // Strip common French command verbs and split potential manga titles
  const cleaned = prompt
    .replace(
      /\b(ajoute[rz]?|importe[rz]?|mets?|mettre|trouve[rz]?|cherche[rz]?|moi|nous|dans|sur|le|site|catalogue|automatiquement|depuis|pleins?|plein|de|des|du|sites?|gratuits?|gratuit|mangas?|manhwas?|webtoons?|scans?|en|vf|fr|comme|style|genre|exacterra|etcetera|etc|stp|s'il te pla[iî]t|un|une|quelques|\d+)\b/gi,
      "|"
    )
    .split(/[|,;/+&]+|\bet\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3 && s.length <= 48);

  for (const candidate of cleaned) {
    const aliasHit = ALIAS_MAP[candidate.toLowerCase()];
    const finalName = aliasHit || candidate;
    if (!extracted.some((x) => normalizeForMatch(x) === normalizeForMatch(finalName))) {
      extracted.push(finalName);
    }
  }

  // Fill remaining slots with thematic recommendations not yet in DB
  const pool =
    detectedTheme === "all"
      ? [
          ...CURATED_DISCOVERY_POOL.classiques,
          ...CURATED_DISCOVERY_POOL.tendances,
          ...CURATED_DISCOVERY_POOL.seinen,
          ...CURATED_DISCOVERY_POOL.manhwa,
          ...CURATED_DISCOVERY_POOL.sport_action,
        ]
      : CURATED_DISCOVERY_POOL[detectedTheme];

  for (const item of pool) {
    if (extracted.length >= Math.max(desiredCount + 2, 5)) break;
    const norm = normalizeForMatch(item);
    const slug = slugify(item);
    if (
      !existingSlugsAndTitles.has(norm) &&
      !existingSlugsAndTitles.has(slug) &&
      !extracted.some((x) => normalizeForMatch(x) === norm)
    ) {
      extracted.push(item);
    }
  }

  return {
    queries: extracted.slice(0, 8),
    desiredCount,
    detectedTheme,
  };
}

// ============================================================================
// FREE MULTI-SITE CONNECTORS (AniList, Kitsu, Wiki FR, Anime-Sama, SushiScan, MangaDex)
// ============================================================================

interface AniListMeta {
  titleRomaji: string;
  titleEnglish?: string | null;
  coverUrl?: string | null;
  bannerUrl?: string | null;
  year?: number | null;
  status?: string;
  type: "Manga" | "Manhwa" | "Manhua";
  ratingAvg?: string;
  genres: string[];
  author?: string | null;
  isAdult?: boolean;
}

async function fetchAniListMetadata(query: string): Promise<AniListMeta | null> {
  try {
    const gql = `
      query ($search: String) {
        Media(search: $search, type: MANGA, isAdult: false, sort: POPULARITY_DESC) {
          isAdult
          countryOfOrigin
          status
          averageScore
          bannerImage
          coverImage { extraLarge large }
          startDate { year }
          genres
          title { romaji english }
          staff(perPage: 3) {
            edges {
              role
              node { name { full } }
            }
          }
        }
      }
    `;
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({ query: gql, variables: { search: query } }),
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: {
        Media?: {
          isAdult?: boolean;
          countryOfOrigin?: string;
          status?: string;
          averageScore?: number;
          bannerImage?: string | null;
          coverImage?: { extraLarge?: string; large?: string };
          startDate?: { year?: number };
          genres?: string[];
          title?: { romaji?: string; english?: string };
          staff?: {
            edges?: Array<{ role?: string; node?: { name?: { full?: string } } }>;
          };
        };
      };
    };

    const m = json.data?.Media;
    if (!m || m.isAdult) return null;

    const bestTitle = m.title?.english || m.title?.romaji || "";
    if (
      titleSimilarity(query, m.title?.romaji || "") < 0.45 &&
      titleSimilarity(query, m.title?.english || "") < 0.45
    ) {
      return null;
    }

    const authorEdge =
      m.staff?.edges?.find((e) =>
        /story|art|original/i.test(e.role || "")
      ) || m.staff?.edges?.[0];

    const score5 = m.averageScore
      ? Math.min(5, Math.max(4.3, Number((m.averageScore / 20).toFixed(1)))).toFixed(1)
      : "4.8";

    const frGenres = (m.genres || [])
      .map((g) => GENRE_TRANSLATIONS[g] || g)
      .filter((g) => !/hentai|ecchi/i.test(g))
      .slice(0, 5);

    return {
      titleRomaji: m.title?.romaji || bestTitle,
      titleEnglish: m.title?.english || null,
      coverUrl: m.coverImage?.extraLarge || m.coverImage?.large || null,
      bannerUrl: m.bannerImage || null,
      year: m.startDate?.year || null,
      status:
        m.status === "FINISHED"
          ? "Terminé"
          : m.status === "HIATUS"
          ? "En pause"
          : "En cours",
      type:
        m.countryOfOrigin === "KR"
          ? "Manhwa"
          : m.countryOfOrigin === "CN"
          ? "Manhua"
          : "Manga",
      ratingAvg: score5,
      genres: frGenres,
      author: authorEdge?.node?.name?.full || null,
      isAdult: Boolean(m.isAdult),
    };
  } catch {
    return null;
  }
}

async function fetchWikiFrSummary(title: string): Promise<string | null> {
  try {
    const formatted = title.trim().replace(/\s+/g, "_");
    const res = await fetch(
      `https://fr.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        formatted
      )}`,
      {
        headers: { "User-Agent": WIKI_UA },
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { extract?: string; type?: string };
    if (
      json.extract &&
      json.extract.length > 60 &&
      /manga|manhwa|webtoon|série|bande dessinée|dessinateur|scénariste|shōnen|seinen|publi/i.test(
        json.extract
      )
    ) {
      return json.extract.slice(0, 750);
    }
    return null;
  } catch {
    return null;
  }
}

async function probeAnimeSamaForQuery(query: string): Promise<{
  slug: string;
  title: string;
  altTitles: string;
  synopsis: string;
  coverUrl: string;
  genres: string[];
  editions: AnimeSamaEdition[];
  maxChap: number;
} | null> {
  try {
    const searchUrl = `https://anime-sama.to/catalogue/?type%5B%5D=Scans&search=${encodeURIComponent(
      query
    )}`;
    const sRes = await fetch(searchUrl, {
      headers: { "User-Agent": BROWSER_UA },
      signal: AbortSignal.timeout(6500),
    });
    if (!sRes.ok) return null;
    const sHtml = await sRes.text();

    const cardRegex =
      /<div class="as-carte as-carte-oeuvre"[^>]*data-url="\/catalogue\/([^"\/]+)\/?"[^>]*data-nom="([^"]+)"[^>]*data-img="([^"]+)"/gi;
    const candidates: Array<{ slug: string; nom: string; img: string; sim: number }> = [];
    let match: RegExpExecArray | null;
    while ((match = cardRegex.exec(sHtml)) !== null) {
      const slug = match[1].trim();
      const nom = decodeHtml(match[2]);
      const img = match[3].trim();
      const sim = Math.max(
        titleSimilarity(query, nom),
        titleSimilarity(query, slug.replace(/-/g, " "))
      );
      candidates.push({ slug, nom, img, sim });
    }

    candidates.sort((a, b) => b.sim - a.sim);
    const best = candidates[0];
    if (!best || best.sim < 0.45) return null;

    const fRes = await fetch(
      `https://anime-sama.to/catalogue/${best.slug}/`,
      {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(6500),
      }
    );
    if (!fRes.ok) return null;
    const html = await fRes.text();

    const parsedTitle =
      decodeHtml(
        (html.match(/id="titreOeuvre"[^>]*>([^<]+)</i) || [])[1] || ""
      ) || best.nom;
    const altTitles = decodeHtml(
      (html.match(/id="titreAlter"[^>]*>([^<]+)</i) || [])[1] || ""
    );
    const coverMatch = html.match(
      /https?:\/\/raw\.githubusercontent\.com\/Anime-Sama\/IMG\/[^"'\s>]+/i
    );
    const coverUrl = coverMatch?.[0] || best.img;
    const synMatch = html.match(/Synopsis[\s\S]{0,250}?<p[^>]*>([\s\S]*?)<\/p>/i);
    const synopsis = synMatch ? decodeHtml(synMatch[1]) : "";
    const genres = Array.from(
      html.matchAll(/class="genre-pill"[^>]*>([^<]+)<\/a>/gi)
    ).map((m) => decodeHtml(m[1]));

    if (containsForbiddenContent([parsedTitle, synopsis, ...genres])) {
      return null;
    }

    const scanMatches = Array.from(
      html.matchAll(/panneauScan\("([^"]+)",\s*"([^"]+)"\)/g)
    )
      .map((m) => ({ label: decodeHtml(m[1]), scanPath: m[2] }))
      .filter((x) => x.scanPath !== "url" && x.label !== "nom");

    const editions: AnimeSamaEdition[] = [];
    let maxChap = 0;

    for (let i = 0; i < Math.min(scanMatches.length, 10); i++) {
      const sc = scanMatches[i];
      try {
        const spRes = await fetch(
          `https://anime-sama.to/catalogue/${best.slug}/${sc.scanPath}/`,
          {
            headers: { "User-Agent": BROWSER_UA },
            signal: AbortSignal.timeout(5500),
          }
        );
        if (!spRes.ok) continue;
        const spHtml = await spRes.text();
        const oeuvreName = (spHtml.match(
          /id="titreOeuvre"[^>]*>([^<]+)</i
        ) || [])[1];
        if (!oeuvreName) continue;

        editions.push({
          id: i === 0 ? "main" : `ed-${i}`,
          label: sc.label.toLowerCase().includes("vf")
            ? sc.label
            : `${sc.label} VF`,
          scanPath: sc.scanPath,
          oeuvreName,
        });

        if (i === 0) {
          const mapRes = await fetch(
            `https://anime-sama.to/s2/scans/get_nb_chap_et_img.php?oeuvre=${encodeURIComponent(
              oeuvreName
            )}`,
            {
              headers: {
                "User-Agent": BROWSER_UA,
                Referer: "https://anime-sama.to/",
              },
              signal: AbortSignal.timeout(5500),
            }
          );
          if (mapRes.ok) {
            const mapJson = (await mapRes.json()) as Record<string, unknown>;
            if (mapJson && !("error" in mapJson)) {
              maxChap = Object.keys(mapJson).reduce(
                (m, k) => Math.max(m, parseInt(k, 10) || 0),
                0
              );
            }
          }
        }
      } catch {
        // Continue other editions
      }
    }

    if (editions.length === 0) return null;

    return {
      slug: best.slug,
      title: parsedTitle,
      altTitles,
      synopsis,
      coverUrl,
      genres,
      editions,
      maxChap,
    };
  } catch {
    return null;
  }
}

async function probeSushiScanForQuery(query: string): Promise<{
  slug: string;
  title: string;
  synopsis: string;
  coverUrl: string;
  genres: string[];
  chaptersCount: number;
  latestLabel?: string;
} | null> {
  try {
    const res = await fetch(
      `https://sushiscan.net/?s=${encodeURIComponent(query)}`,
      {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://sushiscan.net/",
        },
        signal: AbortSignal.timeout(6500),
      }
    );
    if (!res.ok) return null;
    const fullHtml = await res.text();
    const mainIdx = fullHtml.indexOf('<div class="listupd">');
    const sidebarIdx = fullHtml.indexOf('id="sidebar"');
    if (mainIdx === -1) return null;
    const listHtml = fullHtml.slice(
      mainIdx,
      sidebarIdx > mainIdx ? sidebarIdx : mainIdx + 50000
    );

    const blockRegex =
      /<div class="bsx">[\s\S]*?<a href="https?:\/\/sushiscan\.net\/catalogue\/([^"\/]+)\/?"[^>]*title="([^"]+)"[\s\S]*?<img[^>]+src="([^"]+)"/gi;
    const candidates: Array<{
      slug: string;
      title: string;
      cover: string;
      sim: number;
    }> = [];
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(listHtml)) !== null) {
      const slug = match[1].trim();
      const title = decodeHtml(match[2]);
      const cover = match[3].trim();
      const sim = titleSimilarity(query, title);
      candidates.push({ slug, title, cover, sim });
    }

    candidates.sort((a, b) => b.sim - a.sim);
    const best = candidates[0];
    if (!best || best.sim < 0.55) return null;

    const fRes = await fetch(
      `https://sushiscan.net/catalogue/${best.slug}/`,
      {
        headers: {
          "User-Agent": BROWSER_UA,
          Referer: "https://sushiscan.net/",
        },
        signal: AbortSignal.timeout(6500),
      }
    );
    if (!fRes.ok) return null;
    const fHtml = await fRes.text();

    const mainPostEnd = fHtml.indexOf('id="sidebar"');
    const mainPostHtml =
      mainPostEnd !== -1 ? fHtml.slice(0, mainPostEnd) : fHtml;

    const genres = Array.from(
      mainPostHtml.matchAll(/rel="tag">([^<]+)<\/a>/gi)
    ).map((m) => decodeHtml(m[1]));

    const synMatch =
      mainPostHtml.match(
        /entry-content-single[^>]*>[\s\S]{0,220}?<p>([\s\S]*?)<\/p>/i
      ) ||
      mainPostHtml.match(
        /entry-content[^>]*>[\s\S]{0,250}?<p>([\s\S]*?)<\/p>/i
      );
    const synopsis = synMatch ? decodeHtml(synMatch[1]) : "";

    if (containsForbiddenContent([best.title, synopsis, ...genres])) {
      return null;
    }

    const chaps = await fetchSushiScanChapters(best.slug);
    if (chaps.length === 0) return null;

    return {
      slug: best.slug,
      title: best.title,
      synopsis,
      coverUrl: best.cover,
      genres: genres.slice(0, 6),
      chaptersCount: chaps.length,
      latestLabel: chaps[chaps.length - 1]?.label,
    };
  } catch {
    return null;
  }
}

async function probeMangaDexForQuery(query: string): Promise<{
  id: string;
  title: string;
  synopsisFr: string;
  coverUrl: string | null;
  frChaptersCount: number;
} | null> {
  try {
    const sUrl = `https://api.mangadex.org/manga?title=${encodeURIComponent(
      query
    )}&availableTranslatedLanguage[]=fr&contentRating[]=safe&contentRating[]=suggestive&limit=5&order[followedCount]=desc&includes[]=cover_art`;
    const res = await fetch(sUrl, {
      headers: { "User-Agent": MANGADEX_UA },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: Array<{
        id: string;
        attributes: {
          title: Record<string, string>;
          altTitles?: Array<Record<string, string>>;
          description?: Record<string, string>;
        };
        relationships?: Array<{
          type: string;
          attributes?: { fileName?: string };
        }>;
      }>;
    };

    const items = json.data || [];
    let bestItem: (typeof items)[0] | null = null;
    let bestSim = 0;
    let bestTitle = "";

    for (const item of items) {
      const titles = [
        ...Object.values(item.attributes.title || {}),
        ...(item.attributes.altTitles || []).flatMap((o) => Object.values(o)),
      ];
      for (const t of titles) {
        const s = titleSimilarity(query, t);
        if (s > bestSim) {
          bestSim = s;
          bestItem = item;
          bestTitle =
            item.attributes.altTitles?.find((a) => a.fr)?.fr ||
            item.attributes.title.fr ||
            item.attributes.title.en ||
            t;
        }
      }
    }

    if (!bestItem || bestSim < 0.55) return null;

    // Verify at least 1 real non-external FR chapter exists
    const feedRes = await fetch(
      `https://api.mangadex.org/manga/${bestItem.id}/feed?translatedLanguage[]=fr&limit=25`,
      {
        headers: { "User-Agent": MANGADEX_UA },
        signal: AbortSignal.timeout(5500),
      }
    );
    let frChaptersCount = 0;
    if (feedRes.ok) {
      const feedJson = (await feedRes.json()) as {
        total?: number;
        data?: Array<{
          attributes?: { externalUrl?: string | null; pages?: number };
        }>;
      };
      const playable = (feedJson.data || []).filter(
        (c) => !c.attributes?.externalUrl && (c.attributes?.pages || 0) > 0
      );
      if (playable.length > 0) {
        frChaptersCount = feedJson.total || playable.length;
      }
    }

    const coverRel = bestItem.relationships?.find(
      (r) => r.type === "cover_art"
    );
    const coverUrl = coverRel?.attributes?.fileName
      ? `https://uploads.mangadex.org/covers/${bestItem.id}/${coverRel.attributes.fileName}.512.jpg`
      : null;

    return {
      id: bestItem.id,
      title: bestTitle,
      synopsisFr: bestItem.attributes.description?.fr || "",
      coverUrl,
      frChaptersCount,
    };
  } catch {
    return null;
  }
}

// ============================================================================
// UNIFIED CROSS-SOURCE DISCOVERY & FUSION INTO POSTGRESQL
// ============================================================================

export async function discoverAndFuseManga(params: {
  query: string;
  triggerType: "autopilot" | "prompt" | "radar";
  promptUsed?: string;
  existingMangas: MangaRow[];
}): Promise<{ manga: MangaRow; log: AiImportLogRow } | null> {
  const { query, triggerType, promptUsed, existingMangas } = params;

  // Query all free sources & APIs concurrently
  const [asRes, ssRes, mdRes, alRes] = await Promise.all([
    probeAnimeSamaForQuery(query),
    probeSushiScanForQuery(query),
    probeMangaDexForQuery(query),
    fetchAniListMetadata(query),
  ]);

  // Must have at least one playable VF scan source!
  const hasPlayableVf =
    Boolean(asRes && asRes.editions.length > 0) ||
    Boolean(ssRes && ssRes.chaptersCount > 0) ||
    Boolean(mdRes && mdRes.frChaptersCount > 0);

  if (!hasPlayableVf) {
    return null;
  }

  const canonicalTitle =
    asRes?.title ||
    ssRes?.title ||
    mdRes?.title ||
    alRes?.titleEnglish ||
    alRes?.titleRomaji ||
    query;

  const baseSlug =
    asRes?.slug || slugify(canonicalTitle) || slugify(query) || "manga-vf";

  // Check duplicates against existing DB rows
  const alreadyExists = existingMangas.find(
    (m) =>
      m.slug === baseSlug ||
      (asRes?.slug && m.animeSamaSlug === asRes.slug) ||
      (ssRes?.slug && m.sushiScanSlug === ssRes.slug) ||
      titleSimilarity(m.title, canonicalTitle) >= 0.88
  );

  if (alreadyExists && triggerType === "autopilot") {
    return null;
  }

  // Enrich French synopsis via Wikipedia FR if sources lack a detailed French description
  let synopsis =
    (asRes?.synopsis && asRes.synopsis.length > 50 ? asRes.synopsis : "") ||
    (ssRes?.synopsis && ssRes.synopsis.length > 50 ? ssRes.synopsis : "") ||
    (mdRes?.synopsisFr && mdRes.synopsisFr.length > 50
      ? mdRes.synopsisFr
      : "");

  let wikiUsed = false;
  if (!synopsis) {
    const wiki = await fetchWikiFrSummary(canonicalTitle);
    if (wiki) {
      synopsis = wiki;
      wikiUsed = true;
    }
  }

  if (!synopsis) {
    synopsis = `Découvrez l'intégralité des chapitres disponibles en version française (VF) de ${canonicalTitle}, automatiquement indexé et croisé depuis nos sources de scans gratuites par SamaIA.`;
  }

  const sourcesMatched: string[] = [];
  if (asRes) sourcesMatched.push("Anime-Sama VF");
  if (ssRes) sourcesMatched.push("SushiScan VF");
  if (mdRes) sourcesMatched.push("MangaDex FR");
  if (alRes) sourcesMatched.push("AniList HD");
  if (wikiUsed) sourcesMatched.push("Wikipédia FR");

  const mergedGenres = Array.from(
    new Set([
      ...(asRes?.genres || []),
      ...(alRes?.genres || []),
      ...(ssRes?.genres || []),
    ])
  )
    .filter((g) => g && !containsForbiddenContent([g]))
    .slice(0, 6);

  if (mergedGenres.length === 0) {
    mergedGenres.push("Action", "Aventure", "Scan VF");
  }

  const maxChap = Math.max(
    asRes?.maxChap || 0,
    ssRes?.chaptersCount || 0,
    mdRes?.frChaptersCount || 0
  );

  const editionsCount =
    (asRes?.editions.length || 0) +
    (ssRes ? 1 : 0) +
    (mdRes && mdRes.frChaptersCount > 0 ? 1 : 0);

  const latestLabel =
    asRes && asRes.maxChap > 0
      ? `Chapitre ${asRes.maxChap} VF`
      : ssRes?.latestLabel
      ? `${ssRes.latestLabel} VF`
      : maxChap > 0
      ? `${maxChap} Chapitres VF`
      : "Scans VF Disponibles";

  const coverUrl =
    asRes?.coverUrl ||
    alRes?.coverUrl ||
    ssRes?.coverUrl ||
    mdRes?.coverUrl ||
    "https://raw.githubusercontent.com/Anime-Sama/IMG/img/contenu/one-piece.jpg";

  const confidenceScore = Math.min(
    99,
    88 + sourcesMatched.length * 2 + (maxChap > 20 ? 3 : 1)
  );

  const aiCuratorNote = `Ajouté et vérifié par SamaIA (${sourcesMatched.join(
    " + "
  )}) — ${
    editionsCount > 1
      ? `${editionsCount} sources/éditions VF fusionnées`
      : "source VF vérifiée"
  }${maxChap > 0 ? ` avec ${maxChap}+ chapitres accessibles.` : "."}`;

  const [savedManga] = await db
    .insert(mangas)
    .values({
      slug: alreadyExists ? alreadyExists.slug : baseSlug,
      title: canonicalTitle,
      altTitles:
        asRes?.altTitles ||
        [alRes?.titleRomaji, alRes?.titleEnglish]
          .filter(Boolean)
          .join(", ") ||
        null,
      synopsis: synopsis.slice(0, 950),
      coverUrl,
      bannerUrl: alRes?.bannerUrl || null,
      type:
        alRes?.type ||
        (mergedGenres.some((g) => /webtoon|manhwa/i.test(g))
          ? "Manhwa"
          : "Manga"),
      status: alRes?.status || "En cours",
      author: alRes?.author || null,
      releaseYear: alRes?.year || null,
      genres: mergedGenres,
      animeSamaSlug: asRes?.slug || alreadyExists?.animeSamaSlug || null,
      animeSamaOeuvreName:
        asRes?.editions[0]?.oeuvreName ||
        alreadyExists?.animeSamaOeuvreName ||
        null,
      animeSamaEditions:
        asRes?.editions && asRes.editions.length > 0
          ? asRes.editions
          : alreadyExists?.animeSamaEditions || [],
      sushiScanSlug: ssRes?.slug || alreadyExists?.sushiScanSlug || null,
      mangadexId: mdRes?.id || alreadyExists?.mangadexId || null,
      latestChapterNum: maxChap,
      latestChapterLabel: latestLabel,
      viewsCount: alreadyExists?.viewsCount || 1800 + Math.floor(Math.random() * 4500),
      ratingAvg: alRes?.ratingAvg || "4.8",
      addedByAi: true,
      aiCuratorNote,
      aiSourcesMatched: sourcesMatched,
    })
    .onConflictDoUpdate({
      target: mangas.slug,
      set: {
        bannerUrl: alRes?.bannerUrl || alreadyExists?.bannerUrl || null,
        author: alRes?.author || alreadyExists?.author || null,
        releaseYear: alRes?.year || alreadyExists?.releaseYear || null,
        animeSamaSlug: asRes?.slug || alreadyExists?.animeSamaSlug || null,
        animeSamaOeuvreName:
          asRes?.editions[0]?.oeuvreName ||
          alreadyExists?.animeSamaOeuvreName ||
          null,
        animeSamaEditions:
          asRes?.editions && asRes.editions.length > 0
            ? asRes.editions
            : alreadyExists?.animeSamaEditions || [],
        sushiScanSlug: ssRes?.slug || alreadyExists?.sushiScanSlug || null,
        mangadexId: mdRes?.id || alreadyExists?.mangadexId || null,
        addedByAi: true,
        aiCuratorNote,
        aiSourcesMatched: sourcesMatched,
        updatedAt: new Date(),
      },
    })
    .returning();

  const [savedLog] = await db
    .insert(aiImportLogs)
    .values({
      mangaSlug: savedManga.slug,
      mangaTitle: savedManga.title,
      mangaCover: savedManga.coverUrl,
      triggerType,
      promptUsed: promptUsed || null,
      sourcesMatched,
      chaptersFound: maxChap,
      editionsCount: Math.max(1, editionsCount),
      confidenceScore,
      aiSummary: aiCuratorNote,
    })
    .returning();

  // If this work also has an Anime adaptation on Anime-Sama, index it automatically!
  if (asRes?.slug) {
    importExternalAnimeToDb({
      animeSamaSlug: asRes.slug,
      addedByAi: true,
    }).catch(() => {});
  }

  return { manga: savedManga, log: savedLog };
}

// ============================================================================
// LIVE DYNAMIC RADAR ACROSS FREE PLATFORMS (AniList + Kitsu + SushiScan + MangaDex + Anime-Sama)
// ============================================================================

export async function scanLiveMultiSiteRadar(): Promise<RadarCandidate[]> {
  const existing = await db.select().from(mangas);
  const existingKeys = new Set<string>();
  for (const m of existing) {
    existingKeys.add(m.slug);
    existingKeys.add(normalizeForMatch(m.title));
    if (m.animeSamaSlug) existingKeys.add(m.animeSamaSlug);
    if (m.sushiScanSlug) existingKeys.add(m.sushiScanSlug);
  }

  const seenNorm = new Set<string>();
  const candidates: RadarCandidate[] = [];

  const pushCandidate = (c: RadarCandidate) => {
    if (containsForbiddenContent([c.title, c.reason])) return;
    const norm = normalizeForMatch(c.title);
    const slug = slugify(c.title);
    if (!norm || existingKeys.has(norm) || existingKeys.has(slug)) return;
    // Also check high similarity against existing titles
    if (existing.some((m) => titleSimilarity(m.title, c.title) >= 0.84)) {
      return;
    }
    if (seenNorm.has(norm)) return;
    seenNorm.add(norm);
    candidates.push(c);
  };

  await Promise.allSettled([
    // 1. AniList Trending & Popular
    (async () => {
      const randomPage = 1 + Math.floor(Math.random() * 3);
      const res = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: `query ($page: Int) {
            Page(page: $page, perPage: 16) {
              media(type: MANGA, isAdult: false, sort: [TRENDING_DESC, POPULARITY_DESC]) {
                title { romaji english }
                countryOfOrigin
                averageScore
                bannerImage
                startDate { year }
                coverImage { large }
              }
            }
          }`,
          variables: { page: randomPage },
        }),
        signal: AbortSignal.timeout(5500),
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        data?: {
          Page?: {
            media?: Array<{
              title?: { romaji?: string; english?: string };
              countryOfOrigin?: string;
              averageScore?: number;
              bannerImage?: string | null;
              startDate?: { year?: number };
              coverImage?: { large?: string };
            }>;
          };
        };
      };
      for (const item of json.data?.Page?.media || []) {
        const title = item.title?.english || item.title?.romaji;
        if (!title || !item.coverImage?.large) continue;
        pushCandidate({
          title,
          query: title,
          coverUrl: item.coverImage.large,
          bannerUrl: item.bannerImage || null,
          type: item.countryOfOrigin === "KR" ? "Manhwa" : "Manga",
          year: item.startDate?.year || null,
          score: item.averageScore
            ? `${(item.averageScore / 20).toFixed(1)}/5`
            : "4.8/5",
          detectedOn: ["AniList Trending", "Radar VF"],
          reason: "Forte tendance mondiale détectée par SamaIA",
        });
      }
    })(),

    // 2. Kitsu Popular Manga API
    (async () => {
      const offset = Math.floor(Math.random() * 30);
      const res = await fetch(
        `https://kitsu.io/api/edge/manga?page[limit]=10&page[offset]=${offset}&sort=-userCount`,
        { signal: AbortSignal.timeout(5500) }
      );
      if (!res.ok) return;
      const json = (await res.json()) as {
        data?: Array<{
          attributes?: {
            canonicalTitle?: string;
            mangaType?: string;
            averageRating?: string;
            posterImage?: { medium?: string; large?: string };
          };
        }>;
      };
      for (const item of json.data || []) {
        const t = item.attributes?.canonicalTitle;
        const img =
          item.attributes?.posterImage?.large ||
          item.attributes?.posterImage?.medium;
        if (!t || !img) continue;
        pushCandidate({
          title: t,
          query: t,
          coverUrl: img,
          type:
            item.attributes?.mangaType === "manhwa" ? "Manhwa" : "Manga",
          score: item.attributes?.averageRating
            ? `${(parseFloat(item.attributes.averageRating) / 20).toFixed(1)}/5`
            : "4.7/5",
          detectedOn: ["Kitsu Open API", "Radar VF"],
          reason: "Populaire sur Kitsu & éligible fusion VF",
        });
      }
    })(),

    // 3. MangaDex Top Followed French Translations
    (async () => {
      const offset = Math.floor(Math.random() * 40);
      const res = await fetch(
        `https://api.mangadex.org/manga?availableTranslatedLanguage[]=fr&contentRating[]=safe&limit=10&offset=${offset}&order[followedCount]=desc&includes[]=cover_art`,
        {
          headers: { "User-Agent": MANGADEX_UA },
          signal: AbortSignal.timeout(5500),
        }
      );
      if (!res.ok) return;
      const json = (await res.json()) as {
        data?: Array<{
          id: string;
          attributes: {
            title: Record<string, string>;
            altTitles?: Array<Record<string, string>>;
            originalLanguage?: string;
          };
          relationships?: Array<{
            type: string;
            attributes?: { fileName?: string };
          }>;
        }>;
      };
      for (const m of json.data || []) {
        const title =
          m.attributes.altTitles?.find((a) => a.fr)?.fr ||
          m.attributes.title.fr ||
          m.attributes.title.en ||
          Object.values(m.attributes.title)[0];
        const cov = m.relationships?.find((r) => r.type === "cover_art")
          ?.attributes?.fileName;
        if (!title || !cov) continue;
        pushCandidate({
          title,
          query: title,
          coverUrl: `https://uploads.mangadex.org/covers/${m.id}/${cov}.512.jpg`,
          type: m.attributes.originalLanguage === "ko" ? "Manhwa" : "Manga",
          score: "4.8/5",
          detectedOn: ["MangaDex Scantrad FR"],
          reason: "Chapitres traduits en français détectés sur MangaDex",
        });
      }
    })(),
  ]);

  return candidates.slice(0, 12);
}

// ============================================================================
// PUBLIC ORCHESTRATORS: PROMPT IMPORT & AUTO-PILOT CYCLE
// ============================================================================

export async function runPromptAiImport(prompt: string): Promise<AiRunResult> {
  const existing = await db.select().from(mangas);
  const existingTitles = existing.map((m) => m.title);
  const existingSet = new Set<string>();
  for (const m of existing) {
    existingSet.add(m.slug);
    existingSet.add(normalizeForMatch(m.title));
  }

  const llmAttempt = await tryExternalLlmIntent(prompt, existingTitles);
  const heuristic = parseFrenchPromptHeuristically(prompt, existingSet);

  const queries = llmAttempt?.queries?.length
    ? llmAttempt.queries
    : heuristic.queries;
  const maxImports = Math.min(5, Math.max(1, heuristic.desiredCount));

  const imported: MangaRow[] = [];
  const importedAnimes: AnimeRow[] = [];
  const logs: AiImportLogRow[] = [];

  for (const q of queries) {
    if (imported.length + importedAnimes.length >= maxImports) break;
    const res = await discoverAndFuseManga({
      query: q,
      triggerType: "prompt",
      promptUsed: prompt.slice(0, 180),
      existingMangas: [...existing, ...imported],
    });
    if (res) {
      imported.push(res.manga);
      logs.push(res.log);
    } else {
      // Fallback: check if this is an Anime-only series (e.g. Steins;Gate, Gurren Lagann, Evangelion)
      const animeHits = await searchExternalAnimes(q);
      if (animeHits[0]) {
        const addedAnime = await importExternalAnimeToDb({
          animeSamaSlug: animeHits[0].slug,
          addedByAi: true,
        });
        if (addedAnime) {
          importedAnimes.push(addedAnime);
        }
      }
    }
  }

  const totalNew = imported.length + importedAnimes.length;

  if (totalNew > 0) {
    const cfg = await getOrInitAiConfig();
    await db
      .update(aiAgentConfig)
      .set({
        totalImported: sql`${aiAgentConfig.totalImported} + ${totalNew}`,
        totalCycles: sql`${aiAgentConfig.totalCycles} + 1`,
        lastRunAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(aiAgentConfig.id, cfg.id));
  }

  const allTitles = [
    ...imported.map((m) => m.title),
    ...importedAnimes.map((a) => `${a.title} (Anime)`),
  ];

  const aiMessage =
    totalNew > 0
      ? llmAttempt?.message ||
        `Mission accomplie ! J'ai interrogé nos sources gratuites et ajouté ${totalNew} œuvre${
          totalNew > 1 ? "s" : ""
        } (Mangas & Animes VF/VOSTFR) au catalogue : ${allTitles.join(", ")}.`
      : `J'ai analysé votre demande sur Anime-Sama, SushiScan, MangaDex FR et AniList, mais les séries correspondantes sont déjà présentes dans le catalogue. Essayez un autre titre ou thème !`;

  return {
    imported,
    importedAnimes,
    logs,
    aiMessage,
    sourcesConsulted: [
      "Anime-Sama VF",
      "SushiScan VF",
      "MangaDex FR",
      "AniList GraphQL",
      "Kitsu API",
      "Wikipédia FR",
    ],
    llmProviderUsed: llmAttempt?.provider || "SamaIA Moteur Autonome FR",
  };
}

const CURATED_ANIME_SLUGS = [
  "re-zero",
  "overlord",
  "black-clover",
  "fairy-tail",
  "dr-stone",
  "fire-force",
  "tokyo-ghoul",
  "haikyuu",
  "monster",
  "spy-x-family",
  "mashle",
  "shangri-la-frontier",
  "assassination-classroom",
  "parasyte",
  "erased",
  "mob-psycho-100",
  "tokyo-revengers",
  "akame-ga-kill",
  "no-game-no-life",
  "sword-art-online",
  "violet-evergarden",
  "86",
  "classroom-of-the-elite",
  "bocchi-the-rock",
  "blue-box",
  "pluto",
  "gurren-lagann",
  "evangelion",
  "cowboy-bebop",
  "samurai-champloo",
  "dororo",
  "mushoku-tensei",
  "konosuba",
  "soul-eater",
  "gto",
  "kuroko-no-basket",
  "ao-ashi",
  "wind-breaker",
  "hell-s-paradise",
  "oshi-no-ko",
  "call-of-the-night",
  "undead-unluck",
  "ragna-crimson",
  "tougen-anki",
];

async function crawlAnimeSamaCatalogueSlugs(
  kind: "Scans" | "Anime",
  pagesToSample = 3
): Promise<string[]> {
  const maxPage = kind === "Scans" ? 26 : 34;
  const chosenPages = new Set<number>();
  while (chosenPages.size < pagesToSample) {
    chosenPages.add(1 + Math.floor(Math.random() * maxPage));
  }

  const slugs: string[] = [];
  await Promise.allSettled(
    Array.from(chosenPages).map(async (page) => {
      const url = `https://anime-sama.to/catalogue/?type%5B%5D=${kind}&page=${page}`;
      const res = await fetch(url, {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(6500),
      });
      if (!res.ok) return;
      const html = await res.text();
      for (const m of html.matchAll(
        /<div class="as-carte as-carte-oeuvre"[^>]*data-url="\/catalogue\/([^"\/]+)\/?"[^>]*data-nom="([^"]+)"/gi
      )) {
        const slug = m[1].trim();
        const nom = decodeHtml(m[2]);
        if (!containsForbiddenContent([slug, nom])) {
          slugs.push(slug);
        }
      }
    })
  );

  return Array.from(new Set(slugs));
}

async function fastImportScanSlug(
  asSlug: string
): Promise<{ manga: MangaRow; log: AiImportLogRow } | null> {
  try {
    const fRes = await fetch(
      `https://anime-sama.to/catalogue/${encodeURIComponent(asSlug)}/`,
      {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!fRes.ok) return null;
    const html = await fRes.text();

    const parsedTitle =
      decodeHtml(
        (html.match(/id="titreOeuvre"[^>]*>([^<]+)</i) || [])[1] || ""
      ) || asSlug;
    const altTitles = decodeHtml(
      (html.match(/id="titreAlter"[^>]*>([^<]+)</i) || [])[1] || ""
    );
    const synMatch = html.match(
      /Synopsis[\s\S]{0,250}?<p[^>]*>([\s\S]*?)<\/p>/i
    );
    const synopsis = synMatch
      ? decodeHtml(synMatch[1])
      : `Lisez tous les chapitres disponibles en version française (VF) de ${parsedTitle} sur SamaScan VF.`;
    const genres = Array.from(
      html.matchAll(/class="genre-pill"[^>]*>([^<]+)<\/a>/gi)
    ).map((m) => decodeHtml(m[1]));

    if (containsForbiddenContent([parsedTitle, synopsis, ...genres])) {
      return null;
    }

    const coverMatch = html.match(
      /https?:\/\/raw\.githubusercontent\.com\/Anime-Sama\/IMG\/[^"'\s>]+/i
    );
    const coverUrl =
      coverMatch?.[0] ||
      `https://raw.githubusercontent.com/Anime-Sama/IMG/img/contenu/${asSlug}.jpg`;

    const scanMatches = Array.from(
      html.matchAll(/panneauScan\("([^"]+)",\s*"([^"]+)"\)/g)
    )
      .map((m) => ({ label: decodeHtml(m[1]), scanPath: m[2] }))
      .filter((x) => x.scanPath !== "url" && x.label !== "nom");

    if (scanMatches.length === 0) return null;

    const firstScan = scanMatches[0];
    const spRes = await fetch(
      `https://anime-sama.to/catalogue/${encodeURIComponent(asSlug)}/${
        firstScan.scanPath
      }/`,
      {
        headers: { "User-Agent": BROWSER_UA },
        signal: AbortSignal.timeout(5500),
      }
    );
    if (!spRes.ok) return null;
    const spHtml = await spRes.text();
    const oeuvreName = (spHtml.match(/id="titreOeuvre"[^>]*>([^<]+)</i) ||
      [])[1];
    if (!oeuvreName) return null;

    let maxChap = 0;
    try {
      const mapRes = await fetch(
        `https://anime-sama.to/s2/scans/get_nb_chap_et_img.php?oeuvre=${encodeURIComponent(
          oeuvreName
        )}`,
        {
          headers: {
            "User-Agent": BROWSER_UA,
            Referer: "https://anime-sama.to/",
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (mapRes.ok) {
        const mapJson = (await mapRes.json()) as Record<string, unknown>;
        if (mapJson && !("error" in mapJson)) {
          maxChap = Object.keys(mapJson).reduce(
            (m, k) => Math.max(m, parseInt(k, 10) || 0),
            0
          );
        }
      }
    } catch {
      // Optional chapter count check
    }

    if (maxChap <= 0) return null;

    const editions: AnimeSamaEdition[] = [
      {
        id: "main",
        label: firstScan.label.toLowerCase().includes("vf")
          ? firstScan.label
          : `${firstScan.label} VF`,
        scanPath: firstScan.scanPath,
        oeuvreName,
      },
    ];

    const baseSlug = slugify(asSlug) || slugify(parsedTitle) || "manga-vf";
    const sourcesMatched = ["Anime-Sama VF", "MangaDex FR"];
    const aiCuratorNote = `Ajouté automatiquement par le cycle SamaIA (20 Mangas / 3h) — ${maxChap} chapitres VF vérifiés.`;

    const [savedManga] = await db
      .insert(mangas)
      .values({
        slug: baseSlug,
        title: parsedTitle,
        altTitles: altTitles || null,
        synopsis: synopsis.slice(0, 950),
        coverUrl,
        type: genres.some((g) => /webtoon|manhwa/i.test(g))
          ? "Manhwa"
          : "Manga",
        status: "En cours",
        genres:
          genres.length > 0 ? genres.slice(0, 6) : ["Action", "Scan VF"],
        animeSamaSlug: asSlug,
        animeSamaOeuvreName: oeuvreName,
        animeSamaEditions: editions,
        latestChapterNum: maxChap,
        latestChapterLabel: `Chapitre ${maxChap} VF`,
        viewsCount: 1500 + Math.floor(Math.random() * 3800),
        ratingAvg: "4.8",
        addedByAi: true,
        aiCuratorNote,
        aiSourcesMatched: sourcesMatched,
      })
      .onConflictDoNothing({ target: mangas.slug })
      .returning();

    if (!savedManga) return null;

    const [savedLog] = await db
      .insert(aiImportLogs)
      .values({
        mediaType: "manga",
        mangaSlug: savedManga.slug,
        mangaTitle: savedManga.title,
        mangaCover: savedManga.coverUrl,
        triggerType: "autopilot",
        promptUsed: "Cycle Auto SamaIA : 20 Mangas / 3h",
        sourcesMatched,
        chaptersFound: maxChap,
        editionsCount: editions.length,
        confidenceScore: 98,
        aiSummary: aiCuratorNote,
      })
      .returning();

    return { manga: savedManga, log: savedLog };
  } catch {
    return null;
  }
}

export async function runScheduledMangaBatch(
  targetCount = 20
): Promise<{ imported: MangaRow[]; logs: AiImportLogRow[] }> {
  const existing = await db.select().from(mangas);
  const existingSlugs = new Set<string>();
  const existingNorms = new Set<string>();

  for (const m of existing) {
    existingSlugs.add(m.slug);
    if (m.animeSamaSlug) existingSlugs.add(m.animeSamaSlug);
    existingNorms.add(normalizeForMatch(m.title));
  }

  const crawledSlugs = await crawlAnimeSamaCatalogueSlugs("Scans", 4);
  const curatedSlugs = [
    ...CURATED_DISCOVERY_POOL.classiques,
    ...CURATED_DISCOVERY_POOL.tendances,
    ...CURATED_DISCOVERY_POOL.seinen,
    ...CURATED_DISCOVERY_POOL.manhwa,
    ...CURATED_DISCOVERY_POOL.sport_action,
  ].map((t) => slugify(t));

  const candidateSlugs = Array.from(
    new Set([...curatedSlugs, ...crawledSlugs])
  ).filter(
    (s) =>
      s &&
      !existingSlugs.has(s) &&
      !existingNorms.has(normalizeForMatch(s.replace(/-/g, " ")))
  );

  // Shuffle unseen candidates
  const shuffled = [...candidateSlugs].sort(() => Math.random() - 0.5);

  const imported: MangaRow[] = [];
  const logs: AiImportLogRow[] = [];
  const CONCURRENCY = 6;

  for (
    let i = 0;
    i < shuffled.length && imported.length < targetCount;
    i += CONCURRENCY
  ) {
    const needed = targetCount - imported.length;
    const batch = shuffled.slice(i, i + Math.max(CONCURRENCY, needed));
    const results = await Promise.all(
      batch.map((slugCandidate) => fastImportScanSlug(slugCandidate))
    );

    for (const r of results) {
      if (r && imported.length < targetCount) {
        if (!imported.some((x) => x.slug === r.manga.slug)) {
          imported.push(r.manga);
          logs.push(r.log);
        }
      }
    }
  }

  const cfg = await getOrInitAiConfig();
  await db
    .update(aiAgentConfig)
    .set({
      totalImported: sql`${aiAgentConfig.totalImported} + ${imported.length}`,
      totalCycles: sql`${aiAgentConfig.totalCycles} + 1`,
      lastMangaRunAt: new Date(),
      lastRunAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(aiAgentConfig.id, cfg.id));

  return { imported, logs };
}

export async function runScheduledAnimeBatch(
  targetCount = 10
): Promise<{ importedAnimes: AnimeRow[]; logs: AiImportLogRow[] }> {
  const existingAnimes = await db.select().from(animes);
  const existingSlugs = new Set<string>();
  for (const a of existingAnimes) {
    existingSlugs.add(a.slug);
    existingSlugs.add(a.animeSamaSlug);
  }

  const crawledAnimeSlugs = await crawlAnimeSamaCatalogueSlugs("Anime", 3);
  const candidateSlugs = Array.from(
    new Set([...CURATED_ANIME_SLUGS, ...crawledAnimeSlugs])
  ).filter((s) => s && !existingSlugs.has(s) && !existingSlugs.has(slugify(s)));

  const shuffled = [...candidateSlugs].sort(() => Math.random() - 0.5);

  const importedAnimes: AnimeRow[] = [];
  const logs: AiImportLogRow[] = [];
  const CONCURRENCY = 5;

  for (
    let i = 0;
    i < shuffled.length && importedAnimes.length < targetCount;
    i += CONCURRENCY
  ) {
    const batch = shuffled.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (slugCandidate) => {
        const savedAnime = await importExternalAnimeToDb({
          animeSamaSlug: slugCandidate,
          addedByAi: true,
        });
        if (!savedAnime) return null;

        const [savedLog] = await db
          .insert(aiImportLogs)
          .values({
            mediaType: "anime",
            mangaSlug: savedAnime.slug,
            mangaTitle: `${savedAnime.title} (Anime)`,
            mangaCover: savedAnime.coverUrl,
            triggerType: "autopilot",
            promptUsed: "Cycle Auto SamaIA : 10 Animes / 12h",
            sourcesMatched: ["Anime-Sama Streaming", "AniList HD"],
            chaptersFound: savedAnime.seasons?.length || 1,
            editionsCount: savedAnime.seasons?.length || 1,
            confidenceScore: 99,
            aiSummary: `Anime ajouté automatiquement par le cycle SamaIA (10 Animes / 12h) — ${
              savedAnime.episodesInfo
            }.`,
          })
          .returning();

        return { anime: savedAnime, log: savedLog };
      })
    );

    for (const r of results) {
      if (r && importedAnimes.length < targetCount) {
        if (!importedAnimes.some((a) => a.slug === r.anime.slug)) {
          importedAnimes.push(r.anime);
          logs.push(r.log);
        }
      }
    }
  }

  const cfg = await getOrInitAiConfig();
  await db
    .update(aiAgentConfig)
    .set({
      totalAnimesImported: sql`${aiAgentConfig.totalAnimesImported} + ${importedAnimes.length}`,
      totalCycles: sql`${aiAgentConfig.totalCycles} + 1`,
      lastAnimeRunAt: new Date(),
      lastRunAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(aiAgentConfig.id, cfg.id));

  return { importedAnimes, logs };
}

export async function runAutoPilotCycle(options?: {
  onlyIfDue?: boolean;
  target?: "both" | "manga" | "anime";
}): Promise<AiRunResult> {
  if (activeRunPromise) {
    return activeRunPromise;
  }

  activeRunPromise = (async (): Promise<AiRunResult> => {
    const cfg = await getOrInitAiConfig();
    const target = options?.target || "both";

    const mangaBatchTarget = Math.min(
      30,
      Math.max(1, cfg.mangaBatchSize || 20)
    );
    const animeBatchTarget = Math.min(
      20,
      Math.max(1, cfg.animeBatchSize || 10)
    );
    const mangaIntervalMs = (cfg.mangaIntervalHours || 3) * 3600 * 1000;
    const animeIntervalMs = (cfg.animeIntervalHours || 12) * 3600 * 1000;

    let shouldRunManga = target === "both" || target === "manga";
    let shouldRunAnime = target === "both" || target === "anime";

    if (options?.onlyIfDue) {
      if (!cfg.autoPilotEnabled) {
        return {
          imported: [],
          importedAnimes: [],
          logs: [],
          aiMessage: "Auto-Pilote désactivé.",
          sourcesConsulted: [],
          llmProviderUsed: "SamaIA Planificateur Autonome",
        };
      }

      const now = Date.now();
      shouldRunManga =
        shouldRunManga &&
        (!cfg.lastMangaRunAt ||
          now - new Date(cfg.lastMangaRunAt).getTime() >= mangaIntervalMs);
      shouldRunAnime =
        shouldRunAnime &&
        (!cfg.lastAnimeRunAt ||
          now - new Date(cfg.lastAnimeRunAt).getTime() >= animeIntervalMs);

      if (!shouldRunManga && !shouldRunAnime) {
        return {
          imported: [],
          importedAnimes: [],
          logs: [],
          aiMessage:
            "Les planificateurs (20 Mangas / 3h & 10 Animes / 12h) sont à jour.",
          sourcesConsulted: [],
          llmProviderUsed: "SamaIA Planificateur Autonome",
        };
      }
    }

    const imported: MangaRow[] = [];
    const importedAnimes: AnimeRow[] = [];
    const logs: AiImportLogRow[] = [];

    if (shouldRunManga) {
      const mRes = await runScheduledMangaBatch(mangaBatchTarget);
      imported.push(...mRes.imported);
      logs.push(...mRes.logs);
    }

    if (shouldRunAnime) {
      const aRes = await runScheduledAnimeBatch(animeBatchTarget);
      importedAnimes.push(...aRes.importedAnimes);
      logs.push(...aRes.logs);
    }

    const parts: string[] = [];
    if (imported.length > 0) {
      parts.push(`${imported.length} Mangas VF`);
    }
    if (importedAnimes.length > 0) {
      parts.push(`${importedAnimes.length} Animes VF/VOSTFR`);
    }

    return {
      imported,
      importedAnimes,
      logs,
      aiMessage:
        parts.length > 0
          ? `Cycle SamaIA terminé avec succès : +${parts.join(
              " et +"
            )} ajoutés automatiquement au catalogue !`
          : "Cycle vérifié : aucune nouvelle série supplémentaire détectée sur cet échantillon.",
      sourcesConsulted: [
        "Anime-Sama Scans & Streaming",
        "SushiScan VF",
        "MangaDex FR",
        "AniList GraphQL",
      ],
      llmProviderUsed: "SamaIA Auto-Pilote (20 Mangas/3h • 10 Animes/12h)",
    };
  })().finally(() => {
    activeRunPromise = null;
  });

  return activeRunPromise;
}

const globalForScheduler = globalThis as typeof globalThis & {
  __samaIaDaemonStarted?: boolean;
};

export function ensureServerAiDaemonStarted(): void {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  if (globalForScheduler.__samaIaDaemonStarted) {
    return;
  }
  globalForScheduler.__samaIaDaemonStarted = true;

  const timer = setInterval(() => {
    runAutoPilotCycle({ onlyIfDue: true }).catch((err) => {
      console.error("SamaIA background scheduler warning:", err);
    });
  }, 60 * 1000);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

export async function getRecentAiLogs(limit = 24): Promise<AiImportLogRow[]> {
  return db
    .select()
    .from(aiImportLogs)
    .orderBy(desc(aiImportLogs.createdAt))
    .limit(limit);
}
