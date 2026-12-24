import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronRight, Heart, Keyboard, Loader2, Maximize, Minimize, Share2, Star } from 'lucide-react';
import { categoryBySlug, gamesInCategory, type GameMeta } from '../registry/games';
import { getRating, recordRecent, setRating, useFavorites } from '../lib/game';

export function GameCard({ game }: { game: GameMeta }) {
  const { favs, toggle } = useFavorites();
  const fav = favs.includes(game.slug);
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
      <Link to={`/game/${game.slug}`} className="block" aria-label={`Play ${game.name}`}>
        <div className={`relative grid h-32 place-items-center bg-gradient-to-br ${game.gradient}`}>
          <span className="text-6xl drop-shadow-lg transition group-hover:scale-110" aria-hidden>{game.emoji}</span>
          <span className="absolute bottom-2 right-3 rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-bold text-white">▶ Play free</span>
        </div>
        <div className="p-4">
          <h3 className="font-bold">{game.name}</h3>
          <p className="mt-1 line-clamp-2 text-sm opacity-65">{game.description}</p>
          <p className="mt-2 text-xs font-medium text-violet-600 dark:text-violet-400">{categoryBySlug(game.category)?.name} · {game.controls}</p>
        </div>
      </Link>
      <button type="button" onClick={() => toggle(game.slug)} aria-label={fav ? `Remove ${game.name} from favorites` : `Add ${game.name} to favorites`}
        className="absolute right-2 top-2 rounded-full bg-black/30 p-2 text-white transition hover:bg-black/50">
        <Heart size={16} className={fav ? 'fill-pink-500 text-pink-500' : ''} />
      </button>
    </div>
  );
}

export function Hud({ items, children }: { items: [string, string | number][]; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      {items.map(([label, value]) => (
        <span key={label} className="rounded-full bg-violet-100 px-3.5 py-1.5 text-sm font-bold text-violet-800 dark:bg-violet-900/50 dark:text-violet-200" data-hud={label}>
          {label}: {value}
        </span>
      ))}
      <span className="ml-auto flex flex-wrap gap-2">{children}</span>
    </div>
  );
}

export default function GameShell({ game }: { game: GameMeta }) {
  const cat = categoryBySlug(game.category);
  const panelRef = useRef<HTMLDivElement>(null);
  const [rating, setRatingState] = useState(() => getRating(game.slug));
  const [copied, setCopied] = useState(false);
  const [fs, setFs] = useState(false);
  useEffect(() => { recordRecent(game.slug); setRatingState(getRating(game.slug)); }, [game.slug]);
  useEffect(() => {
    const h = () => setFs(document.fullscreenElement === panelRef.current);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  }, []);
  const toggleFs = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else panelRef.current?.requestFullscreen?.().catch(() => {});
  };
  const share = async () => {
    const url = `https://kaziabirdev.github.io/Mika-Games/game/${game.slug}/`;
    try {
      if (navigator.share) await navigator.share({ title: `${game.name} — Mika Games`, text: game.description, url });
      else { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { /* user cancelled */ }
  };
  const related = gamesInCategory(game.category).filter((g) => g.slug !== game.slug);
  const Comp = game.component;
  return (
    <div>
      <nav className="mb-3 flex flex-wrap items-center gap-1 text-sm opacity-70" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-violet-600">Home</Link><ChevronRight size={14} />
        {cat && <><Link to={`/category/${cat.slug}`} className="hover:text-violet-600">{cat.name}</Link><ChevronRight size={14} /></>}
        <span className="font-semibold opacity-100">{game.name}</span>
      </nav>
      <h1 className="text-3xl font-black">{game.emoji} {game.name}</h1>
      <p className="mt-1 max-w-2xl opacity-70">{game.description}</p>
      <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold dark:bg-neutral-800"><Keyboard size={14} /> {game.controls}</p>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-sm font-semibold" aria-label="Your rating">
          Your rating:
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`Rate ${n} stars`} onClick={() => { setRating(game.slug, n); setRatingState(n); }} className="p-0.5">
              <Star size={20} className={n <= rating ? 'fill-amber-400 text-amber-400' : 'text-neutral-300 dark:text-neutral-600'} />
            </button>
          ))}
        </span>
        <span className="ml-auto flex gap-2">
          <button type="button" className="btn-secondary !px-4 !py-2" onClick={share}>{copied ? <Check size={15} /> : <Share2 size={15} />} {copied ? 'Link copied' : 'Share'}</button>
          <button type="button" className="btn-secondary !px-4 !py-2" onClick={toggleFs} aria-pressed={fs}>{fs ? <Minimize size={15} /> : <Maximize size={15} />} {fs ? 'Exit fullscreen' : 'Fullscreen'}</button>
        </span>
      </div>
      <div className="panel game-panel mt-4 bg-white dark:bg-neutral-900" ref={panelRef}>
        {fs && (
          <div className="mb-3 flex w-full items-center justify-between gap-2">
            <span className="font-black">{game.emoji} {game.name}</span>
            <button type="button" className="btn-secondary !px-4 !py-2" onClick={toggleFs}><Minimize size={15} /> Exit fullscreen</button>
          </div>
        )}
        <Suspense fallback={<div className="grid h-64 place-items-center"><Loader2 className="animate-spin text-violet-500" size={32} aria-label="Loading game" /></div>}>
          <Comp />
        </Suspense>
      </div>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <section className="panel">
          <h2 className="mb-2 font-bold">How to play</h2>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm opacity-80">{game.howTo.map((s) => <li key={s}>{s}</li>)}</ol>
        </section>
        <section className="panel">
          <h2 className="mb-2 font-bold">Good to know</h2>
          <ul className="list-disc space-y-1.5 pl-5 text-sm opacity-80">
            <li>Runs 100% in your browser — no downloads, no sign-up, no ads.</li>
            <li>Your high score is saved on this device only.</li>
            <li>Works with keyboard, mouse and touch.</li>
          </ul>
        </section>
      </div>

      {related.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-xl font-black">More {cat?.name} games</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{related.map((g) => <GameCard key={g.slug} game={g} />)}</div>
        </section>
      )}
    </div>
  );
}
