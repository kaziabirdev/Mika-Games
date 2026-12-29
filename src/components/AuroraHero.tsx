import { Link } from 'react-router-dom';
import { ArrowRight, CategoryIcon, Search, Sparkles } from './icons';
import { CATEGORIES, GAMES, gamesInCategory } from '../registry/games';
import { HeroShader } from './HeroScene';

export interface AuroraHeroProps {
  q: string;
  setQ: (v: string) => void;
  onSearchEnter: () => void;
}

export function AuroraHero({ q, setQ, onSearchEnter }: AuroraHeroProps) {
  return (
    <section
      data-aurora-hero
      className="relative -mt-[var(--header-h)] flex min-h-[100svh] w-full flex-col justify-center overflow-hidden border-b border-black/10 text-neutral-950 dark:border-white/10 dark:text-white"
    >
      {/* Full-bleed WebGL aurora ribbon shader with CSS fallback */}
      <HeroShader className="absolute inset-0" />

      {/* Subtle atmospheric grain overlay */}
      <div className="hero-grain pointer-events-none absolute inset-0 z-[1]" aria-hidden="true" />

      {/* Bottom horizon blend into page canvas */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-24 bg-gradient-to-t from-[var(--surface-page)] via-[var(--surface-page)]/45 to-transparent sm:h-28"
        aria-hidden="true"
      />

      {/* Editorial hero foreground — fully visible and interactive at scroll 0 */}
      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 pb-14 pt-[calc(var(--header-h)+2.25rem)] sm:px-6 sm:pb-20 sm:pt-[calc(var(--header-h)+3.25rem)]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="glass-hero-pill font-mono-label inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1 text-[10px] font-semibold text-neutral-900 dark:text-white/90 sm:px-3.5 sm:py-1.5 sm:text-[11px]">
            <Sparkles size={12} className="shrink-0 text-violet-600 dark:text-cyan-300" />
            <span>MIDNIGHT ARCADE EDITION · ZERO ADS</span>
          </span>
        </div>

        <h1 className="mt-4 max-w-5xl select-text sm:mt-6">
          <span className="font-display block text-[clamp(3rem,10vw,7.5rem)] font-black leading-[0.84] tracking-[-0.05em] text-neutral-950 dark:text-white">
            MIKA
          </span>
          <span className="font-display text-stroke-hero block text-[clamp(3rem,10vw,7.5rem)] font-black leading-[0.86] tracking-[-0.05em]">
            GAMES
          </span>
          <span className="font-display mt-3 block max-w-2xl text-[clamp(1.05rem,2.2vw,1.75rem)] font-bold leading-snug tracking-tight text-neutral-900 dark:text-white/92 sm:mt-5">
            Play free games,{' '}
            <em className="font-editorial-serif bg-gradient-to-r from-violet-700 via-fuchsia-600 to-cyan-600 bg-clip-text text-[1.15em] font-normal text-transparent dark:from-cyan-300 dark:via-violet-300 dark:to-pink-300">
              instantly
            </em>{' '}
            in your browser.
          </span>
        </h1>

        <div className="font-mono-label mt-4 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[10px] font-semibold text-neutral-900/90 dark:text-white/80 sm:mt-6 sm:gap-x-5 sm:text-xs">
          <span>{GAMES.length} GAMES</span>
          <span className="h-1 w-1 rounded-full bg-violet-600 dark:bg-cyan-400" aria-hidden="true" />
          <span>{CATEGORIES.length} WORLDS</span>
          <span className="h-1 w-1 rounded-full bg-fuchsia-600 dark:bg-pink-400" aria-hidden="true" />
          <span>0 DOWNLOADS</span>
        </div>

        <div className="mt-5 flex max-w-2xl flex-col gap-2.5 sm:mt-7 sm:flex-row sm:items-center sm:gap-3">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-neutral-600 dark:text-white/65"
              size={18}
            />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSearchEnter();
              }}
              placeholder={`Search ${GAMES.length} games…`}
              aria-label="Search games"
              className="w-full rounded-full border border-neutral-900/15 bg-white/88 py-2.5 pl-11 pr-4 text-sm font-medium text-neutral-950 shadow-[0_12px_32px_-12px_rgba(15,10,30,0.22)] outline-none backdrop-blur-xl transition placeholder:text-neutral-500 focus:border-violet-500 focus:ring-4 focus:ring-violet-500/25 dark:border-white/20 dark:bg-white/[0.11] dark:text-white dark:shadow-[0_14px_34px_-12px_rgba(0,0,0,0.65)] dark:placeholder:text-white/55 dark:focus:border-cyan-300/70 dark:focus:ring-violet-400/30 sm:py-3.5"
            />
          </div>
          <a
            href="#games"
            className="btn-aurora shrink-0 whitespace-nowrap !px-6 !py-2.5 text-sm font-bold sm:!py-3.5"
          >
            Start playing <ArrowRight size={16} />
          </a>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5 sm:mt-6 sm:gap-2" aria-label="Quick category links">
          {CATEGORIES.map((c) => (
            <Link
              key={c.slug}
              to={`/category/${c.slug}`}
              className="glass-hero-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold text-neutral-900 transition hover:-translate-y-0.5 dark:text-white/90 sm:px-3.5 sm:py-1.5 sm:text-xs"
            >
              <CategoryIcon name={c.icon} size={13} className="text-violet-600 dark:text-cyan-300" />
              {c.name}
              <span className="font-mono-label ml-0.5 text-[10px] opacity-60">
                {gamesInCategory(c.slug).length}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Scroll hint bottom-right on desktop */}
      <div
        className="pointer-events-none absolute bottom-6 right-6 z-10 hidden items-center gap-2.5 text-neutral-700/80 dark:text-white/65 lg:flex"
        aria-hidden="true"
      >
        <span className="font-mono-label text-[10px]">Scroll to explore</span>
        <span className="inline-block h-px w-10 bg-current opacity-60" />
      </div>
    </section>
  );
}

export default AuroraHero;
