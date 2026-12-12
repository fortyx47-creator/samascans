"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  X,
  UserPlus,
  LogIn,
  Loader2,
  Eye,
  EyeOff,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import type { PublicUser } from "@/lib/otaku-ranks";
import type { UserReaderPrefs } from "@/db/schema";
import { getReaderToken, setReaderPseudo } from "@/lib/reader-session";

export interface AccountStats {
  bookmarksCount: number;
  historyCount: number;
  commentsCount: number;
}

interface RegisterPayload {
  username: string;
  displayName?: string;
  email: string;
  password: string;
  avatarUrl?: string | null;
  avatarColor?: string;
  favoriteGenres?: string[];
}

interface LoginPayload {
  identifier: string;
  password: string;
}

interface AuthActionResult {
  ok: boolean;
  error?: string;
  migrated?: { migratedBookmarks: number; migratedProgress: number };
}

interface AuthContextValue {
  user: PublicUser | null;
  stats: AccountStats | null;
  loading: boolean;
  register: (payload: RegisterPayload) => Promise<AuthActionResult>;
  login: (payload: LoginPayload) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (patch: {
    displayName?: string;
    bio?: string;
    avatarUrl?: string | null;
    avatarColor?: string;
    favoriteGenres?: string[];
    readerPrefs?: Partial<UserReaderPrefs>;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  openAuthModal: (mode?: "login" | "register") => void;
  closeAuthModal: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function syncLocalReaderPrefs(user: PublicUser) {
  if (typeof window === "undefined") return;
  setReaderPseudo(user.displayName);
  if (user.readerPrefs) {
    window.localStorage.setItem("samascan_mode", user.readerPrefs.defaultMode);
    window.localStorage.setItem(
      "samascan_width",
      user.readerPrefs.defaultWidth
    );
    window.localStorage.setItem(
      "samascan_seamless",
      user.readerPrefs.seamlessGap ? "1" : "0"
    );
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [stats, setStats] = useState<AccountStats | null>(null);
  const [loading, setLoading] = useState(true);

  // Quick Auth Modal state
  const [modalMode, setModalMode] = useState<"login" | "register" | null>(null);
  const [modalUsername, setModalUsername] = useState("");
  const [modalEmail, setModalEmail] = useState("");
  const [modalIdentifier, setModalIdentifier] = useState("");
  const [modalPassword, setModalPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState<string | null>(null);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (!res.ok) {
        setUser(null);
        setStats(null);
        return;
      }
      const data = (await res.json()) as {
        user: PublicUser | null;
        stats: AccountStats | null;
      };
      setUser(data.user || null);
      setStats(data.stats || null);
      if (data.user) {
        syncLocalReaderPrefs(data.user);
      }
    } catch {
      setUser(null);
      setStats(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const register = useCallback(
    async (payload: RegisterPayload): Promise<AuthActionResult> => {
      try {
        const guestToken = getReaderToken();
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, guestToken }),
        });
        const data = (await res.json()) as {
          user?: PublicUser;
          error?: string;
          migrated?: { migratedBookmarks: number; migratedProgress: number };
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            error: data.error || "Impossible de créer le compte.",
          };
        }
        setUser(data.user);
        syncLocalReaderPrefs(data.user);
        await refreshUser();
        router.refresh();
        return { ok: true, migrated: data.migrated };
      } catch {
        return { ok: false, error: "Erreur réseau lors de l'inscription." };
      }
    },
    [refreshUser, router]
  );

  const login = useCallback(
    async (payload: LoginPayload): Promise<AuthActionResult> => {
      try {
        const guestToken = getReaderToken();
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, guestToken }),
        });
        const data = (await res.json()) as {
          user?: PublicUser;
          error?: string;
          migrated?: { migratedBookmarks: number; migratedProgress: number };
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            error: data.error || "Identifiants invalides.",
          };
        }
        setUser(data.user);
        syncLocalReaderPrefs(data.user);
        await refreshUser();
        router.refresh();
        return { ok: true, migrated: data.migrated };
      } catch {
        return { ok: false, error: "Erreur réseau lors de la connexion." };
      }
    },
    [refreshUser, router]
  );

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    setStats(null);
    router.refresh();
  }, [router]);

  const updateProfile = useCallback(
    async (patch: {
      displayName?: string;
      bio?: string;
      avatarUrl?: string | null;
      avatarColor?: string;
      favoriteGenres?: string[];
      readerPrefs?: Partial<UserReaderPrefs>;
      currentPassword?: string;
      newPassword?: string;
    }) => {
      try {
        const res = await fetch("/api/auth/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const data = (await res.json()) as {
          user?: PublicUser;
          error?: string;
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            error: data.error || "Erreur lors de la sauvegarde.",
          };
        }
        setUser(data.user);
        syncLocalReaderPrefs(data.user);
        await refreshUser();
        return { ok: true };
      } catch {
        return { ok: false, error: "Erreur réseau." };
      }
    },
    [refreshUser]
  );

  const openAuthModal = useCallback((mode: "login" | "register" = "register") => {
    setModalError(null);
    setModalSuccess(null);
    setModalMode(mode);
  }, []);

  const closeAuthModal = useCallback(() => {
    setModalMode(null);
    setModalError(null);
    setModalSuccess(null);
  }, []);

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalBusy(true);
    setModalError(null);
    setModalSuccess(null);
    try {
      if (modalMode === "register") {
        const result = await register({
          username: modalUsername,
          displayName: modalUsername,
          email: modalEmail,
          password: modalPassword,
        });
        if (!result.ok) {
          setModalError(result.error || "Erreur lors de l'inscription.");
        } else {
          setModalSuccess("Compte créé avec succès ! Bienvenue sur SamaScan VF.");
          setTimeout(() => {
            closeAuthModal();
          }, 800);
        }
      } else {
        const result = await login({
          identifier: modalIdentifier,
          password: modalPassword,
        });
        if (!result.ok) {
          setModalError(result.error || "Connexion impossible.");
        } else {
          setModalSuccess("Connexion réussie !");
          setTimeout(() => {
            closeAuthModal();
          }, 600);
        }
      }
    } finally {
      setModalBusy(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        stats,
        loading,
        register,
        login,
        logout,
        refreshUser,
        updateProfile,
        openAuthModal,
        closeAuthModal,
      }}
    >
      {children}

      {/* QUICK AUTH MODAL */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={closeAuthModal}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#11131c] p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-rose-400">
                  <Sparkles className="h-3.5 w-3.5" />
                  COMPTE MEMBRE SAMASCAN VF
                </span>
                <h2 className="font-display text-2xl font-black text-white mt-0.5">
                  {modalMode === "register"
                    ? "Créer mon compte gratuit"
                    : "Se connecter"}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeAuthModal}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 rounded-xl border border-white/10 bg-[#090a0f] p-1">
              <button
                type="button"
                onClick={() => {
                  setModalMode("register");
                  setModalError(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all ${
                  modalMode === "register"
                    ? "bg-rose-600 text-white shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <UserPlus className="h-3.5 w-3.5" />
                Inscription
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalMode("login");
                  setModalError(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-all ${
                  modalMode === "login"
                    ? "bg-rose-600 text-white shadow"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                <LogIn className="h-3.5 w-3.5" />
                Connexion
              </button>
            </div>

            {modalError && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-3.5 py-2.5 text-xs font-semibold text-rose-200">
                {modalError}
              </div>
            )}

            {modalSuccess && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/35 px-3.5 py-2.5 text-xs font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                {modalSuccess}
              </div>
            )}

            <form onSubmit={handleModalSubmit} className="space-y-3.5">
              {modalMode === "register" ? (
                <>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Pseudo (unique)
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={24}
                      value={modalUsername}
                      onChange={(e) => setModalUsername(e.target.value)}
                      placeholder="Ex: ZoroRoronoa93"
                      className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1">
                      Adresse e-mail
                    </label>
                    <input
                      type="email"
                      required
                      value={modalEmail}
                      onChange={(e) => setModalEmail(e.target.value)}
                      placeholder="lecteur@exemple.fr"
                      className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">
                    Pseudo ou Adresse e-mail
                  </label>
                  <input
                    type="text"
                    required
                    value={modalIdentifier}
                    onChange={(e) => setModalIdentifier(e.target.value)}
                    placeholder="Pseudo ou e-mail"
                    className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Mot de passe
                </label>
                <div className="relative">
                  <input
                    type={showPass ? "text" : "password"}
                    required
                    minLength={6}
                    value={modalPassword}
                    onChange={(e) => setModalPassword(e.target.value)}
                    placeholder="Minimum 6 caractères"
                    className="w-full rounded-xl border border-white/15 bg-[#090a0f] pl-3.5 pr-10 py-2.5 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                  >
                    {showPass ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={modalBusy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-55 py-3 text-sm font-extrabold text-white shadow-lg shadow-rose-600/25 transition-all"
              >
                {modalBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : modalMode === "register" ? (
                  <UserPlus className="h-4 w-4" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
                {modalMode === "register"
                  ? "Créer mon compte & synchroniser"
                  : "Se connecter à mon compte"}
              </button>
            </form>

            <div className="text-center border-t border-white/10 pt-3">
              <Link
                href={modalMode === "register" ? "/inscription" : "/connexion"}
                onClick={closeAuthModal}
                className="text-xs font-semibold text-rose-400 hover:text-rose-300"
              >
                {modalMode === "register"
                  ? "Personnaliser mon avatar & mes genres lors de l'inscription complète →"
                  : "Ouvrir la page complète de connexion →"}
              </Link>
            </div>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
