import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import { LiquidGlass, useBrowserDetection } from '@creativoma/liquid-glass';
import { CategoryIcon, CategoryMedallion, ChevronDown, Coffee, Gamepad2, Heart, Home, Menu, Moon, Search, Sun, Trophy, Volume2, VolumeX, X } from './icons';
import { CATEGORIES, GAMES, gamesInCategory } from '../registry/games';
import { setSoundOn, soundOn } from '../lib/game';
import { gameIconUrl } from '../lib/icons';

function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () => {
    const next = !dark; setDark(next);
    document.documentElement.classList.toggle('dark', next);
    try { localStorage.setItem('mika-games:theme', JSON.stringify(next ? 'dark' : 'light')); } catch { /* ignore */ }
  };
  return { dark, toggle };
}

export default function Layout() {
  const { dark, toggle } = useTheme();
  const [menu, setMenu] = useState(false);
  const [cats, setCats] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(typeof document !== 'undefined' && document.fullscreenElement));
  const [q, setQ] = useState('');
  const [sound, setSound] = useState(soundOn());
  const [scrolled, setScrolled] = useState(() => (typeof window !== 'undefined' ? window.scrollY > 24 : false));
  const { prefersReducedTransparency } = useBrowserDetection();
  const navigate = useNavigate();
  const location = useLocation();
  const searchRef = useRef<HTMLInputElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const searchOpenRef = useRef(searchOpen);
  const catsEnterAtRef = useRef(0);
  searchOpenRef.current = searchOpen;

  const isHome = location.pathname === '/';
  const isGame = location.pathname.startsWith('/game/');
  const elevated = scrolled || !isHome;
  const glassDisabled = prefersReducedTransparency;

  // Init Lenis once only when motion is allowed and device has a fine hover pointer
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
    let rafId = 0;
    let scrollRafId = 0;
    let lenisUnsub: (() => void) | undefined;

    const updateScrolled = (y: number) => {
      if (scrollRafId) return;
      scrollRafId = requestAnimationFrame(() => {
        scrollRafId = 0;
        setScrolled(y > 24);
      });
    };

    const destroyLenis = () => {
      if (lenisUnsub) {
        lenisUnsub();
        lenisUnsub = undefined;
      }
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (lenisRef.current) {
        lenisRef.current.destroy();
        lenisRef.current = null;
      }
    };

    const syncLenis = () => {
      const allowed = !reduceMotion.matches && finePointer.matches;
      if (!allowed) {
        destroyLenis();
        return;
      }
      if (lenisRef.current) return;
      const instance = new Lenis({
        lerp: 0.1,
        smoothWheel: true,
        stopInertiaOnNavigate: true,
      });
      lenisRef.current = instance;
      lenisUnsub = instance.on('scroll', ({ scroll }: { scroll: number }) => {
        updateScrolled(scroll);
      });
      if (searchOpenRef.current || document.fullscreenElement) {
        instance.stop();
      }
      const raf = (time: number) => {
        instance.raf(time);
        rafId = requestAnimationFrame(raf);
      };
      rafId = requestAnimationFrame(raf);
    };

    syncLenis();
    reduceMotion.addEventListener?.('change', syncLenis);
    finePointer.addEventListener?.('change', syncLenis);
    return () => {
      reduceMotion.removeEventListener?.('change', syncLenis);
      finePointer.removeEventListener?.('change', syncLenis);
      if (scrollRafId) {
        cancelAnimationFrame(scrollRafId);
        scrollRafId = 0;
      }
      destroyLenis();
    };
  }, []);

  // Passive rAF-throttled scroll fallback (covers touch/reduced-motion/native scroll)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let raf = 0;
    const sync = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = lenisRef.current ? lenisRef.current.scroll : window.scrollY;
        setScrolled(y > 24);
      });
    };
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    return () => {
      window.removeEventListener('scroll', sync);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Track document fullscreen state so Lenis pauses while a game is fullscreen
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Pause Lenis when search modal is open or game is fullscreen
  useEffect(() => {
    const lenis = lenisRef.current;
    if (!lenis) return;
    if (searchOpen || isFullscreen) lenis.stop();
    else lenis.start();
  }, [searchOpen, isFullscreen]);

  // Handle route changes and hash navigation (/#games, /#categories)
  useEffect(() => {
    setMenu(false);
    setCats(false);
    if (location.hash && location.hash.length > 1) {
      const id = decodeURIComponent(location.hash.slice(1));
      const raf = requestAnimationFrame(() => {
        const el = document.getElementById(id);
        if (!el) return;
        const lenis = lenisRef.current;
        if (lenis) {
          lenis.resize();
          lenis.scrollTo(el, { offset: -80 });
        } else {
          const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
          el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
        }
      });
      return () => cancelAnimationFrame(raf);
    }
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate: true, force: true });
    } else {
      window.scrollTo({ top: 0 });
    }
  }, [location.pathname, location.hash]);

  // Intercept same-page hash anchors (<a href="#games"> and repeated /#games clicks)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      const anchor = target?.closest('a[href]');
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== '_self') return;
      const rawHref = anchor.getAttribute('href');
      if (!rawHref || !rawHref.includes('#')) return;
      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (
        url.origin !== window.location.origin ||
        url.pathname !== window.location.pathname ||
        !url.hash ||
        url.hash === '#'
      ) {
        return;
      }
      const id = decodeURIComponent(url.hash.slice(1));
      const el = document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      if (window.location.hash !== url.hash) {
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
      }
      const lenis = lenisRef.current;
      if (lenis) {
        lenis.resize();
        lenis.scrollTo(el, { offset: -80 });
      } else {
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
      }
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen(true); }
      if (e.key === 'Escape') { setSearchOpen(false); setCats(false); setMenu(false); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  useEffect(() => { if (searchOpen) setTimeout(() => searchRef.current?.focus(), 30); }, [searchOpen]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (s ? GAMES.filter((g) => `${g.name} ${g.description}`.toLowerCase().includes(s)) : GAMES).slice(0, 8);
  }, [q]);

  const navCls = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition hover:bg-violet-500/12 hover:text-violet-700 dark:hover:bg-white/12 dark:hover:text-violet-200 ${isActive ? 'bg-violet-500/14 text-violet-700 dark:bg-white/14 dark:text-violet-100' : ''}`;

  const headerTint = dark
    ? elevated ? 'rgba(13, 9, 28, 0.72)' : 'rgba(13, 9, 28, 0.28)'
    : elevated ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.36)';

  const headerShadow = glassDisabled
    ? elevated
      ? '0 4px 16px -6px rgba(15, 10, 30, 0.18)'
      : '0 2px 10px -4px rgba(15, 10, 30, 0.12)'
    : dark
      ? elevated
        ? '0 14px 36px -12px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.18)'
        : '0 8px 26px -12px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.14)'
      : elevated
        ? '0 14px 34px -14px rgba(76, 29, 149, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.90)'
        : '0 8px 24px -14px rgba(76, 29, 149, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.78)';

  const mobileTint = dark ? 'rgba(13, 9, 28, 0.84)' : 'rgba(255, 255, 255, 0.88)';
  const mobileShadow = dark
    ? '0 22px 48px -16px rgba(0, 0, 0, 0.82), inset 0 1px 0 rgba(255, 255, 255, 0.16)'
    : '0 22px 46px -16px rgba(76, 29, 149, 0.26), inset 0 1px 0 rgba(255, 255, 255, 0.92)';

  const glassBtnCls = 'border border-black/10 bg-white/45 backdrop-blur-md transition hover:border-violet-400/70 hover:bg-white/75 dark:border-white/15 dark:bg-white/[0.08] dark:hover:border-violet-300/60 dark:hover:bg-white/[0.14]';

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <header className="sticky top-0 z-40 h-[var(--header-h)] overflow-visible px-2.5 pt-2.5 sm:px-5">
        <div className="mx-auto max-w-[78rem]">
          <LiquidGlass
            as="div"
            className="liquid-header-shell h-[56px] w-full rounded-full"
            contentClassName="flex h-full items-center gap-1.5 px-2.5 sm:gap-2 sm:px-3"
            backdropBlur={elevated ? 12 : 6}
            refraction={elevated ? 0.55 : 0.42}
            displacementScale={16}
            tintColor={headerTint}
            disabled={glassDisabled}
            data-scrolled={elevated ? 'true' : 'false'}
            data-reduced-transparency={glassDisabled ? 'true' : 'false'}
            style={{
              overflow: 'visible',
              boxShadow: headerShadow,
            }}
          >
            <Link to="/" className="flex shrink-0 items-center gap-2 sm:gap-2.5" aria-label="Mika Games home">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-gradient-to-br from-pink-500 via-violet-600 to-cyan-500 text-sm font-black text-white shadow-[0_6px_18px_-6px_rgba(124,58,237,0.65)] sm:h-9 sm:w-9 sm:text-base">M</span>
              <span className="leading-tight">
                <span className="font-display block whitespace-nowrap text-base font-black tracking-tight sm:text-lg">Mika <span className="text-violet-600 dark:text-violet-400">Games</span></span>
                <span className="font-mono-label hidden whitespace-nowrap text-[9px] opacity-60 sm:block">{GAMES.length} games · instant play</span>
              </span>
            </Link>
            <nav className="ml-3 hidden items-center gap-0.5 lg:flex xl:ml-4 xl:gap-1" aria-label="Main">
              <NavLink to="/" end className={navCls}><span className="inline-flex items-center gap-1.5"><Home size={15} /> Home</span></NavLink>
              <div className="relative" onMouseLeave={() => setCats(false)}>
                <button type="button" className={navCls({ isActive: location.pathname.startsWith('/category') })} aria-expanded={cats} aria-haspopup="true"
                  onMouseEnter={() => { catsEnterAtRef.current = performance.now(); setCats(true); }}
                  onClick={() => { if (performance.now() - catsEnterAtRef.current < 250) { setCats(true); return; } setCats((v) => !v); }}>
                  <span className="inline-flex items-center gap-1.5"><Gamepad2 size={15} /> Categories <ChevronDown size={14} className={cats ? 'rotate-180 transition' : 'transition'} /></span>
                </button>
                {cats && (
                  <div className="mega-menu liquid-mega-panel absolute left-0 top-full z-50 mt-2 w-[34rem] max-w-[90vw] rounded-2xl border border-white/50 bg-white/88 p-4 shadow-2xl backdrop-blur-2xl dark:border-white/15 dark:bg-[#0e0a1d]/92" role="menu">
                    <div className="grid grid-cols-2 gap-2">
                      {CATEGORIES.map((c) => (
                        <Link key={c.slug} to={`/category/${c.slug}`} className="rounded-xl p-3 transition hover:bg-violet-50 dark:hover:bg-white/[0.06]" role="menuitem">
                          <span className="flex items-center gap-2 font-bold">
                            <CategoryMedallion icon={c.icon} gradient={c.gradient} size="xs" />
                            {c.name}
                            <span className="font-mono-label rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:bg-violet-900/50 dark:text-violet-300">{gamesInCategory(c.slug).length}</span>
                          </span>
                          <span className="mt-1 block text-xs opacity-60">{c.description}</span>
                        </Link>
                      ))}
                      <Link to="/#games" className="rounded-xl bg-gradient-to-br from-pink-500 via-violet-600 to-cyan-500 p-3 font-bold text-white" role="menuitem">
                        All {GAMES.length} games<span className="mt-1 block text-xs font-normal opacity-85">Free forever · no sign-up · no ads</span>
                      </Link>
                    </div>
                  </div>
                )}
              </div>
              <NavLink to="/#games" className={navCls}>All Games</NavLink>
              <NavLink to="/about" className={navCls}>About</NavLink>
            </nav>
            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
              <a href="https://buymeacoffee.com/mika_ai" target="_blank" rel="noopener noreferrer" className="mr-0.5 hidden whitespace-nowrap items-center gap-1.5 rounded-full bg-amber-400 px-3.5 py-2 text-sm font-bold text-neutral-900 shadow-sm transition hover:bg-amber-300 xl:inline-flex"><Coffee size={16} /> Buy me a coffee</a>
              <button type="button" onClick={() => setSearchOpen(true)} className={`inline-flex items-center gap-2 rounded-full p-2 text-sm sm:p-2.5 xl:px-3 xl:py-2 ${glassBtnCls}`} aria-label="Search games">
                <Search size={16} /><span className="hidden whitespace-nowrap opacity-70 xl:inline">Search {GAMES.length} games</span>
                <kbd className="font-mono-label hidden whitespace-nowrap rounded bg-black/5 px-1.5 py-0.5 text-[9px] dark:bg-white/10 xl:inline">Ctrl K</kbd>
              </button>
              <button type="button" onClick={() => { const n = !sound; setSound(n); setSoundOn(n); }} className={`rounded-full p-2 sm:p-2.5 ${glassBtnCls}`} aria-label={sound ? 'Mute sound' : 'Unmute sound'}>{sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
              <button type="button" onClick={toggle} className={`rounded-full p-2 sm:p-2.5 ${glassBtnCls}`} aria-label="Toggle dark mode">{dark ? <Sun size={16} /> : <Moon size={16} />}</button>
              <button type="button" onClick={() => setMenu((v) => !v)} className={`rounded-full p-2 sm:p-2.5 lg:hidden ${glassBtnCls}`} aria-label="Menu" aria-expanded={menu}>{menu ? <X size={16} /> : <Menu size={16} />}</button>
            </div>
          </LiquidGlass>
          {menu && (
            <LiquidGlass
              as="nav"
              aria-label="Mobile"
              className="mega-menu liquid-mobile-panel mt-2 rounded-3xl lg:hidden"
              contentClassName="px-3 py-3"
              backdropBlur={16}
              refraction={0.35}
              displacementScale={14}
              tintColor={mobileTint}
              disabled={glassDisabled}
              data-reduced-transparency={glassDisabled ? 'true' : 'false'}
              style={{ boxShadow: mobileShadow }}
            >
              <Link to="/" className="flex items-center gap-2 rounded-xl px-3 py-2.5 font-semibold transition hover:bg-violet-500/10 dark:hover:bg-white/[0.08]"><Home size={16} /> Home</Link>
              {CATEGORIES.map((c) => (
                <Link key={c.slug} to={`/category/${c.slug}`} className="flex items-center justify-between rounded-xl px-3 py-2.5 font-semibold transition hover:bg-violet-500/10 dark:hover:bg-white/[0.08]">
                  <span className="inline-flex items-center gap-2"><CategoryMedallion icon={c.icon} gradient={c.gradient} size="xs" />{c.name}</span><span className="font-mono-label text-[10px] opacity-55">{gamesInCategory(c.slug).length}</span>
                </Link>
              ))}
              <Link to="/about" className="block rounded-xl px-3 py-2.5 font-semibold transition hover:bg-violet-500/10 dark:hover:bg-white/[0.08]">About</Link>
              <a href="https://buymeacoffee.com/mika_ai" target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center justify-center gap-2 rounded-full bg-amber-400 px-4 py-2.5 font-bold text-neutral-900 shadow-sm transition hover:bg-amber-300"><Coffee size={16} /> Buy me a coffee</a>
            </LiquidGlass>
          )}
        </div>
      </header>

      <main className={isHome ? 'w-full flex-1' : isGame ? 'game-main mx-auto w-full max-w-6xl flex-1 px-2.5 py-2 sm:px-5 sm:py-2.5' : 'mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6'}>
        <Outlet />
      </main>

      <footer className="relative overflow-hidden border-t border-black/8 bg-white/75 backdrop-blur-md dark:border-white/10 dark:bg-[#05030d]">
        {/* Subtle ambient bottom aurora wash */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-[radial-gradient(60%_100%_at_50%_100%,rgba(124,58,237,0.14),transparent_72%)] dark:bg-[radial-gradient(60%_100%_at_50%_100%,rgba(124,58,237,0.28),transparent_72%)]"
          aria-hidden="true"
        />
        <div className="relative z-10 mx-auto max-w-6xl px-4 pb-8 pt-14 sm:px-6">
          <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="font-display text-lg font-black tracking-tight">Mika <span className="text-violet-600 dark:text-violet-400">Games</span></p>
              <p className="mt-2.5 text-sm leading-relaxed opacity-65">
                Free browser games by Kazi Abir. No downloads, no sign-up, no ads — just play. Sister site of{' '}
                <a className="font-semibold text-violet-600 dark:text-violet-400" href="https://kaziabirdev.github.io/Mika-Tools/" target="_blank" rel="noopener noreferrer">Mika Tools</a> (600 free tools).
              </p>
              <a href="https://buymeacoffee.com/mika_ai" target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-neutral-900 shadow-sm transition hover:bg-amber-300"><Coffee size={16} /> Buy me a coffee</a>
            </div>
            <nav aria-label="Categories">
              <h3 className="font-mono-label mb-3 text-[10px] font-bold opacity-55">Worlds</h3>
              <ul className="space-y-2 text-sm">{CATEGORIES.map((c) => <li key={c.slug}><Link className="inline-flex items-center gap-1.5 opacity-80 transition hover:text-violet-600 hover:opacity-100 dark:hover:text-violet-300" to={`/category/${c.slug}`}><CategoryIcon name={c.icon} size={15} className="opacity-75" />{c.name} ({gamesInCategory(c.slug).length})</Link></li>)}</ul>
            </nav>
            <nav aria-label="Site pages">
              <h3 className="font-mono-label mb-3 text-[10px] font-bold opacity-55">Site pages</h3>
              <ul className="space-y-2 text-sm">
                <li><Link className="opacity-80 transition hover:text-violet-600 hover:opacity-100 dark:hover:text-violet-300" to="/about">About</Link></li>
                <li><Link className="opacity-80 transition hover:text-violet-600 hover:opacity-100 dark:hover:text-violet-300" to="/contact">Contact</Link></li>
                <li><Link className="opacity-80 transition hover:text-violet-600 hover:opacity-100 dark:hover:text-violet-300" to="/privacy">Privacy Policy</Link></li>
                <li><Link className="opacity-80 transition hover:text-violet-600 hover:opacity-100 dark:hover:text-violet-300" to="/terms">Terms of Use</Link></li>
              </ul>
            </nav>
            <div>
              <h3 className="font-mono-label mb-3 text-[10px] font-bold opacity-55">Contact</h3>
              <ul className="space-y-2 text-sm">
                <li><a className="opacity-80 transition hover:text-violet-600 hover:opacity-100 dark:hover:text-violet-300" href="mailto:admin@mika-ai.xyz">admin@mika-ai.xyz</a></li>
                <li><a className="opacity-80 transition hover:text-violet-600 hover:opacity-100 dark:hover:text-violet-300" href="https://wa.me/8801729728454" target="_blank" rel="noopener noreferrer">WhatsApp: +880 1729-728454</a></li>
                <li><a className="opacity-80 transition hover:text-violet-600 hover:opacity-100 dark:hover:text-violet-300" href="https://x.com/kazi_abir_labs" target="_blank" rel="noopener noreferrer">X: @kazi_abir_labs</a></li>
                <li><a className="opacity-80 transition hover:text-violet-600 hover:opacity-100 dark:hover:text-violet-300" href="https://github.com/kaziabirdev" target="_blank" rel="noopener noreferrer">GitHub: kaziabirdev</a></li>
              </ul>
            </div>
          </div>

          {/* Oversized editorial footer wordmark */}
          <div className="mt-14 select-none overflow-hidden border-t border-black/8 pt-8 dark:border-white/10" aria-hidden="true">
            <p className="font-display text-center text-[clamp(2.5rem,12.2vw,10.2rem)] font-black leading-[0.86] tracking-[-0.055em]">
              <span className="bg-gradient-to-b from-neutral-900/20 to-neutral-900/5 bg-clip-text text-transparent dark:from-white/25 dark:to-white/5">
                MIKA{' '}
              </span>
              <span className="text-stroke-wordmark">GAMES</span>
            </p>
          </div>

          <div className="font-mono-label mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-black/8 pt-5 text-[10px] opacity-55 dark:border-white/10">
            <span>© {new Date().getFullYear()} Mika Games by Kazi Abir</span>
            <span className="inline-flex items-center gap-1.5">
              Scores stay on your device · Made with <Heart size={11} className="inline fill-pink-500 text-pink-500" /> and <Trophy size={11} className="inline text-amber-500" />
            </span>
          </div>
        </div>
      </footer>

      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Search games" onClick={() => setSearchOpen(false)}>
          <div className="mx-auto mt-16 max-w-lg overflow-hidden rounded-2xl border border-black/10 bg-white/95 p-4 shadow-2xl backdrop-blur-xl dark:border-white/15 dark:bg-[#0e0a1d]/95" onClick={(e) => e.stopPropagation()}>
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search games…" className="input" aria-label="Search games"
              onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { setSearchOpen(false); navigate(`/game/${results[0].slug}`); } }} />
            <ul className="mt-3 max-h-80 overflow-auto" data-lenis-prevent>
              {results.map((g) => (
                <li key={g.slug}><button type="button" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-violet-50 dark:hover:bg-white/[0.06]"
                  onClick={() => { setSearchOpen(false); setQ(''); navigate(`/game/${g.slug}`); }}>
                  <img src={gameIconUrl(g.slug)} alt="" loading="lazy" decoding="async" width={36} height={36} className="h-9 w-9 shrink-0 drop-shadow-sm" /><span><span className="block font-semibold">{g.name}</span><span className="block text-xs opacity-60">{g.description}</span></span>
                </button></li>
              ))}
              {results.length === 0 && <li className="px-3 py-4 text-sm opacity-60">No games found for “{q}”.</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export function PageShell({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-3xl">{children}</div>;
}
