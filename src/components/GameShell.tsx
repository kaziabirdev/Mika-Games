import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CategoryIcon, CategoryMedallion, Check, ChevronRight, Heart, Keyboard, Loader2, Maximize, Minimize, Play, Share2, Star } from './icons';
import { categoryBySlug, gamesInCategory, type GameMeta } from '../registry/games';
import { getRating, recordRecent, setRating, useFavorites } from '../lib/game';
import { gameIconUrl } from '../lib/icons';
import { useTilt } from '../lib/tilt';

export function GameCard({ game }: { game: GameMeta }) {
  const { favs, toggle } = useFavorites();
  const fav = favs.includes(game.slug);
  const tilt = useTilt<HTMLElement>(4);
  const catName = categoryBySlug(game.category)?.name;
  return (
    <article
      ref={tilt.ref}
      onPointerMove={tilt.onPointerMove}
      onPointerLeave={tilt.onPointerLeave}
      className="tilt-card glass-card group relative overflow-hidden rounded-2xl"
    >
      <Link to={`/game/${game.slug}`} className="block" aria-label={`Play ${game.name}`}>
        <div className={`relative grid h-36 place-items-center overflow-hidden bg-gradient-to-br ${game.gradient}`}>
          {/* Subtle atmospheric sheen + dark scrim for crisp glass contrast */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_28%_22%,rgba(255,255,255,0.32),transparent_56%)]" aria-hidden="true" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/35 to-transparent" aria-hidden="true" />
          <img
            src={gameIconUrl(game.slug)}
            alt=""
            loading="lazy"
            decoding="async"
            width={112}
            height={112}
            className="relative z-10 h-28 w-28 drop-shadow-[0_12px_20px_rgba(0,0,0,0.28)] transition duration-300 group-hover:-translate-y-0.5 group-hover:scale-105"
          />
          {catName && (
            <span className="font-mono-label absolute left-3 top-3 z-10 rounded-full border border-white/25 bg-black/28 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
              {catName}
            </span>
          )}
          <span className="absolute bottom-2.5 right-3 z-10 inline-flex items-center gap-1 rounded-full border border-white/25 bg-black/35 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur-md transition group-hover:bg-black/55">
            <Play size={11} /> Play
          </span>
        </div>
        <div className="p-4">
          <h3 className="font-display text-base font-bold tracking-tight transition group-hover:text-violet-700 dark:group-hover:text-violet-300">{game.name}</h3>
          <p className="mt-1 line-clamp-2 text-sm opacity-65">{game.description}</p>
          <p className="mt-3 flex items-center gap-1.5 border-t border-black/5 pt-2.5 text-[11px] font-medium text-neutral-600 dark:border-white/10 dark:text-neutral-400">
            <Keyboard size={13} className="shrink-0 text-violet-500 dark:text-violet-400" />
            <span className="truncate">{game.controls}</span>
          </p>
        </div>
      </Link>
      <div className="tilt-glare" aria-hidden="true" />
      <button
        type="button"
        onClick={() => toggle(game.slug)}
        aria-label={fav ? `Remove ${game.name} from favorites` : `Add ${game.name} to favorites`}
        className="absolute right-2.5 top-2.5 z-20 rounded-full border border-white/20 bg-black/28 p-2 text-white backdrop-blur-md transition hover:scale-105 hover:bg-black/50"
      >
        <Heart size={15} className={fav ? 'fill-pink-500 text-pink-500' : ''} />
      </button>
    </article>
  );
}

export function Hud({ items, children }: { items: [string, string | number][]; children?: ReactNode }) {
  return (
    <div className="game-hud mb-2.5 flex flex-wrap items-center gap-1.5 sm:mb-3 sm:gap-2">
      {items.map(([label, value]) => (
        <span key={label} className="game-hud-pill rounded-full border border-violet-200/70 bg-violet-100/80 px-2.5 py-1 text-xs font-bold text-violet-800 backdrop-blur-sm dark:border-violet-400/20 dark:bg-violet-900/45 dark:text-violet-200 sm:px-3 sm:py-1 sm:text-[13px]" data-hud={label}>
          {label}: {value}
        </span>
      ))}
      <span className="game-hud-actions ml-auto flex flex-wrap items-center gap-1.5 sm:gap-2">{children}</span>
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
    <div className="game-page-root">
      <div className="game-chrome">
        <nav className="game-hide-short mb-1 flex flex-wrap items-center gap-1 text-xs leading-none opacity-70" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-violet-600">Home</Link><ChevronRight size={12} />
          {cat && <><Link to={`/category/${cat.slug}`} className="hover:text-violet-600">{cat.name}</Link><ChevronRight size={12} /></>}
          <span className="truncate font-semibold opacity-100">{game.name}</span>
        </nav>

        <div className="game-toolbar flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <div className="flex min-w-0 items-center gap-2">
            <img src={gameIconUrl(game.slug)} alt="" width={36} height={36} className="h-8 w-8 shrink-0 drop-shadow-sm sm:h-9 sm:w-9" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-display truncate text-lg font-black leading-tight tracking-tight sm:text-2xl">
                  {game.name}
                </h1>
                <span className="game-hide-short hidden shrink-0 items-center gap-1 rounded-full border border-black/8 bg-white/70 px-2 py-0.5 text-[11px] font-semibold backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.06] md:inline-flex">
                  <Keyboard size={12} /> {game.controls}
                </span>
              </div>
              <p className="game-hide-short line-clamp-1 max-w-xl text-xs leading-tight opacity-65">{game.description}</p>
            </div>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-0.5 text-xs font-semibold" aria-label="Your rating">
              <span className="game-hide-short mr-1 hidden sm:inline">Your rating:</span>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" aria-label={`Rate ${n} stars`} onClick={() => { setRating(game.slug, n); setRatingState(n); }} className="p-0.5">
                  <Star size={16} className={n <= rating ? 'fill-amber-400 text-amber-400' : 'text-neutral-300 dark:text-neutral-600'} />
                </button>
              ))}
            </span>
            <button type="button" className="btn-secondary !px-2.5 !py-1.5 !text-xs" onClick={share}>{copied ? <Check size={14} /> : <Share2 size={14} />} <span className="hidden sm:inline">{copied ? 'Link copied' : 'Share'}</span></button>
            <button type="button" className="btn-secondary !px-2.5 !py-1.5 !text-xs" onClick={toggleFs} aria-pressed={fs}>{fs ? <Minimize size={14} /> : <Maximize size={14} />} <span className="hidden sm:inline">{fs ? 'Exit fullscreen' : 'Fullscreen'}</span></button>
          </div>
        </div>
        <p className="game-hide-short mt-1 inline-flex items-center gap-1 rounded-full border border-black/8 bg-white/70 px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.06] md:hidden"><Keyboard size={12} /> {game.controls}</p>
      </div>

      <div className="panel game-panel mt-2" ref={panelRef}>
        {fs && (
          <div className="mb-3 flex w-full items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 font-black">
              <span className={`inline-grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-gradient-to-br ${game.gradient} text-white`} aria-hidden><CategoryIcon name={cat?.icon ?? 'sports_esports'} size={16} /></span>
              {game.name}
            </span>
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
        <section className="mt-10">
          <div className="mb-4 flex items-center gap-3 border-b border-black/8 pb-3 dark:border-white/10">
            {cat && <CategoryMedallion icon={cat.icon} gradient={cat.gradient} size="xs" />}
            <h2 className="font-display text-xl font-black tracking-tight">More {cat?.name} <span className="font-editorial-serif font-normal text-violet-600 dark:text-violet-400">games</span></h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{related.map((g) => <GameCard key={g.slug} game={g} />)}</div>
        </section>
      )}
    </div>
  );
}
