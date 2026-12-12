"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  LogIn,
  UserPlus,
  Eye,
  EyeOff,
  Loader2,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";

export default function ConnexionPage() {
  const router = useRouter();
  const { user, loading: authLoading, login } = useAuth();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace("/profil");
    }
  }, [authLoading, user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await login({
        identifier: identifier.trim(),
        password,
      });
      if (!res.ok) {
        setErrorMsg(res.error || "Identifiants invalides.");
      } else {
        router.push("/profil");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <div className="rounded-3xl border border-white/10 bg-[#11131c] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="space-y-2 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-3 py-1 font-mono text-xs font-bold text-rose-300">
            <Sparkles className="h-3.5 w-3.5" />
            ESPACE MEMBRE VF
          </span>
          <h1 className="font-display text-3xl font-black text-white">
            Bon retour parmi nous !
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Connectez-vous avec votre pseudo ou votre e-mail pour retrouver
            toute votre bibliothèque VF.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs font-semibold text-rose-200">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Pseudo ou Adresse e-mail
            </label>
            <input
              type="text"
              required
              autoFocus
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="ex: mugiwara_93 ou lecteur@exemple.fr"
              className="w-full rounded-xl border border-white/15 bg-[#090a0f] px-3.5 py-3 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-1.5">
              Mot de passe
            </label>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Votre mot de passe"
                className="w-full rounded-xl border border-white/15 bg-[#090a0f] pl-3.5 pr-10 py-3 text-sm text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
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

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-55 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-rose-600/25 transition-all"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Connexion...
              </>
            ) : (
              <>
                <LogIn className="h-4 w-4" />
                Se connecter
              </>
            )}
          </button>
        </form>

        <div className="rounded-2xl border border-white/[0.08] bg-[#0b0d14] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            Pas encore de compte SamaScan VF ?
          </div>
          <p className="text-xs text-slate-400">
            Créez votre compte en 20 secondes et conservez automatiquement tous
            les chapitres déjà lus sur ce navigateur.
          </p>
          <Link
            href="/inscription"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 py-2.5 text-xs font-extrabold text-rose-200 transition-colors"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Créer un compte gratuitement
          </Link>
        </div>
      </div>
    </div>
  );
}
