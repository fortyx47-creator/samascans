"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UserPlus,
  Sparkles,
  Eye,
  EyeOff,
  Check,
  Loader2,
  ShieldCheck,
  BookMarked,
  Award,
  ArrowRight,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { UserAvatar } from "@/components/UserAvatar";
import { AVATAR_COLORS, PRESET_AVATARS } from "@/lib/otaku-ranks";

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

export default function InscriptionPage() {
  const router = useRouter();
  const { user, loading: authLoading, register } = useAuth();

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [avatarUrl, setAvatarUrl] = useState<string | null>(
    PRESET_AVATARS[1].url
  );
  const [avatarColor, setAvatarColor] = useState<string>(AVATAR_COLORS[0]);
  const [favoriteGenres, setFavoriteGenres] = useState<string[]>([
    "Action",
    "Shōnen",
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace("/profil");
    }
  }, [authLoading, user, router]);

  const passwordStrength = useMemo(() => {
    if (!password) return { score: 0, label: "Saisissez un mot de passe", color: "bg-slate-700" };
    let score = 1;
    if (password.length >= 6) score++;
    if (password.length >= 10) score++;
    if (/[A-Z]/.test(password) && /[0-9]/.test(password)) score++;
    if (/[^a-zA-Z0-9]/.test(password)) score++;
    if (score <= 2) return { score: 35, label: "Correct", color: "bg-amber-500" };
    if (score <= 3) return { score: 70, label: "Robuste", color: "bg-sky-500" };
    return { score: 100, label: "Très sécurisé", color: "bg-emerald-500" };
  }, [password]);

  const toggleGenre = (genre: string) => {
    setFavoriteGenres((prev) =>
      prev.includes(genre)
        ? prev.filter((g) => g !== genre)
        : prev.length < 6
        ? [...prev, genre]
        : prev
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg("Les deux mots de passe ne correspondent pas.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await register({
        username: username.trim(),
        displayName: (displayName.trim() || username.trim()),
        email: email.trim(),
        password,
        avatarUrl,
        avatarColor,
        favoriteGenres,
      });

      if (!res.ok) {
        setErrorMsg(res.error || "Impossible de créer le compte.");
      } else {
        router.push("/profil?welcome=1");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const previewName = displayName.trim() || username.trim() || "Nouveau Nakama";

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT COLUMN: REGISTRATION FORM */}
        <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#11131c] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="space-y-2 border-b border-white/[0.08] pb-5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-3 py-1 font-mono text-xs font-bold text-rose-300">
              <Sparkles className="h-3.5 w-3.5" />
              INSCRIPTION GRATUITE • +100 XP BONUS
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-black text-white">
              Créer mon compte SamaScan VF
            </h1>
            <p className="text-sm text-slate-400">
              Synchronisez vos lectures VF, vos favoris et vos préférences sur
              tous vos appareils sans aucune publicité.
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-200">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Identifiant / Pseudo unique *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={24}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="ex: mugiwara_93"
                  className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  3 à 24 caractères (lettres, chiffres, _ ou -)
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Nom d&apos;affichage public
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="ex: Monkey D. Luffy"
                  className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Affiché sur votre profil et vos commentaires VF
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                Adresse e-mail *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="votre.email@exemple.fr"
                className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Mot de passe *
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="6 caractères minimum"
                    className="w-full rounded-xl border border-white/15 bg-[#090a0f] pl-3.5 pr-10 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
                  Confirmer le mot de passe *
                </label>
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Répétez le mot de passe"
                  className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                />
              </div>
            </div>

            {password.length > 0 && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-400">Niveau de sécurité</span>
                  <span className="font-bold text-slate-200">
                    {passwordStrength.label}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`h-full transition-all ${passwordStrength.color}`}
                    style={{ width: `${passwordStrength.score}%` }}
                  />
                </div>
              </div>
            )}

            {/* AVATAR PICKER */}
            <div className="space-y-3 pt-2 border-t border-white/[0.08]">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                Choisissez votre Avatar Manga ou Initiale
              </label>

              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
                {PRESET_AVATARS.map((av) => {
                  const selected = avatarUrl === av.url;
                  return (
                    <button
                      key={av.id}
                      type="button"
                      onClick={() => setAvatarUrl(av.url)}
                      className={`group flex flex-col items-center gap-1 rounded-xl border p-2 transition-all ${
                        selected
                          ? "border-rose-500 bg-rose-500/15"
                          : "border-white/10 bg-[#090a0f] hover:border-white/25"
                      }`}
                    >
                      <UserAvatar
                        displayName={previewName}
                        avatarUrl={av.url}
                        avatarColor={avatarColor}
                        sizeClass="h-11 w-11"
                        textClass="text-sm"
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
                  <span className="text-xs text-slate-400 mr-1">
                    Couleur du badge :
                  </span>
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAvatarColor(c)}
                      className={`h-7 w-7 rounded-full border-2 transition-transform ${
                        avatarColor === c
                          ? "border-white scale-110"
                          : "border-transparent opacity-75 hover:opacity-100"
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* FAVORITE GENRES */}
            <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
                Vos genres VF préférés ({favoriteGenres.length}/6)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {GENRE_CHOICES.map((g) => {
                  const active = favoriteGenres.includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleGenre(g)}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition-all ${
                        active
                          ? "bg-rose-600 text-white shadow"
                          : "border border-white/10 bg-[#090a0f] text-slate-300 hover:border-rose-500/40"
                      }`}
                    >
                      {active && <Check className="h-3 w-3" />}
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-fuchsia-600 hover:from-rose-500 hover:to-fuchsia-500 disabled:opacity-55 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-rose-600/30 transition-all"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Création du compte en cours...
                </>
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  Créer mon compte SamaScan VF
                </>
              )}
            </button>

            <p className="text-center text-xs text-slate-400">
              Vous avez déjà un compte ?{" "}
              <Link
                href="/connexion"
                className="font-bold text-rose-400 hover:text-rose-300 underline"
              >
                Se connecter ici
              </Link>
            </p>
          </form>
        </div>

        {/* RIGHT COLUMN: LIVE MEMBER CARD PREVIEW & BENEFITS */}
        <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
          <div className="rounded-3xl border border-rose-500/30 bg-gradient-to-br from-[#191126] via-[#121522] to-[#0e1722] p-6 space-y-5 shadow-xl">
            <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-rose-400">
              APERÇU DE VOTRE CARTE MEMBRE
            </p>

            <div className="flex items-center gap-4">
              <UserAvatar
                displayName={previewName}
                avatarUrl={avatarUrl}
                avatarColor={avatarColor}
                sizeClass="h-16 w-16"
                textClass="text-xl"
              />
              <div className="min-w-0">
                <h3 className="font-display text-xl font-black text-white truncate">
                  {previewName}
                </h3>
                <p className="font-mono text-xs text-slate-400 truncate">
                  @{username.trim().toLowerCase() || "votre_pseudo"}
                </p>
                <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-sky-500/20 border border-sky-400/35 px-2 py-0.5 text-[11px] font-bold text-sky-300">
                  <Award className="h-3 w-3" />
                  Genin des Scans • 100 XP
                </span>
              </div>
            </div>

            {favoriteGenres.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/10">
                {favoriteGenres.map((g) => (
                  <span
                    key={g}
                    className="rounded-lg bg-white/[0.07] px-2.5 py-1 text-[11px] font-semibold text-slate-200"
                  >
                    {g}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#11131c] p-6 space-y-4">
            <h3 className="font-display text-lg font-extrabold text-white">
              Pourquoi créer un compte SamaScan VF ?
            </h3>

            <ul className="space-y-3.5 text-xs sm:text-sm text-slate-300">
              <li className="flex items-start gap-3">
                <BookMarked className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-white">
                    Transfert & Synchronisation automatique
                  </p>
                  <p className="text-xs text-slate-400">
                    Vos lectures en cours et favoris actuels sont automatiquement
                    importés dans votre nouveau compte PostgreSQL.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <Award className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-white">
                    Système d&apos;XP & Rangs Otaku VF
                  </p>
                  <p className="text-xs text-slate-400">
                    Gagnez de l&apos;XP à chaque chapitre VF lu et débloquez les
                    rangs Capitaine Shinigami, Empereur Pirate et Monarque des
                    Ombres.
                  </p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-white">
                    100% Gratuit, Sécurisé & Sans Publicité
                  </p>
                  <p className="text-xs text-slate-400">
                    Mot de passe chiffré, cookie HttpOnly sécurisé et badge
                    membre vérifié sur tous vos commentaires.
                  </p>
                </div>
              </li>
            </ul>

            <div className="pt-2 border-t border-white/10">
              <Link
                href="/connexion"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-400 hover:text-rose-300"
              >
                Déjà inscrit ? Accéder à la page de connexion
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
