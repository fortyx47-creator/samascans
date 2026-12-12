import type { UserReaderPrefs } from "@/db/schema";

export interface PublicUser {
  id: number;
  username: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
  avatarColor: string;
  bio: string;
  favoriteGenres: string[];
  readerPrefs: UserReaderPrefs;
  role: string;
  xpPoints: number;
  chaptersReadCount: number;
  episodesWatchedCount: number;
  createdAt: string;
  readerToken: string;
  rank: OtakuRankInfo;
}

export interface OtakuRankInfo {
  title: string;
  badgeColor: string;
  level: number;
  currentXp: number;
  nextLevelXp: number;
  progressPct: number;
}

const RANKS = [
  { minXp: 0, level: 1, title: "Apprenti Lecteur VF", badgeColor: "#64748b" },
  { minXp: 100, level: 2, title: "Genin des Scans", badgeColor: "#0ea5e9" },
  { minXp: 250, level: 3, title: "Chūnin de la Nuit", badgeColor: "#10b981" },
  { minXp: 500, level: 4, title: "Capitaine Shinigami", badgeColor: "#8b5cf6" },
  { minXp: 900, level: 5, title: "Pilier Légendaire", badgeColor: "#f59e0b" },
  { minXp: 1500, level: 6, title: "Empereur Pirate VF", badgeColor: "#e11d48" },
  { minXp: 2500, level: 7, title: "Monarque des Ombres", badgeColor: "#d946ef" },
];

export function computeOtakuRank(xp: number): OtakuRankInfo {
  const safeXp = Math.max(0, xp || 0);
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (safeXp >= RANKS[i].minXp) idx = i;
  }
  const current = RANKS[idx];
  const next = RANKS[idx + 1];
  if (!next) {
    return {
      title: current.title,
      badgeColor: current.badgeColor,
      level: current.level,
      currentXp: safeXp,
      nextLevelXp: current.minXp,
      progressPct: 100,
    };
  }
  const span = next.minXp - current.minXp;
  const gained = safeXp - current.minXp;
  const pct = Math.min(100, Math.max(4, Math.round((gained / span) * 100)));
  return {
    title: current.title,
    badgeColor: current.badgeColor,
    level: current.level,
    currentXp: safeXp,
    nextLevelXp: next.minXp,
    progressPct: pct,
  };
}

const AS_IMG = "https://raw.githubusercontent.com/Anime-Sama/IMG/img/contenu";

export const PRESET_AVATARS = [
  { id: "none", label: "Initiale Colorée", url: null },
  { id: "luffy", label: "One Piece", url: `${AS_IMG}/one-piece.jpg` },
  { id: "jinwoo", label: "Solo Leveling", url: `${AS_IMG}/solo-leveling0.jpg` },
  {
    id: "jojo",
    label: "JoJo's Bizarre Adventure",
    url: `${AS_IMG}/jojos-bizarre-adventure.jpg`,
  },
  { id: "jjk", label: "Jujutsu Kaisen", url: `${AS_IMG}/jujutsu-kaisen.jpg` },
  { id: "guts", label: "Berserk", url: `${AS_IMG}/berserk0.jpg` },
  { id: "frieren", label: "Frieren", url: `${AS_IMG}/frieren0.jpg` },
  { id: "dandadan", label: "Dandadan", url: `${AS_IMG}/dandadan0.jpg` },
  { id: "vagabond", label: "Vagabond", url: `${AS_IMG}/vagabond.jpg` },
  { id: "bluelock", label: "Blue Lock", url: `${AS_IMG}/blue-lock.jpg` },
  { id: "chainsaw", label: "Chainsaw Man", url: `${AS_IMG}/chainsaw-man.jpg` },
  { id: "maomao", label: "L'Apothicaire", url: `${AS_IMG}/les-carnets-de-lapothicaire0.jpg` },
];

export const AVATAR_COLORS = [
  "#e11d48",
  "#7c3aed",
  "#0284c7",
  "#059669",
  "#ea580c",
  "#db2777",
  "#4f46e5",
  "#ca8a04",
];
