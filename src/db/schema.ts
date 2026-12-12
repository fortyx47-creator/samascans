import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export interface AnimeSamaEdition {
  id: string;
  label: string;
  scanPath: string;
  oeuvreName: string;
}

export interface AnimeSeasonItem {
  id: string;
  label: string;
  folder: string; // e.g. "saison1", "saison2", "film", "oav"
}

export interface UserReaderPrefs {
  defaultMode: "scroll" | "page" | "double";
  defaultWidth: "compact" | "confort" | "large" | "full";
  seamlessGap: boolean;
}

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  avatarUrl: text("avatar_url"),
  avatarColor: text("avatar_color").notNull().default("#e11d48"),
  bio: text("bio").notNull().default(""),
  favoriteGenres: jsonb("favorite_genres")
    .$type<string[]>()
    .notNull()
    .default([]),
  readerPrefs: jsonb("reader_prefs")
    .$type<UserReaderPrefs>()
    .notNull()
    .default({
      defaultMode: "scroll",
      defaultWidth: "confort",
      seamlessGap: true,
    }),
  role: text("role").notNull().default("member"), // member | vip | admin
  xpPoints: integer("xp_points").notNull().default(50),
  chaptersReadCount: integer("chapters_read_count").notNull().default(0),
  episodesWatchedCount: integer("episodes_watched_count").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const userSessions = pgTable("user_sessions", {
  id: serial("id").primaryKey(),
  sessionToken: text("session_token").notNull().unique(),
  userId: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  userAgent: text("user_agent"),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const mangas = pgTable("mangas", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  altTitles: text("alt_titles"),
  synopsis: text("synopsis").notNull(),
  coverUrl: text("cover_url").notNull(),
  bannerUrl: text("banner_url"),
  type: text("type").notNull().default("Manga"), // Manga | Manhwa | Manhua
  status: text("status").notNull().default("En cours"), // En cours | Terminé | En pause
  author: text("author"),
  releaseYear: integer("release_year"),
  genres: jsonb("genres").$type<string[]>().notNull().default([]),
  animeSamaSlug: text("anime_sama_slug"),
  animeSamaOeuvreName: text("anime_sama_oeuvre_name"),
  animeSamaEditions: jsonb("anime_sama_editions")
    .$type<AnimeSamaEdition[]>()
    .notNull()
    .default([]),
  sushiScanSlug: text("sushi_scan_slug"),
  mangadexId: text("mangadex_id"),
  latestChapterNum: integer("latest_chapter_num").notNull().default(0),
  latestChapterLabel: text("latest_chapter_label"),
  viewsCount: integer("views_count").notNull().default(0),
  ratingAvg: text("rating_avg").notNull().default("4.8"),
  isFeatured: boolean("is_featured").notNull().default(false),
  addedByAi: boolean("added_by_ai").notNull().default(false),
  aiCuratorNote: text("ai_curator_note"),
  aiSourcesMatched: jsonb("ai_sources_matched")
    .$type<string[]>()
    .notNull()
    .default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const animes = pgTable("animes", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  altTitles: text("alt_titles"),
  synopsis: text("synopsis").notNull(),
  coverUrl: text("cover_url").notNull(),
  bannerUrl: text("banner_url"),
  studio: text("studio"),
  status: text("status").notNull().default("En cours"),
  releaseYear: integer("release_year"),
  genres: jsonb("genres").$type<string[]>().notNull().default([]),
  animeSamaSlug: text("anime_sama_slug").notNull(),
  seasons: jsonb("seasons").$type<AnimeSeasonItem[]>().notNull().default([]),
  hasVf: boolean("has_vf").notNull().default(true),
  hasVostfr: boolean("has_vostfr").notNull().default(true),
  episodesInfo: text("episodes_info").notNull().default("VF & VO"),
  latestEpisodeLabel: text("latest_episode_label"),
  lastEpisodeSyncAt: timestamp("last_episode_sync_at"),
  mangaSlug: text("manga_slug"),
  viewsCount: integer("views_count").notNull().default(0),
  ratingAvg: text("rating_avg").notNull().default("4.9"),
  isFeatured: boolean("is_featured").notNull().default(false),
  addedByAi: boolean("added_by_ai").notNull().default(false),
  aiCuratorNote: text("ai_curator_note"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const latestEpisodeReleases = pgTable(
  "latest_episode_releases",
  {
    id: serial("id").primaryKey(),
    animeSlug: text("anime_slug").notNull(),
    animeTitle: text("anime_title").notNull(),
    animeCover: text("anime_cover").notNull(),
    seasonFolder: text("season_folder").notNull(),
    seasonLabel: text("season_label").notNull(),
    lang: text("lang").notNull(), // vf | vostfr | vj | vkr | vcn | va
    episodeNumber: integer("episode_number").notNull().default(1),
    episodeLabel: text("episode_label").notNull(),
    releasedLabel: text("released_label").notNull().default("Aujourd'hui"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("latest_ep_releases_unique_idx").on(
      table.animeSlug,
      table.seasonFolder,
      table.lang,
      table.episodeNumber
    ),
  ]
);

export const animeBookmarks = pgTable(
  "anime_bookmarks",
  {
    id: serial("id").primaryKey(),
    readerToken: text("reader_token").notNull(),
    animeSlug: text("anime_slug").notNull(),
    listStatus: text("list_status").notNull().default("favori"), // favori | en_cours | a_voir | termine
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("anime_bookmarks_reader_slug_idx").on(
      table.readerToken,
      table.animeSlug
    ),
  ]
);

export const animeProgress = pgTable(
  "anime_progress",
  {
    id: serial("id").primaryKey(),
    readerToken: text("reader_token").notNull(),
    animeSlug: text("anime_slug").notNull(),
    animeTitle: text("anime_title").notNull(),
    animeCover: text("anime_cover").notNull(),
    seasonFolder: text("season_folder").notNull(),
    seasonLabel: text("season_label").notNull(),
    lang: text("lang").notNull().default("vf"), // vf | vf1 | vf2 | vostfr
    episodeNumber: integer("episode_number").notNull().default(1),
    episodeLabel: text("episode_label").notNull(),
    totalEpisodes: integer("total_episodes").notNull().default(12),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("anime_progress_reader_slug_idx").on(
      table.readerToken,
      table.animeSlug
    ),
  ]
);

export const aiAgentConfig = pgTable("ai_agent_config", {
  id: serial("id").primaryKey(),
  autoPilotEnabled: boolean("auto_pilot_enabled").notNull().default(true),
  intervalMinutes: integer("interval_minutes").notNull().default(180),
  batchSize: integer("batch_size").notNull().default(20),
  mangaBatchSize: integer("manga_batch_size").notNull().default(20),
  mangaIntervalHours: integer("manga_interval_hours").notNull().default(3),
  lastMangaRunAt: timestamp("last_manga_run_at"),
  animeBatchSize: integer("anime_batch_size").notNull().default(10),
  animeIntervalHours: integer("anime_interval_hours").notNull().default(12),
  lastAnimeRunAt: timestamp("last_anime_run_at"),
  focusMode: text("focus_mode").notNull().default("all"),
  totalImported: integer("total_imported").notNull().default(0),
  totalAnimesImported: integer("total_animes_imported").notNull().default(0),
  totalCycles: integer("total_cycles").notNull().default(0),
  lastRunAt: timestamp("last_run_at"),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const aiImportLogs = pgTable("ai_import_logs", {
  id: serial("id").primaryKey(),
  mediaType: text("media_type").notNull().default("manga"), // manga | anime
  mangaSlug: text("manga_slug").notNull(),
  mangaTitle: text("manga_title").notNull(),
  mangaCover: text("manga_cover").notNull(),
  triggerType: text("trigger_type").notNull().default("autopilot"),
  promptUsed: text("prompt_used"),
  sourcesMatched: jsonb("sources_matched")
    .$type<string[]>()
    .notNull()
    .default([]),
  chaptersFound: integer("chapters_found").notNull().default(0),
  editionsCount: integer("editions_count").notNull().default(1),
  confidenceScore: integer("confidence_score").notNull().default(97),
  aiSummary: text("ai_summary").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const chapterCache = pgTable("chapter_cache", {
  id: serial("id").primaryKey(),
  cacheKey: text("cache_key").notNull().unique(),
  payload: jsonb("payload").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: serial("id").primaryKey(),
    readerToken: text("reader_token").notNull(),
    mangaSlug: text("manga_slug").notNull(),
    listStatus: text("list_status").notNull().default("favori"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("bookmarks_reader_manga_idx").on(
      table.readerToken,
      table.mangaSlug
    ),
  ]
);

export const readingProgress = pgTable(
  "reading_progress",
  {
    id: serial("id").primaryKey(),
    readerToken: text("reader_token").notNull(),
    mangaSlug: text("manga_slug").notNull(),
    mangaTitle: text("manga_title").notNull(),
    mangaCover: text("manga_cover").notNull(),
    source: text("source").notNull(),
    editionId: text("edition_id").notNull().default("default"),
    chapterId: text("chapter_id").notNull(),
    chapterLabel: text("chapter_label").notNull(),
    chapterNumber: text("chapter_number").notNull(),
    pageIndex: integer("page_index").notNull().default(1),
    totalPages: integer("total_pages").notNull().default(1),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("progress_reader_manga_idx").on(
      table.readerToken,
      table.mangaSlug
    ),
  ]
);

export const comments = pgTable("comments", {
  id: serial("id").primaryKey(),
  mangaSlug: text("manga_slug").notNull(),
  chapterLabel: text("chapter_label"),
  userId: integer("user_id"),
  userAvatarUrl: text("user_avatar_url"),
  userBadge: text("user_badge"),
  authorName: text("author_name").notNull(),
  avatarColor: text("avatar_color").notNull().default("#e11d48"),
  content: text("content").notNull(),
  isSpoiler: boolean("is_spoiler").notNull().default(false),
  likes: integer("likes").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;
export type UserSessionRow = typeof userSessions.$inferSelect;
export type MangaRow = typeof mangas.$inferSelect;
export type NewMangaRow = typeof mangas.$inferInsert;
export type AnimeRow = typeof animes.$inferSelect;
export type NewAnimeRow = typeof animes.$inferInsert;
export type LatestEpisodeReleaseRow =
  typeof latestEpisodeReleases.$inferSelect;
export type AnimeBookmarkRow = typeof animeBookmarks.$inferSelect;
export type AnimeProgressRow = typeof animeProgress.$inferSelect;
export type AiAgentConfigRow = typeof aiAgentConfig.$inferSelect;
export type AiImportLogRow = typeof aiImportLogs.$inferSelect;
export type BookmarkRow = typeof bookmarks.$inferSelect;
export type ReadingProgressRow = typeof readingProgress.$inferSelect;
export type CommentRow = typeof comments.$inferSelect;
