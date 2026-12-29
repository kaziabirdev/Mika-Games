import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  AtSign,
  CategoryIcon,
  CategoryMedallion,
  Code2,
  Gamepad2,
  Mail,
  MessageCircle,
  Play,
  ShieldCheck,
  Sparkles,
  Trophy,
  Wrench,
  Zap,
} from '../components/icons';
import {
  CATEGORIES,
  GAMES,
  categoryBySlug,
  gameBySlug,
  gamesInCategory,
  type Category as CategoryMeta,
  type GameMeta,
} from '../registry/games';
import GameShell, { GameCard } from '../components/GameShell';
import AuroraHero from '../components/AuroraHero';
import { PageShell } from '../components/Layout';
import { getRecent, useFavorites } from '../lib/game';
import { gameIconUrl } from '../lib/icons';
import { useTilt } from '../lib/tilt';

function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const els = Array.from(root.querySelectorAll<HTMLElement>('.reveal'));
    if (els.length === 0) return;

    const vh = window.innerHeight || document.documentElement.clientHeight;
    const toObserve: HTMLElement[] = [];
    for (const el of els) {
      const rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.98 && rect.bottom > 0) {
        el.classList.add('reveal-in');
        continue;
      }
      el.classList.add('reveal-init');
      toObserve.push(el);
    }
    if (toObserve.length === 0) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('reveal-in');
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.01, rootMargin: '0px 0px 40px 0px' },
    );
    for (const el of toObserve) io.observe(el);
    // Safety sweep in case a fast programmatic scroll settles between observer ticks
    const onScroll = () => {
      const h = window.innerHeight || document.documentElement.clientHeight;
      for (const el of toObserve) {
        if (el.classList.contains('reveal-in')) continue;
        const r = el.getBoundingClientRect();
        if (r.top < h * 1.02 && r.bottom > -20) {
          el.classList.add('reveal-in');
          io.unobserve(el);
        }
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  return ref;
}

function EditorialSectionHeader({
  index,
  eyebrow,
  title,
  accent,
  meta,
}: {
  index: string;
  eyebrow: string;
  title: string;
  accent?: string;
  meta?: string;
}) {
  return (
    <div className="reveal flex flex-wrap items-end justify-between gap-4 border-b border-black/10 pb-4 dark:border-white/10">
      <div>
        <p className="font-mono-label flex items-center gap-2.5 text-[11px] text-violet-700 dark:text-violet-300">
          <span className="inline-block h-px w-6 bg-current opacity-60" aria-hidden="true" />
          <span>{index} / {eyebrow}</span>
        </p>
        <h2 className="font-display mt-2 text-3xl font-black leading-[0.98] tracking-tight sm:text-4xl">
          {title}{' '}
          {accent && (
            <span className="font-editorial-serif font-normal text-violet-600 dark:text-violet-300">
              {accent}
            </span>
          )}
        </h2>
      </div>
      {meta && (
        <span className="font-mono-label text-[11px] opacity-55">{meta}</span>
      )}
    </div>
  );
}

const FEATURED_SLUGS = [
  'snake',
  'game-2048',
  'chess',
  'breakout',
  'sudoku',
  'asteroid-blaster',
  'block-stack',
  'solitaire',
  'flappy',
  'space-shooter',
];

function MarqueeStrip() {
  const items = [
    `${GAMES.length} FREE GAMES`,
    'INSTANT PLAY',
    'ZERO DOWNLOADS',
    'SNAKE & 2048',
    'CHESS & SUDOKU',
    '6 CURATED WORLDS',
    'NO SIGN-UP',
    'NO ADS',
    'LOCAL HIGH SCORES',
    'TOUCH & KEYBOARD',
  ];
  const track = (keyPrefix: string) =>
    items.map((label, i) => (
      <span key={`${keyPrefix}-${i}`} className="inline-flex shrink-0 items-center gap-6 px-4">
        <span className="font-mono-label text-xs font-semibold text-neutral-800 dark:text-white/80">
          {label}
        </span>
        <Sparkles size={12} className="shrink-0 text-violet-500 dark:text-cyan-400" aria-hidden />
      </span>
    ));

  return (
    <div
      className="marquee-wrap relative w-full overflow-hidden border-y border-black/8 bg-white/55 py-3.5 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.03]"
      aria-label="Mika Games highlights"
    >
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[var(--surface-page)] to-transparent sm:w-24" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[var(--surface-page)] to-transparent sm:w-24" aria-hidden="true" />
      <div className="marquee-track">
        <div className="flex shrink-0 items-center">{track('a')}</div>
        <div className="flex shrink-0 items-center" aria-hidden="true">{track('b')}</div>
      </div>
    </div>
  );
}

function CategoryCard({ cat, index }: { cat: CategoryMeta; index: number }) {
  const tilt = useTilt<HTMLAnchorElement>(5);
  const num = String(index + 1).padStart(2, '0');
  const count = gamesInCategory(cat.slug).length;
  return (
    <div className="reveal h-full">
      <Link
        ref={tilt.ref}
        onPointerMove={tilt.onPointerMove}
        onPointerLeave={tilt.onPointerLeave}
        to={`/category/${cat.slug}`}
        className="tilt-card glass-card group relative flex h-full flex-col overflow-hidden rounded-3xl"
      >
        <div className={`h-1.5 w-full bg-gradient-to-r ${cat.gradient}`} />
        {/* Oversized subtle backdrop numeral anchored cleanly in bottom-right */}
        <span
          className="font-display pointer-events-none absolute bottom-1.5 right-4 select-none text-7xl font-black leading-none tracking-tighter text-neutral-900/[0.045] transition duration-300 group-hover:text-violet-600/[0.11] dark:text-white/[0.05] dark:group-hover:text-violet-400/[0.14]"
          aria-hidden="true"
        >
          {num}
        </span>
        <div className="relative z-10 flex h-full flex-col p-6">
          <div className="flex items-center justify-between gap-3">
            <CategoryMedallion icon={cat.icon} gradient={cat.gradient} size="md" />
            <span className="font-mono-label rounded-full border border-black/10 bg-black/[0.03] px-2.5 py-1 text-[10px] font-semibold text-neutral-700 dark:border-white/12 dark:bg-white/[0.06] dark:text-neutral-200">
              {num} · {count}
            </span>
          </div>
          <h3 className="font-display mt-5 text-xl font-black tracking-tight transition group-hover:text-violet-700 dark:group-hover:text-violet-300">
            {cat.name}
          </h3>
          <p className="mt-1.5 text-sm leading-relaxed opacity-65">{cat.description}</p>
          <span className="mt-auto inline-flex items-center gap-1.5 pt-5 text-sm font-bold text-violet-700 transition group-hover:gap-2.5 dark:text-violet-300">
            Explore world <ArrowRight size={15} />
          </span>
        </div>
        <div className="tilt-glare" aria-hidden="true" />
      </Link>
    </div>
  );
}

function AllGamesTile() {
  const tilt = useTilt<HTMLAnchorElement>(5);
  return (
    <div className="reveal h-full">
      <a
        ref={tilt.ref}
        onPointerMove={tilt.onPointerMove}
        onPointerLeave={tilt.onPointerLeave}
        href="#games"
        className="tilt-card group relative flex h-full flex-col justify-between overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-fuchsia-600 via-violet-600 to-cyan-600 p-6 text-white shadow-[0_18px_42px_-16px_rgba(124,58,237,0.55)] transition duration-300 hover:-translate-y-0.5 hover:brightness-110"
      >
        <div className="pointer-events-none absolute -right-8 -top-8 h-36 w-36 rounded-full bg-white/15 blur-2xl" aria-hidden="true" />
        <div className="relative z-10 flex items-center justify-between">
          <span className="inline-grid h-11 w-11 place-items-center rounded-xl border border-white/25 bg-white/15 backdrop-blur-md">
            <Gamepad2 size={24} />
          </span>
          <span className="font-mono-label rounded-full border border-white/25 bg-white/15 px-2.5 py-1 text-[10px]">
            ALL
          </span>
        </div>
        <div className="relative z-10 mt-6">
          <p className="font-display text-2xl font-black leading-tight tracking-tight">
            All {GAMES.length} <span className="font-editorial-serif font-normal">games</span>
          </p>
          <p className="mt-1.5 text-sm text-white/85">Every arcade hit, puzzle & classic in one instant archive.</p>
          <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold transition group-hover:gap-2.5">
            Start playing <ArrowRight size={15} />
          </span>
        </div>
        <div className="tilt-glare" aria-hidden="true" />
      </a>
    </div>
  );
}

function FeaturedCard({ game, index }: { game: GameMeta; index: number }) {
  const tilt = useTilt<HTMLAnchorElement>(4);
  const num = String(index + 1).padStart(2, '0');
  const cat = categoryBySlug(game.category);
  return (
    <Link
      ref={tilt.ref}
      onPointerMove={tilt.onPointerMove}
      onPointerLeave={tilt.onPointerLeave}
      to={`/game/${game.slug}`}
      aria-label={`Open featured game: ${game.name}`}
      className="tilt-card glass-card group relative flex w-[16.5rem] shrink-0 snap-start flex-col overflow-hidden rounded-3xl sm:w-[18.5rem]"
    >
      <div className={`relative grid h-40 place-items-center overflow-hidden bg-gradient-to-br ${game.gradient}`}>
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.34),transparent_58%)]" aria-hidden="true" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/40 to-transparent" aria-hidden="true" />
        <span className="font-mono-label absolute left-3.5 top-3.5 z-10 rounded-full border border-white/25 bg-black/30 px-2.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-md">
          {num}
        </span>
        <img
          src={gameIconUrl(game.slug)}
          alt=""
          loading={index < 5 ? 'eager' : 'lazy'}
          decoding={index < 5 ? 'sync' : 'async'}
          width={112}
          height={112}
          className="relative z-10 h-28 w-28 drop-shadow-[0_14px_24px_rgba(0,0,0,0.34)] transition duration-300 group-hover:-translate-y-1 group-hover:scale-105"
        />
      </div>
      <div className="flex flex-1 flex-col p-5">
        <span className="font-mono-label text-[10px] text-violet-600 dark:text-violet-300">
          {cat?.name ?? game.category}
        </span>
        <h3 className="font-display mt-1 text-lg font-black tracking-tight transition group-hover:text-violet-700 dark:group-hover:text-violet-300">
          {game.name}
        </h3>
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed opacity-65">{game.description}</p>
        <span className="mt-auto inline-flex items-center gap-1.5 pt-3.5 text-xs font-bold text-neutral-900 dark:text-white">
          <Play size={12} className="text-violet-600 dark:text-cyan-400" /> Launch now
          <ArrowRight size={13} className="ml-auto opacity-50 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
        </span>
      </div>
      <div className="tilt-glare" aria-hidden="true" />
    </Link>
  );
}

const PAGE_SIZE = 60;

function IncrementalGameGrid({ games, resetKey, className = 'mt-5' }: { games: GameMeta[]; resetKey: string; className?: string }) {
  const [count, setCount] = useState(PAGE_SIZE);

  useEffect(() => { setCount(PAGE_SIZE); }, [resetKey]);

  const visible = games.slice(0, count);
  const hasMore = visible.length < games.length;

  return (
    <div className={className}>
      <p className="font-mono-label mb-4 text-[11px] opacity-60">Showing {visible.length} of {games.length} games</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((g) => <GameCard key={g.slug} game={g} />)}
      </div>
      {hasMore && (
        <div className="mt-8 flex scroll-mt-24 justify-center">
          <button type="button" onClick={() => setCount((c) => Math.min(c + PAGE_SIZE, games.length))} className="btn-secondary">
            Show more games
          </button>
        </div>
      )}
    </div>
  );
}

function FeatureBento() {
  const cards = [
    {
      title: `${GAMES.length} free games`,
      copy: 'Action, puzzle, board, retro, sports, and shooters — every classic and arcade hit together in one instant archive.',
      Icon: Gamepad2,
      tint: 'bento-violet',
      iconCls: 'text-violet-700 bg-violet-500/12 border-violet-500/20 dark:text-violet-300 dark:bg-violet-400/14 dark:border-violet-400/25',
      span: 'sm:col-span-2 lg:col-span-2',
    },
    {
      title: 'Zero downloads',
      copy: 'Launch straight in your browser tab with instant play. Built for both touch and keyboard controls.',
      Icon: Zap,
      tint: 'bento-cyan',
      iconCls: 'text-cyan-700 bg-cyan-500/12 border-cyan-500/20 dark:text-cyan-300 dark:bg-cyan-400/14 dark:border-cyan-400/25',
      span: '',
    },
    {
      title: 'No ads · No sign-up',
      copy: 'No accounts, no ads, and no tracking of your play. Pick a game and start right away.',
      Icon: ShieldCheck,
      tint: 'bento-emerald',
      iconCls: 'text-emerald-700 bg-emerald-500/12 border-emerald-500/20 dark:text-emerald-300 dark:bg-emerald-400/14 dark:border-emerald-400/25',
      span: '',
    },
    {
      title: 'Local high scores',
      copy: 'Your high scores, favorites, and preferences stay only on your device inside browser local storage.',
      Icon: Trophy,
      tint: 'bento-slate',
      iconCls: 'text-neutral-800 bg-neutral-900/[0.06] border-neutral-900/12 dark:text-neutral-200 dark:bg-white/[0.08] dark:border-white/15',
      span: 'sm:col-span-2 lg:col-span-2',
    },
  ];

  return (
    <section className="mb-12" aria-label="Key features">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ title, copy, Icon, tint, iconCls, span }) => (
          <div
            key={title}
            className={`bento-card ${tint} reveal flex flex-col gap-3.5 rounded-3xl p-5 sm:px-6 sm:py-5 ${span}`}
          >
            <span className={`inline-grid h-10 w-10 place-items-center rounded-xl border ${iconCls}`} aria-hidden="true">
              <Icon size={20} />
            </span>
            <div>
              <h3 className="font-display text-xl font-bold tracking-tight text-neutral-950 dark:text-white sm:text-[1.4rem]">
                {title}
              </h3>
              <p className="mt-1.5 max-w-lg text-sm leading-relaxed text-neutral-700 dark:text-white/65">
                {copy}
              </p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function Home() {
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [cat, setCat] = useState('all');
  const { favs } = useFavorites();
  const revealRef = useReveal();

  const filtered = useMemo(() => GAMES.filter((g) =>
    (cat === 'all' || g.category === cat) &&
    `${g.name} ${g.description}`.toLowerCase().includes(q.trim().toLowerCase())), [q, cat]);

  const featuredGames = useMemo(
    () => FEATURED_SLUGS.map((slug) => GAMES.find((g) => g.slug === slug)).filter(Boolean) as GameMeta[],
    [],
  );

  const favGames = GAMES.filter((g) => favs.includes(g.slug));
  const recentGames = getRecent().map((s) => GAMES.find((g) => g.slug === s)).filter(Boolean) as typeof GAMES;

  const jumpToGames = () => {
    document.getElementById('games')?.scrollIntoView({
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  return (
    <div ref={revealRef} className="overflow-x-clip">
      {/* MIDNIGHT ARCADE EDITORIAL AURORA HERO */}
      <AuroraHero q={q} setQ={setQ} onSearchEnter={jumpToGames} />

      {/* MARQUEE STRIP */}
      <MarqueeStrip />

      {/* MAIN CONTENT CONTAINER */}
      <div className="mx-auto w-full max-w-6xl px-4 pb-10 pt-14 sm:px-6 sm:pt-16">
        {/* FEATURE BENTO ROW */}
        <FeatureBento />

        {/* 01 / WORLDS — Glass editorial category cards numbered 01-06 */}
        <section className="scroll-mt-24" id="categories">
          <EditorialSectionHeader
            index="01"
            eyebrow="Worlds"
            title="Pick your"
            accent="realm"
            meta={`${CATEGORIES.length} COLLECTIONS · ${GAMES.length} TITLES`}
          />
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CATEGORIES.map((c, idx) => <CategoryCard key={c.slug} cat={c} index={idx} />)}
            <AllGamesTile />
          </div>
        </section>

        {/* 02 / FEATURED RAIL */}
        <section className="mt-16 scroll-mt-24" id="featured">
          <EditorialSectionHeader
            index="02"
            eyebrow="Featured"
            title="Curated"
            accent="highlights"
            meta="SWIPE / SCROLL HORIZONTALLY →"
          />
          <div className="rail-scroll -mx-4 mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 pt-1 sm:-mx-6 sm:px-6">
            {featuredGames.map((g, i) => (
              <FeaturedCard key={g.slug} game={g} index={i} />
            ))}
          </div>
        </section>

        {recentGames.length > 0 && (
          <section className="mt-16">
            <EditorialSectionHeader
              index="RC"
              eyebrow="Recent"
              title="Continue"
              accent="playing"
              meta={`${recentGames.length} RECENT`}
            />
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {recentGames.map((g) => <GameCard key={g.slug} game={g} />)}
            </div>
          </section>
        )}

        {favGames.length > 0 && (
          <section className="mt-16">
            <EditorialSectionHeader
              index="FV"
              eyebrow="Saved"
              title="Your"
              accent="favorites"
              meta={`${favGames.length} FAVORITED`}
            />
            <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {favGames.map((g) => <GameCard key={g.slug} game={g} />)}
            </div>
          </section>
        )}

        {/* 03 / ARCHIVE — Full filterable incremental grid */}
        <section className="mt-16 scroll-mt-24" id="games">
          <EditorialSectionHeader
            index="03"
            eyebrow="Archive"
            title="All"
            accent="games"
            meta={`${filtered.length} MATCHING`}
          />
          <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
            <button
              type="button"
              onClick={() => setCat('all')}
              aria-pressed={cat === 'all'}
              className={`chip ${cat === 'all' ? 'chip-active' : ''}`}
            >
              All ({GAMES.length})
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.slug}
                type="button"
                onClick={() => setCat(c.slug)}
                aria-pressed={cat === c.slug}
                className={`chip ${cat === c.slug ? 'chip-active' : ''}`}
              >
                <CategoryIcon name={c.icon} size={15} /> {c.name} ({gamesInCategory(c.slug).length})
              </button>
            ))}
          </div>
          {filtered.length > 0
            ? <IncrementalGameGrid games={filtered} resetKey={`${cat}|${q.trim().toLowerCase()}`} />
            : (
              <div className="panel mt-6 py-12 text-center">
                <p className="opacity-70">No games match “{q}”. Try another search.</p>
                <button type="button" onClick={() => { setQ(''); setCat('all'); }} className="btn-secondary mt-4">
                  Reset filters
                </button>
              </div>
            )}
        </section>

        {/* Privacy editorial banner */}
        <section className="glass-card reveal mt-16 flex flex-wrap items-center gap-5 overflow-hidden rounded-3xl p-6 sm:p-8">
          <span className="inline-grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-lg">
            <ShieldCheck size={28} />
          </span>
          <div className="min-w-56 flex-1">
            <p className="font-mono-label text-[10px] text-emerald-700 dark:text-emerald-300">Privacy first</p>
            <h2 className="font-display mt-1 text-xl font-black tracking-tight">Private by design</h2>
            <p className="mt-1 text-sm opacity-70">
              Every game runs 100% in your browser. No accounts, no ads, no tracking of your play — high scores never leave your device.
            </p>
          </div>
          <a
            href="https://kaziabirdev.github.io/Mika-Tools/"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
          >
            <Wrench size={16} /> Try Mika Tools — 600 free tools
          </a>
        </section>
      </div>
    </div>
  );
}

export function CategoryPage() {
  const { slug = '' } = useParams();
  const cat = categoryBySlug(slug);
  if (!cat) return <NotFound />;
  const games = gamesInCategory(slug);
  const catIndex = String(CATEGORIES.findIndex((c) => c.slug === slug) + 1).padStart(2, '0');
  return (
    <div>
      <section className={`relative overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br ${cat.gradient} px-6 py-12 text-white shadow-[0_24px_60px_-24px_rgba(15,10,30,0.45)] sm:px-10`}>
        <div className="pointer-events-none absolute -right-12 -top-12 h-64 w-64 rounded-full bg-white/15 blur-3xl" aria-hidden="true" />
        <span className="font-display pointer-events-none absolute bottom-2 right-6 select-none text-[clamp(4.5rem,14vw,9rem)] font-black leading-none tracking-tighter text-white/15" aria-hidden="true">
          {catIndex}
        </span>
        <div className="relative z-10 max-w-2xl">
          <div className="flex items-center gap-3">
            <span className="inline-grid h-14 w-14 place-items-center rounded-2xl border border-white/25 bg-white/18 text-white backdrop-blur-md" aria-hidden>
              <CategoryIcon name={cat.icon} size={30} />
            </span>
            <span className="font-mono-label rounded-full border border-white/25 bg-black/20 px-3 py-1 text-[10px] backdrop-blur-md">
              WORLD {catIndex} · {games.length} GAMES
            </span>
          </div>
          <h1 className="font-display mt-5 text-[clamp(2.4rem,6vw,4rem)] font-black leading-[0.95] tracking-tight">
            {cat.name} <span className="font-editorial-serif font-normal">games</span>
          </h1>
          <p className="mt-3 text-white/88">{cat.description} {games.length} free games — no downloads, no sign-up.</p>
        </div>
      </section>
      <div className="mt-6 flex flex-wrap gap-2">
        {CATEGORIES.filter((c) => c.slug !== slug).map((c) => (
          <Link key={c.slug} to={`/category/${c.slug}`} className="chip">
            <CategoryIcon name={c.icon} size={15} /> {c.name}
          </Link>
        ))}
      </div>
      <IncrementalGameGrid games={games} resetKey={slug} className="mt-6" />
    </div>
  );
}

export function GamePage() {
  const { slug = '' } = useParams();
  const game = gameBySlug(slug);
  if (!game) return <NotFound />;
  return <GameShell game={game} />;
}

export function NotFound() {
  return (
    <PageShell>
      <div className="panel py-16 text-center">
        <span className="mx-auto inline-grid h-20 w-20 place-items-center rounded-3xl bg-gradient-to-br from-pink-500 to-violet-600 text-white shadow-lg" aria-hidden>
          <Gamepad2 size={44} />
        </span>
        <h1 className="font-display mt-4 text-3xl font-black tracking-tight">Game over — page not found</h1>
        <p className="mt-2 opacity-70">That page does not exist. Pick a game and keep playing.</p>
        <Link to="/" className="btn-primary mt-6">Back to all games</Link>
      </div>
    </PageShell>
  );
}

function Info({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <PageShell>
      <h1 className="font-display text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
      <div className="panel mt-5 space-y-4 leading-relaxed [&_h2]:pt-2 [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_p]:opacity-85">
        {children}
      </div>
    </PageShell>
  );
}

export function About() {
  return <Info title="About Mika Games">
    <p>Mika Games is a free collection of browser games by <strong>Kazi Abir</strong>, creator of Mika AI, LipiVoice Pro, Zerixa and <a className="font-semibold text-violet-600 dark:text-violet-400" href="https://kaziabirdev.github.io/Mika-Tools/" target="_blank" rel="noopener noreferrer">Mika Tools</a> (600 free tools).</p>
    <p>Every game runs 100% in your browser: no downloads, no sign-up, no ads. High scores are saved only on your device.</p>
    <h2>Support the project</h2>
    <p>If you enjoy playing, you can <a className="font-semibold text-violet-600 dark:text-violet-400" href="https://buymeacoffee.com/mika_ai" target="_blank" rel="noopener noreferrer">buy me a coffee</a> — it helps keep the games free for everyone.</p>
    <p>Find Kazi on <a className="font-semibold text-violet-600 dark:text-violet-400" href="https://github.com/kaziabirdev" target="_blank" rel="noopener noreferrer">GitHub</a> and <a className="font-semibold text-violet-600 dark:text-violet-400" href="https://x.com/kazi_abir_labs" target="_blank" rel="noopener noreferrer">X (@kazi_abir_labs)</a>.</p>
  </Info>;
}

export function Contact() {
  const cards = [
    { label: 'Email', value: 'admin@mika-ai.xyz', href: 'mailto:admin@mika-ai.xyz', Icon: Mail, gradient: 'from-violet-500 to-purple-600' },
    { label: 'WhatsApp', value: '+880 1729-728454', href: 'https://wa.me/8801729728454', Icon: MessageCircle, gradient: 'from-emerald-500 to-green-600' },
    { label: 'X (Twitter)', value: '@kazi_abir_labs', href: 'https://x.com/kazi_abir_labs', Icon: AtSign, gradient: 'from-neutral-700 to-neutral-900' },
    { label: 'GitHub', value: 'kaziabirdev', href: 'https://github.com/kaziabirdev', Icon: Code2, gradient: 'from-slate-600 to-slate-800' },
  ];
  return <PageShell>
    <h1 className="font-display text-3xl font-black tracking-tight sm:text-4xl">Contact Us</h1>
    <p className="mt-2 opacity-70">Bug report, game request, or just say hello — pick any channel.</p>
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      {cards.map(({ label, value, href, Icon, gradient }) => (
        <a key={label} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="glass-card flex items-center gap-3.5 rounded-2xl p-5">
          <span className={`inline-grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${gradient} text-white shadow-sm`} aria-hidden><Icon size={22} /></span>
          <span><p className="font-bold">{label}</p><p className="text-violet-600 dark:text-violet-400">{value}</p></span>
        </a>
      ))}
    </div>
  </PageShell>;
}

export function Privacy() {
  return <Info title="Privacy Policy">
    <p>Mika Games is designed to collect as little as possible — ideally nothing.</p>
    <h2>What stays on your device</h2>
    <ul><li>High scores, favorites, theme and sound preferences are stored in your browser's local storage only.</li><li>Gameplay happens entirely in your browser; nothing about your play is uploaded.</li></ul>
    <h2>Accounts and ads</h2>
    <p>There are no accounts and no ads. We do not sell or share personal data.</p>
    <h2>External links</h2>
    <p>Links to Buy Me a Coffee, GitHub, X and WhatsApp open those services, which have their own privacy policies.</p>
    <h2>Contact</h2>
    <p>Questions: <a className="font-semibold text-violet-600 dark:text-violet-400" href="mailto:admin@mika-ai.xyz">admin@mika-ai.xyz</a></p>
  </Info>;
}

export function Terms() {
  return <Info title="Terms of Use">
    <p>Mika Games is provided free of charge, “as is”, for personal entertainment.</p>
    <h2>Fair play</h2>
    <ul><li>Do not attempt to disrupt the site or other players' experience.</li><li>High scores are stored locally and can be reset by clearing browser data.</li></ul>
    <h2>No warranty</h2>
    <p>We work hard to keep every game correct and stable, but we cannot guarantee uninterrupted or error-free play. To the extent permitted by law, we are not liable for losses arising from use of the site.</p>
    <h2>Contact</h2>
    <p><a className="font-semibold text-violet-600 dark:text-violet-400" href="mailto:admin@mika-ai.xyz">admin@mika-ai.xyz</a></p>
  </Info>;
}
