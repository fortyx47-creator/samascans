import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center justify-center px-4 py-28 text-center space-y-5">
      <span className="rounded-full border border-rose-500/30 bg-rose-500/15 px-3 py-1 font-mono text-xs font-bold text-rose-400">
        ERREUR 404 • PAGE INTROUVABLE
      </span>
      <h1 className="font-display text-3xl sm:text-4xl font-black text-white">
        Ce parchemin n&apos;est pas encore dans le catalogue
      </h1>
      <p className="text-sm text-slate-400 leading-relaxed">
        Si vous cherchiez un manga spécifique, vous pouvez l&apos;importer en un
        clic depuis Anime-Sama, SushiScan ou Scantrad VF !
      </p>
      <div className="flex flex-wrap justify-center gap-3 pt-2">
        <Link
          href="/"
          className="rounded-xl bg-rose-600 hover:bg-rose-500 px-5 py-3 text-sm font-bold text-white transition-colors"
        >
          Retour à l&apos;Accueil
        </Link>
        <Link
          href="/catalogue?import=1"
          className="rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-5 py-3 text-sm font-bold text-slate-200 transition-colors"
        >
          Importer un Manga VF
        </Link>
      </div>
    </div>
  );
}
