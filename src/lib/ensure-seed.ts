import { db } from "@/db";
import {
  animes,
  mangas,
  comments,
  aiAgentConfig,
  aiImportLogs,
  type NewAnimeRow,
} from "@/db/schema";
import {
  INITIAL_MANGAS,
  INITIAL_COMMENTS,
  INITIAL_AI_LOGS,
} from "./seed-data";
import { INITIAL_ANIMES } from "./anime-seed-data";
import extraAnimesSeed from "./extra-animes-seed.json";
import { sql, count } from "drizzle-orm";

let seedDone = false;
let seedPromise: Promise<void> | null = null;

async function runEnsureSeed(): Promise<void> {
  // Fast path for warm PostgreSQL databases (e.g. Netlify Serverless cold starts):
  // if core tables already have data, skip heavy DDL & bulk seed checks (<5ms!)
  try {
    const quickCheck = await db.execute(
      sql`SELECT
        (SELECT COUNT(*) FROM mangas) AS mc,
        (SELECT COUNT(*) FROM animes) AS ac,
        (SELECT COUNT(*) FROM latest_episode_releases) AS lc,
        (SELECT COUNT(latest_episode_label) FROM animes) AS lcol`
    );
    const row = quickCheck.rows?.[0] as
      | { mc?: string | number; ac?: string | number }
      | undefined;
    if (row && Number(row.mc) >= 28 && Number(row.ac) >= 260) {
      seedDone = true;
      return;
    }
  } catch {
    // Tables or new columns do not exist yet — proceed with full idempotent bootstrap
  }

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      avatar_url TEXT,
      avatar_color TEXT NOT NULL DEFAULT '#e11d48',
      bio TEXT NOT NULL DEFAULT '',
      favorite_genres JSONB NOT NULL DEFAULT '[]'::jsonb,
      reader_prefs JSONB NOT NULL DEFAULT '{"defaultMode":"scroll","defaultWidth":"confort","seamlessGap":true}'::jsonb,
      role TEXT NOT NULL DEFAULT 'member',
      xp_points INTEGER NOT NULL DEFAULT 50,
      chapters_read_count INTEGER NOT NULL DEFAULT 0,
      episodes_watched_count INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    ALTER TABLE users
      ADD COLUMN IF NOT EXISTS episodes_watched_count INTEGER NOT NULL DEFAULT 0;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id SERIAL PRIMARY KEY,
      session_token TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_agent TEXT,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS mangas (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      alt_titles TEXT,
      synopsis TEXT NOT NULL,
      cover_url TEXT NOT NULL,
      banner_url TEXT,
      type TEXT NOT NULL DEFAULT 'Manga',
      status TEXT NOT NULL DEFAULT 'En cours',
      author TEXT,
      release_year INTEGER,
      genres JSONB NOT NULL DEFAULT '[]'::jsonb,
      anime_sama_slug TEXT,
      anime_sama_oeuvre_name TEXT,
      anime_sama_editions JSONB NOT NULL DEFAULT '[]'::jsonb,
      sushi_scan_slug TEXT,
      mangadex_id TEXT,
      latest_chapter_num INTEGER NOT NULL DEFAULT 0,
      latest_chapter_label TEXT,
      views_count INTEGER NOT NULL DEFAULT 0,
      rating_avg TEXT NOT NULL DEFAULT '4.8',
      is_featured BOOLEAN NOT NULL DEFAULT false,
      added_by_ai BOOLEAN NOT NULL DEFAULT false,
      ai_curator_note TEXT,
      ai_sources_matched JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  // Safe schema evolution for existing PostgreSQL instances
  await db.execute(sql`
    ALTER TABLE mangas
      ADD COLUMN IF NOT EXISTS added_by_ai BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS ai_curator_note TEXT,
      ADD COLUMN IF NOT EXISTS ai_sources_matched JSONB NOT NULL DEFAULT '[]'::jsonb;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS animes (
      id SERIAL PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      alt_titles TEXT,
      synopsis TEXT NOT NULL,
      cover_url TEXT NOT NULL,
      banner_url TEXT,
      studio TEXT,
      status TEXT NOT NULL DEFAULT 'En cours',
      release_year INTEGER,
      genres JSONB NOT NULL DEFAULT '[]'::jsonb,
      anime_sama_slug TEXT NOT NULL,
      seasons JSONB NOT NULL DEFAULT '[]'::jsonb,
      has_vf BOOLEAN NOT NULL DEFAULT true,
      has_vostfr BOOLEAN NOT NULL DEFAULT true,
      episodes_info TEXT NOT NULL DEFAULT 'VF & VO',
      latest_episode_label TEXT,
      last_episode_sync_at TIMESTAMP,
      manga_slug TEXT,
      views_count INTEGER NOT NULL DEFAULT 0,
      rating_avg TEXT NOT NULL DEFAULT '4.9',
      is_featured BOOLEAN NOT NULL DEFAULT false,
      added_by_ai BOOLEAN NOT NULL DEFAULT false,
      ai_curator_note TEXT,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    ALTER TABLE animes
      ADD COLUMN IF NOT EXISTS latest_episode_label TEXT,
      ADD COLUMN IF NOT EXISTS last_episode_sync_at TIMESTAMP;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS latest_episode_releases (
      id SERIAL PRIMARY KEY,
      anime_slug TEXT NOT NULL,
      anime_title TEXT NOT NULL,
      anime_cover TEXT NOT NULL,
      season_folder TEXT NOT NULL,
      season_label TEXT NOT NULL,
      lang TEXT NOT NULL,
      episode_number INTEGER NOT NULL DEFAULT 1,
      episode_label TEXT NOT NULL,
      released_label TEXT NOT NULL DEFAULT 'Aujourd''hui',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS latest_ep_releases_unique_idx
    ON latest_episode_releases (anime_slug, season_folder, lang, episode_number);
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS anime_bookmarks (
      id SERIAL PRIMARY KEY,
      reader_token TEXT NOT NULL,
      anime_slug TEXT NOT NULL,
      list_status TEXT NOT NULL DEFAULT 'favori',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS anime_bookmarks_reader_slug_idx
    ON anime_bookmarks (reader_token, anime_slug);
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS anime_progress (
      id SERIAL PRIMARY KEY,
      reader_token TEXT NOT NULL,
      anime_slug TEXT NOT NULL,
      anime_title TEXT NOT NULL,
      anime_cover TEXT NOT NULL,
      season_folder TEXT NOT NULL,
      season_label TEXT NOT NULL,
      lang TEXT NOT NULL DEFAULT 'vf',
      episode_number INTEGER NOT NULL DEFAULT 1,
      episode_label TEXT NOT NULL,
      total_episodes INTEGER NOT NULL DEFAULT 12,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS anime_progress_reader_slug_idx
    ON anime_progress (reader_token, anime_slug);
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ai_agent_config (
      id SERIAL PRIMARY KEY,
      auto_pilot_enabled BOOLEAN NOT NULL DEFAULT true,
      interval_minutes INTEGER NOT NULL DEFAULT 180,
      batch_size INTEGER NOT NULL DEFAULT 20,
      manga_batch_size INTEGER NOT NULL DEFAULT 20,
      manga_interval_hours INTEGER NOT NULL DEFAULT 3,
      last_manga_run_at TIMESTAMP,
      anime_batch_size INTEGER NOT NULL DEFAULT 10,
      anime_interval_hours INTEGER NOT NULL DEFAULT 12,
      last_anime_run_at TIMESTAMP,
      focus_mode TEXT NOT NULL DEFAULT 'all',
      total_imported INTEGER NOT NULL DEFAULT 0,
      total_animes_imported INTEGER NOT NULL DEFAULT 0,
      total_cycles INTEGER NOT NULL DEFAULT 0,
      last_run_at TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    ALTER TABLE ai_agent_config
      ADD COLUMN IF NOT EXISTS manga_batch_size INTEGER NOT NULL DEFAULT 20,
      ADD COLUMN IF NOT EXISTS manga_interval_hours INTEGER NOT NULL DEFAULT 3,
      ADD COLUMN IF NOT EXISTS last_manga_run_at TIMESTAMP,
      ADD COLUMN IF NOT EXISTS anime_batch_size INTEGER NOT NULL DEFAULT 10,
      ADD COLUMN IF NOT EXISTS anime_interval_hours INTEGER NOT NULL DEFAULT 12,
      ADD COLUMN IF NOT EXISTS last_anime_run_at TIMESTAMP,
      ADD COLUMN IF NOT EXISTS total_animes_imported INTEGER NOT NULL DEFAULT 0;
  `);

  await db.execute(sql`
    UPDATE ai_agent_config
    SET
      manga_batch_size = 20,
      manga_interval_hours = 3,
      anime_batch_size = 10,
      anime_interval_hours = 12,
      last_manga_run_at = COALESCE(last_manga_run_at, NOW()),
      last_anime_run_at = COALESCE(last_anime_run_at, NOW())
    WHERE last_manga_run_at IS NULL OR last_anime_run_at IS NULL;
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS ai_import_logs (
      id SERIAL PRIMARY KEY,
      media_type TEXT NOT NULL DEFAULT 'manga',
      manga_slug TEXT NOT NULL,
      manga_title TEXT NOT NULL,
      manga_cover TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'autopilot',
      prompt_used TEXT,
      sources_matched JSONB NOT NULL DEFAULT '[]'::jsonb,
      chapters_found INTEGER NOT NULL DEFAULT 0,
      editions_count INTEGER NOT NULL DEFAULT 1,
      confidence_score INTEGER NOT NULL DEFAULT 97,
      ai_summary TEXT NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    ALTER TABLE ai_import_logs
      ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT 'manga';
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS chapter_cache (
      id SERIAL PRIMARY KEY,
      cache_key TEXT NOT NULL UNIQUE,
      payload JSONB NOT NULL,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS bookmarks (
      id SERIAL PRIMARY KEY,
      reader_token TEXT NOT NULL,
      manga_slug TEXT NOT NULL,
      list_status TEXT NOT NULL DEFAULT 'favori',
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS bookmarks_reader_manga_idx
    ON bookmarks (reader_token, manga_slug);
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS reading_progress (
      id SERIAL PRIMARY KEY,
      reader_token TEXT NOT NULL,
      manga_slug TEXT NOT NULL,
      manga_title TEXT NOT NULL,
      manga_cover TEXT NOT NULL,
      source TEXT NOT NULL,
      edition_id TEXT NOT NULL DEFAULT 'default',
      chapter_id TEXT NOT NULL,
      chapter_label TEXT NOT NULL,
      chapter_number TEXT NOT NULL,
      page_index INTEGER NOT NULL DEFAULT 1,
      total_pages INTEGER NOT NULL DEFAULT 1,
      updated_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS progress_reader_manga_idx
    ON reading_progress (reader_token, manga_slug);
  `);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS comments (
      id SERIAL PRIMARY KEY,
      manga_slug TEXT NOT NULL,
      chapter_label TEXT,
      user_id INTEGER,
      user_avatar_url TEXT,
      user_badge TEXT,
      author_name TEXT NOT NULL,
      avatar_color TEXT NOT NULL DEFAULT '#e11d48',
      content TEXT NOT NULL,
      is_spoiler BOOLEAN NOT NULL DEFAULT false,
      likes INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  await db.execute(sql`
    ALTER TABLE comments
      ADD COLUMN IF NOT EXISTS user_id INTEGER,
      ADD COLUMN IF NOT EXISTS user_avatar_url TEXT,
      ADD COLUMN IF NOT EXISTS user_badge TEXT;
  `);

  // Always ensure all core & newly added flagship mangas & animes exist
  await db
    .insert(mangas)
    .values(INITIAL_MANGAS)
    .onConflictDoNothing({ target: mangas.slug });

  await db
    .insert(animes)
    .values(INITIAL_ANIMES)
    .onConflictDoNothing({ target: animes.slug });

  const extraAnimes = extraAnimesSeed as NewAnimeRow[];
  const CHUNK_SIZE = 80;
  for (let i = 0; i < extraAnimes.length; i += CHUNK_SIZE) {
    const batch = extraAnimes.slice(i, i + CHUNK_SIZE);
    if (batch.length > 0) {
      await db
        .insert(animes)
        .values(batch)
        .onConflictDoNothing({ target: animes.slug });
    }
  }

  const [{ value: commentCount }] = await db
    .select({ value: count() })
    .from(comments);
  if (commentCount === 0) {
    await db.insert(comments).values(INITIAL_COMMENTS);
  }

  const [{ value: configCount }] = await db
    .select({ value: count() })
    .from(aiAgentConfig);
  if (configCount === 0) {
    await db.insert(aiAgentConfig).values({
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
      totalImported: 11,
      totalAnimesImported: 7,
      totalCycles: 4,
      lastRunAt: new Date(),
    });
  }

  const [{ value: logCount }] = await db
    .select({ value: count() })
    .from(aiImportLogs);
  if (logCount === 0) {
    await db.insert(aiImportLogs).values(INITIAL_AI_LOGS);
  }

  seedDone = true;
}

export async function ensureSeed(): Promise<void> {
  if (seedDone) return;
  if (!seedPromise) {
    seedPromise = runEnsureSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}
