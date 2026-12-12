"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Award,
  BookMarked,
  Clock,
  MessageSquare,
  Settings,
  ShieldCheck,
  LogOut,
  Check,
  Loader2,
  Play,
  Sparkles,
  BookOpen,
  UserPlus,
  LogIn,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { UserAvatar } from "@/components/UserAvatar";
import { AVATAR_COLORS, PRESET_AVATARS } from "@/lib/otaku-ranks";
import type { MangaRow, ReadingProgressRow, UserReaderPrefs } from "@/db/schema";
import { MangaCard } from "@/components/MangaCard";
import { detectImageRef, toProxiedImageUrl } from "@/lib/proxy-url";

const GENRE_CHOICES = [
  "Action",
  "Shōnen",
  "Seinen",
  "Manhwa / Webtoon",
  "Dark Fantasy",
  "Aventure",
  "Surnaturel",
  "Sport",
  "Psychologique",
  "Historique",
  "Comédie",
  "Mystère",
];

interface EnrichedBookmark {
  id: number;
  mangaSlug: string;
  listStatus: string;
  manga: MangaRow;
}

function ProfilContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isWelcome = searchParams.get("welcome") === "1";

  const { user, stats, loading, logout, updateProfile } = useAuth();

  const [activeTab, setActiveTab] = useState<"dashboard" | "settings" | "security">("dashboard");
  const [recentHistory, setRecentHistory] = useState<ReadingProgressRow[]>([]);
  const [recentBookmarks, setRecentBookmarks] = useState<EnrichedBookmark[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  // Profile Settings Form
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarColor, setAvatarColor] = useState("#e11d48");
  const [favoriteGenres, setFavoriteGenres] = useState<string[]>([]);
  const [readerPrefs, setReaderPrefs] = useState<UserReaderPrefs>({
    defaultMode: "scroll",
    defaultWidth: "confort",
    seamlessGap: true,
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);

  // Security Password Form
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [securityNotice, setSecurityNotice] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName);
    setBio(user.bio || "");
    setAvatarUrl(user.avatarUrl);
    setAvatarColor(user.avatarColor || "#e11d48");
    setFavoriteGenres(user.favoriteGenres || []);
    setReaderPrefs(
      user.readerPrefs || {
        defaultMode: "scroll",
        defaultWidth: "confort",
        seamlessGap: true,
      }
    );

    setLoadingLibrary(true);
    Promise.all([
      fetch("/api/progress").then((r) => r.json()),
      fetch("/api/bookmarks").then((r) => r.json()),
    ])
      .then(
        ([pData, bData]: [
          { history?: ReadingProgressRow[] },
          { bookmarks?: EnrichedBookmark[] }
        ]) => {
          setRecentHistory((pData.history || []).slice(0, 6));
          setRecentBookmarks((bData.bookmarks || []).slice(0, 6));
        }
      )
      .catch(() => {})
      .finally(() => setLoadingLibrary(false));
  }, [user]);

  const toggleGenre = (genre: string) => {
    setFavoriteGenres((prev) =>
      prev.includes(genre)
        ? prev.filter((g) => g !== genre)
        : prev.length < 8
        ? [...prev, genre]
        : prev
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice(null);
    const res = await updateProfile({
      displayName,
      bio,
      avatarUrl,
      avatarColor,
      favoriteGenres,
      readerPrefs,
    });
    setSavingProfile(false);
    if (res.ok) {
      setProfileNotice("Profil et préférences de lecture enregistrés avec succès !");
    } else {
      setProfileNotice(res.error || "Erreur lors de la sauvegarde.");
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecurityNotice(null);
    if (newPassword !== confirmNewPassword) {
      setSecurityNotice({
        type: "err",
        text: "La confirmation du nouveau mot de passe ne correspond pas.",
      });
      return;
    }
    setSavingPassword(true);
    const res = await updateProfile({
      currentPassword,
      newPassword,
    });
    setSavingPassword(false);
    if (res.ok) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setSecurityNotice({
        type: "ok",
        text: "Votre mot de passe a été modifié avec succès.",
      });
    } else {
      setSecurityNotice({
        type: "err",
        text: res.error || "Impossible de modifier le mot de passe.",
      });
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push("/");
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-28">
        <Loader2 className="h-9 w-9 animate-spin text-rose-500" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center space-y-6">
        <div className="rounded-3xl border border-white/10 bg-[#11131c] p-8 sm:p-10 space-y-5 shadow-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-3 py-1 font-mono text-xs font-bold text-rose-300">
            <Sparkles className="h-3.5 w-3.5" />
            ESPACE COMPTE LECTEUR VF
          </span>
          <h1 className="font-display text-2xl sm:text-3xl font-black text-white">
            Vous n&apos;êtes pas encore connecté
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Créez un compte gratuit ou connectez-vous pour accéder à votre
            profil Otaku, synchroniser vos lectures VF sur tous vos appareils et
            personnaliser votre lecteur.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/inscription"
              className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-rose-600/25"
            >
              <UserPlus className="h-4 w-4" />
              Créer un compte
            </Link>
            <Link
              href="/connexion"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] px-6 py-3 text-sm font-bold text-slate-200"
            >
              <LogIn className="h-4 w-4" />
              Se connecter
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-8">
      {isWelcome && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-bold text-emerald-200">
            <Sparkles className="h-5 w-5 text-emerald-400 shrink-0" />
            Bienvenue sur SamaScan VF, {user.displayName} ! Votre compte est
            actif et synchronisé (+100 XP offerts).
          </div>
          <Link
            href="/catalogue"
            className="rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-extrabold text-white"
          >
            Explorer les Scans VF →
          </Link>
        </div>
      )}

      {/* PROFILE HERO HEADER */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br from-[#171124] via-[#111420] to-[#0d1620] p-6 sm:p-8 shadow-2xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
            <UserAvatar
              displayName={user.displayName}
              avatarUrl={user.avatarUrl}
              avatarColor={user.avatarColor}
              sizeClass="h-20 w-20 sm:h-24 sm:w-24"
              textClass="text-2xl sm:text-3xl"
            />

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl sm:text-3xl font-black text-white">
                  {user.displayName}
                </h1>
                <span
                  className="inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-xs font-extrabold text-white shadow"
                  style={{ backgroundColor: user.rank.badgeColor }}
                >
                  <Award className="h-3.5 w-3.5" />
                  Niv. {user.rank.level} • {user.rank.title}
                </span>
              </div>

              <p className="font-mono text-xs text-slate-400">
                @{user.username} • {user.email} • Membre depuis{" "}
                {new Date(user.createdAt).toLocaleDateString("fr-FR")}
              </p>

              {user.bio && (
                <p className="text-sm text-slate-300 max-w-xl">{user.bio}</p>
              )}

              {/* XP Progress Bar */}
              <div className="max-w-md pt-1 space-y-1">
                <div className="flex justify-between font-mono text-[11px] text-slate-300">
                  <span>Progression XP : {user.xpPoints} XP</span>
                  <span>Prochain palier : {user.rank.nextLevelXp} XP</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-500 to-fuchsia-500 transition-all"
                    style={{ width: `${user.rank.progressPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Account Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 shrink-0">
            <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-center">
              <p className="font-mono text-2xl font-black text-rose-400">
                {user.chaptersReadCount}
              </p>
              <p className="text-[11px] font-semibold text-slate-400">
                Chapitres VF lus
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-center">
              <p className="font-mono text-2xl font-black text-sky-400">
                {user.episodesWatchedCount ?? 0}
              </p>
              <p className="text-[11px] font-semibold text-slate-400">
                Épisodes Anime vus
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-center">
              <p className="font-mono text-2xl font-black text-emerald-400">
                {stats?.historyCount ?? 0}
              </p>
              <p className="text-[11px] font-semibold text-slate-400">
                Séries en reprise
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-center">
              <p className="font-mono text-2xl font-black text-amber-400">
                {stats?.commentsCount ?? 0}
              </p>
              <p className="text-[11px] font-semibold text-slate-400">
                Avis publiés
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* TABS BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("dashboard")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all ${
              activeTab === "dashboard"
                ? "bg-rose-600 text-white shadow-lg shadow-rose-600/25"
                : "bg-[#131622] text-slate-300 hover:text-white"
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Aperçu & Lectures
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all ${
              activeTab === "settings"
                ? "bg-rose-600 text-white shadow-lg shadow-rose-600/25"
                : "bg-[#131622] text-slate-300 hover:text-white"
            }`}
          >
            <Settings className="h-4 w-4" />
            Personnaliser mon Profil & Lecteur
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("security")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-all ${
              activeTab === "security"
                ? "bg-rose-600 text-white shadow-lg shadow-rose-600/25"
                : "bg-[#131622] text-slate-300 hover:text-white"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            Sécurité & Mot de passe
          </button>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-300 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          Se déconnecter
        </button>
      </div>

      {/* TAB 1: DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-10">
          {user.favoriteGenres && user.favoriteGenres.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 mr-1">
                Mes genres favoris :
              </span>
              {user.favoriteGenres.map((g) => (
                <Link
                  key={g}
                  href={`/catalogue?genre=${encodeURIComponent(g)}`}
                  className="rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1 text-xs font-bold text-rose-200 transition-colors"
                >
                  {g}
                </Link>
              ))}
            </div>
          )}

          {/* Recent Reading Progress */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-rose-500" />
                <h2 className="font-display text-xl font-extrabold text-white">
                  Reprendre mes chapitres VF synchronisés
                </h2>
              </div>
              <Link
                href="/bibliotheque"
                className="text-xs font-bold text-rose-400 hover:text-rose-300"
              >
                Gérer tout mon historique →
              </Link>
            </div>

            {loadingLibrary ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-rose-500" />
              </div>
            ) : recentHistory.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {recentHistory.map((item) => (
                  <div
                    key={item.mangaSlug}
                    className="flex items-center gap-3.5 rounded-2xl border border-white/10 bg-[#11131c] p-3.5"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={toProxiedImageUrl(
                        item.mangaCover,
                        detectImageRef(item.mangaCover)
                      )}
                      alt={item.mangaTitle}
                      className="h-20 w-14 rounded-lg object-cover shrink-0 bg-slate-800"
                    />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Link
                        href={`/manga/${item.mangaSlug}`}
                        className="font-display text-sm font-bold text-white hover:text-rose-400 truncate block"
                      >
                        {item.mangaTitle}
                      </Link>
                      <p className="font-mono text-xs text-slate-400">
                        {item.chapterLabel} • Page {item.pageIndex}/
                        {item.totalPages}
                      </p>
                      <Link
                        href={`/manga/${item.mangaSlug}/lire?source=${encodeURIComponent(
                          item.source
                        )}&edition=${encodeURIComponent(
                          item.editionId
                        )}&chapter=${encodeURIComponent(
                          item.chapterId
                        )}&page=${item.pageIndex}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1 text-xs font-bold text-white"
                      >
                        <Play className="h-3 w-3 fill-white" />
                        Reprendre
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#11131c] p-8 text-center space-y-3">
                <p className="text-sm text-slate-300">
                  Vous n&apos;avez pas encore commencé de chapitre sur ce compte.
                </p>
                <Link
                  href="/catalogue"
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white"
                >
                  Commencer un manga VF (+15 XP / chapitre)
                </Link>
              </div>
            )}
          </section>

          {/* Bookmarks Preview */}
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookMarked className="h-5 w-5 text-emerald-400" />
                <h2 className="font-display text-xl font-extrabold text-white">
                  Mes Mangas Favoris & Liste
                </h2>
              </div>
              <Link
                href="/bibliotheque"
                className="text-xs font-bold text-rose-400 hover:text-rose-300"
              >
                Voir toute ma liste →
              </Link>
            </div>

            {recentBookmarks.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4">
                {recentBookmarks.map((b) => (
                  <MangaCard key={b.mangaSlug} manga={b.manga} />
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#11131c] p-8 text-center space-y-3">
                <p className="text-sm text-slate-300">
                  Ajoutez des mangas à votre liste pour les retrouver sur tous
                  vos appareils.
                </p>
                <Link
                  href="/catalogue"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-bold text-white"
                >
                  Parcourir le catalogue VF
                </Link>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: SETTINGS & READER PREFERENCES */}
      {activeTab === "settings" && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-3xl border border-white/10 bg-[#11131c] p-6 sm:p-8 space-y-6 max-w-3xl"
        >
          {profileNotice && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-4 py-3 text-xs font-bold text-emerald-200">
              {profileNotice}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                Nom d&apos;affichage public
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={32}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                Identifiant unique (non modifiable)
              </label>
              <input
                type="text"
                disabled
                value={`@${user.username}`}
                className="w-full rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 font-mono text-sm text-slate-400"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Biographie / Statut Otaku
            </label>
            <textarea
              rows={2}
              maxLength={260}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Parlez de vos mangas ou arcs préférés..."
              className="w-full rounded-xl border border-white/15 bg-[#090a0f] p-3 text-sm text-white focus:border-rose-500 focus:outline-none"
            />
          </div>

          {/* Avatar Picker */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
              Avatar du Compte
            </label>
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
              {PRESET_AVATARS.map((av) => {
                const selected = avatarUrl === av.url;
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setAvatarUrl(av.url)}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-2 transition-all ${
                      selected
                        ? "border-rose-500 bg-rose-500/15"
                        : "border-white/10 bg-[#090a0f] hover:border-white/25"
                    }`}
                  >
                    <UserAvatar
                      displayName={displayName}
                      avatarUrl={av.url}
                      avatarColor={avatarColor}
                      sizeClass="h-10 w-10"
                    />
                    <span className="text-[10px] font-semibold text-slate-300 truncate w-full text-center">
                      {av.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {!avatarUrl && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs text-slate-400 mr-1">Couleur :</span>
                {AVATAR_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAvatarColor(c)}
                    className={`h-7 w-7 rounded-full border-2 ${
                      avatarColor === c ? "border-white scale-110" : "border-transparent"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Favorite Genres */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
              Genres favoris
            </label>
            <div className="flex flex-wrap gap-1.5">
              {GENRE_CHOICES.map((g) => {
                const active = favoriteGenres.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => toggleGenre(g)}
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold ${
                      active
                        ? "bg-rose-600 text-white"
                        : "border border-white/10 bg-[#090a0f] text-slate-300"
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {g}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Reader Preferences */}
          <div className="space-y-3 pt-2 border-t border-white/10">
            <label className="block text-xs font-bold uppercase tracking-wider text-rose-400">
              Préférences par défaut du Lecteur de Scans VF
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <span className="block text-xs text-slate-400 mb-1">
                  Mode de lecture
                </span>
                <select
                  value={readerPrefs.defaultMode}
                  onChange={(e) =>
                    setReaderPrefs({
                      ...readerPrefs,
                      defaultMode: e.target.value as UserReaderPrefs["defaultMode"],
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3 py-2 text-xs font-bold text-white"
                >
                  <option value="scroll">Défilement Webtoon</option>
                  <option value="page">Page par page</option>
                  <option value="double">Double planche</option>
                </select>
              </div>

              <div>
                <span className="block text-xs text-slate-400 mb-1">
                  Largeur d&apos;image
                </span>
                <select
                  value={readerPrefs.defaultWidth}
                  onChange={(e) =>
                    setReaderPrefs({
                      ...readerPrefs,
                      defaultWidth: e.target.value as UserReaderPrefs["defaultWidth"],
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3 py-2 text-xs font-bold text-white"
                >
                  <option value="compact">Compacte (S)</option>
                  <option value="confort">Confort (M)</option>
                  <option value="large">Large (L)</option>
                  <option value="full">Pleine largeur (100%)</option>
                </select>
              </div>

              <div>
                <span className="block text-xs text-slate-400 mb-1">
                  Espacement Webtoon
                </span>
                <select
                  value={readerPrefs.seamlessGap ? "1" : "0"}
                  onChange={(e) =>
                    setReaderPrefs({
                      ...readerPrefs,
                      seamlessGap: e.target.value === "1",
                    })
                  }
                  className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3 py-2 text-xs font-bold text-white"
                >
                  <option value="1">Collé sans marge</option>
                  <option value="0">Espacé</option>
                </select>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-55 px-6 py-3 text-sm font-extrabold text-white shadow-lg shadow-rose-600/25"
          >
            {savingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4" />
            )}
            Enregistrer mon profil & mes préférences
          </button>
        </form>
      )}

      {/* TAB 3: SECURITY */}
      {activeTab === "security" && (
        <form
          onSubmit={handleChangePassword}
          className="rounded-3xl border border-white/10 bg-[#11131c] p-6 sm:p-8 space-y-5 max-w-xl"
        >
          <div className="space-y-1">
            <h2 className="font-display text-xl font-extrabold text-white">
              Modifier mon mot de passe
            </h2>
            <p className="text-xs text-slate-400">
              Votre session est protégée par un jeton cryptographique HttpOnly
              stocké dans PostgreSQL.
            </p>
          </div>

          {securityNotice && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs font-bold ${
                securityNotice.type === "ok"
                  ? "border-emerald-500/40 bg-emerald-950/35 text-emerald-200"
                  : "border-rose-500/40 bg-rose-950/35 text-rose-200"
              }`}
            >
              {securityNotice.text}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Mot de passe actuel
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Nouveau mot de passe (min. 6 caractères)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Confirmer le nouveau mot de passe
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white focus:border-rose-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={savingPassword}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-55 px-6 py-3 text-sm font-extrabold text-white"
          >
            {savingPassword ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <MessageSquare className="hidden" />
            )}
            Mettre à jour mon mot de passe
          </button>
        </form>
      )}
    </div>
  );
}

export default function ProfilPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center py-28">
          <Loader2 className="h-9 w-9 animate-spin text-rose-500" />
        </div>
      }
    >
      <ProfilContent />
    </Suspense>
  );
}
