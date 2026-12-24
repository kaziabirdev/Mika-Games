import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Coffee, Gamepad2, Heart, Home, Menu, Moon, Search, Sun, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import { CATEGORIES, GAMES, gamesInCategory } from '../registry/games';
import { setSoundOn, soundOn } from '../lib/game';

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
  const [q, setQ] = useState('');
  const [sound, setSound] = useState(soundOn());
  const navigate = useNavigate();
  const location = useLocation();
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setMenu(false); setCats(false); window.scrollTo({ top: 0 }); }, [location.pathname]);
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
    `whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition hover:bg-violet-100 hover:text-violet-700 dark:hover:bg-violet-900/40 dark:hover:text-violet-300 ${isActive ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300' : ''}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-neutral-200/70 bg-white/85 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/85">
        <div className="h-1 bg-gradient-to-r from-pink-500 via-violet-500 to-cyan-400" />
        <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
          <Link to="/" className="flex items-center gap-2.5" aria-label="Mika Games home">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-pink-500 to-violet-600 text-lg font-black text-white shadow">M</span>
            <span className="leading-tight">
              <span className="block text-lg font-black">Mika <span className="text-violet-600 dark:text-violet-400">Games</span></span>
              <span className="hidden text-[11px] opacity-60 sm:block">{GAMES.length} free games · no downloads</span>
            </span>
          </Link>
          <nav className="ml-4 hidden items-center gap-1 lg:flex" aria-label="Main">
            <NavLink to="/" end className={navCls}><span className="inline-flex items-center gap-1.5"><Home size={15} /> Home</span></NavLink>
            <div className="relative" onMouseLeave={() => setCats(false)}>
              <button type="button" className={navCls({ isActive: location.pathname.startsWith('/category') })} aria-expanded={cats} aria-haspopup="true"
                onMouseEnter={() => setCats(true)} onClick={() => setCats((v) => !v)}>
                <span className="inline-flex items-center gap-1.5"><Gamepad2 size={15} /> Categories <ChevronDown size={14} className={cats ? 'rotate-180 transition' : 'transition'} /></span>
              </button>
              {cats && (
                <div className="mega-menu absolute left-0 top-full z-50 w-[34rem] max-w-[90vw] rounded-2xl border border-neutral-200 bg-white p-4 shadow-xl dark:border-neutral-800 dark:bg-neutral-900" role="menu">
                  <div className="grid grid-cols-2 gap-2">
                    {CATEGORIES.map((c) => (
                      <Link key={c.slug} to={`/category/${c.slug}`} className="rounded-xl p-3 transition hover:bg-violet-50 dark:hover:bg-violet-900/30" role="menuitem">
                        <span className="flex items-center gap-2 font-bold"><span aria-hidden>{c.emoji}</span>{c.name}
                          <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:bg-violet-900/50 dark:text-violet-300">{gamesInCategory(c.slug).length}</span></span>
                        <span className="mt-1 block text-xs opacity-60">{c.description}</span>
                        <span className="mt-1 block text-xs font-medium text-violet-600 dark:text-violet-400">{gamesInCategory(c.slug).map((g) => g.name).join(' · ')}</span>
                      </Link>
                    ))}
                    <Link to="/#games" className="rounded-xl bg-gradient-to-br from-pink-500 to-violet-600 p-3 font-bold text-white" role="menuitem">
                      All {GAMES.length} games<span className="mt-1 block text-xs font-normal opacity-85">Free forever · no sign-up · no ads</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
            <NavLink to="/#games" className={navCls}>All Games</NavLink>
            <NavLink to="/about" className={navCls}>About</NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <a href="https://buymeacoffee.com/mika_ai" target="_blank" rel="noopener noreferrer" className="mr-1 hidden whitespace-nowrap items-center gap-1.5 rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-neutral-900 shadow-sm transition hover:bg-amber-300 xl:inline-flex"><Coffee size={16} /> Buy me a coffee</a>
            <button type="button" onClick={() => setSearchOpen(true)} className="inline-flex items-center gap-2 rounded-full border border-neutral-300 px-3.5 py-2 text-sm dark:border-neutral-700" aria-label="Search games">
              <Search size={16} /><span className="hidden whitespace-nowrap opacity-60 xl:inline">Search {GAMES.length} games</span>
              <kbd className="hidden whitespace-nowrap rounded bg-neutral-100 px-1.5 text-[11px] dark:bg-neutral-800 xl:inline">Ctrl K</kbd>
            </button>
            <button type="button" onClick={() => { const n = !sound; setSound(n); setSoundOn(n); }} className="rounded-full border border-neutral-300 p-2.5 dark:border-neutral-700" aria-label={sound ? 'Mute sound' : 'Unmute sound'}>{sound ? <Volume2 size={16} /> : <VolumeX size={16} />}</button>
            <button type="button" onClick={toggle} className="rounded-full border border-neutral-300 p-2.5 dark:border-neutral-700" aria-label="Toggle dark mode">{dark ? <Sun size={16} /> : <Moon size={16} />}</button>
            <button type="button" onClick={() => setMenu((v) => !v)} className="rounded-full border border-neutral-300 p-2.5 dark:border-neutral-700 lg:hidden" aria-label="Menu" aria-expanded={menu}>{menu ? <X size={16} /> : <Menu size={16} />}</button>
          </div>
        </div>
        {menu && (
          <nav className="mega-menu border-t border-neutral-200 px-4 py-3 dark:border-neutral-800 lg:hidden" aria-label="Mobile">
            <Link to="/" className="block rounded-xl px-3 py-2.5 font-semibold hover:bg-violet-50 dark:hover:bg-violet-900/30">🏠 Home</Link>
            {CATEGORIES.map((c) => (
              <Link key={c.slug} to={`/category/${c.slug}`} className="flex items-center justify-between rounded-xl px-3 py-2.5 font-semibold hover:bg-violet-50 dark:hover:bg-violet-900/30">
                <span>{c.emoji} {c.name}</span><span className="text-xs opacity-50">{gamesInCategory(c.slug).length} games</span>
              </Link>
            ))}
            <Link to="/about" className="block rounded-xl px-3 py-2.5 font-semibold hover:bg-violet-50 dark:hover:bg-violet-900/30">About</Link>
            <a href="https://buymeacoffee.com/mika_ai" target="_blank" rel="noopener noreferrer" className="mt-2 flex items-center justify-center gap-2 rounded-full bg-amber-400 px-4 py-2.5 font-bold text-neutral-900"><Coffee size={16} /> Buy me a coffee</a>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6"><Outlet /></main>

      <footer className="border-t border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-lg font-black">Mika <span className="text-violet-600 dark:text-violet-400">Games</span></p>
            <p className="mt-2 text-sm opacity-65">Free browser games by Kazi Abir. No downloads, no sign-up, no ads — just play. Sister site of <a className="font-semibold text-violet-600 dark:text-violet-400" href="https://kaziabirdev.github.io/Mika-Tools/" target="_blank" rel="noopener noreferrer">Mika Tools</a> (600 free tools).</p>
            <a href="https://buymeacoffee.com/mika_ai" target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-full bg-amber-400 px-4 py-2 text-sm font-bold text-neutral-900 hover:bg-amber-300"><Coffee size={16} /> Buy me a coffee</a>
          </div>
          <nav aria-label="Categories">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider opacity-55">Categories</h3>
            <ul className="space-y-2 text-sm">{CATEGORIES.map((c) => <li key={c.slug}><Link className="hover:text-violet-600" to={`/category/${c.slug}`}>{c.emoji} {c.name} ({gamesInCategory(c.slug).length})</Link></li>)}</ul>
          </nav>
          <nav aria-label="Site pages">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider opacity-55">Site pages</h3>
            <ul className="space-y-2 text-sm">
              <li><Link className="hover:text-violet-600" to="/about">About</Link></li>
              <li><Link className="hover:text-violet-600" to="/contact">Contact</Link></li>
              <li><Link className="hover:text-violet-600" to="/privacy">Privacy Policy</Link></li>
              <li><Link className="hover:text-violet-600" to="/terms">Terms of Use</Link></li>
            </ul>
          </nav>
          <div>
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider opacity-55">Contact</h3>
            <ul className="space-y-2 text-sm">
              <li><a className="hover:text-violet-600" href="mailto:admin@mika-ai.xyz">admin@mika-ai.xyz</a></li>
              <li><a className="hover:text-violet-600" href="https://wa.me/8801729728454" target="_blank" rel="noopener noreferrer">WhatsApp: +880 1729-728454</a></li>
              <li><a className="hover:text-violet-600" href="https://x.com/kazi_abir_labs" target="_blank" rel="noopener noreferrer">X: @kazi_abir_labs</a></li>
              <li><a className="hover:text-violet-600" href="https://github.com/kaziabirdev" target="_blank" rel="noopener noreferrer">GitHub: kaziabirdev</a></li>
            </ul>
          </div>
        </div>
        <p className="border-t border-neutral-200 py-4 text-center text-xs opacity-55 dark:border-neutral-800">© {new Date().getFullYear()} Mika Games by Kazi Abir · Scores stay on your device · Made with <Heart size={12} className="inline text-pink-500" /> and <Trophy size={12} className="inline text-amber-500" /></p>
      </footer>

      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Search games" onClick={() => setSearchOpen(false)}>
          <div className="mx-auto mt-16 max-w-lg rounded-2xl bg-white p-4 shadow-2xl dark:bg-neutral-900" onClick={(e) => e.stopPropagation()}>
            <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search games…" className="input" aria-label="Search games"
              onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) { setSearchOpen(false); navigate(`/game/${results[0].slug}`); } }} />
            <ul className="mt-3 max-h-80 overflow-auto">
              {results.map((g) => (
                <li key={g.slug}><button type="button" className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-violet-50 dark:hover:bg-violet-900/30"
                  onClick={() => { setSearchOpen(false); setQ(''); navigate(`/game/${g.slug}`); }}>
                  <span className="text-xl" aria-hidden>{g.emoji}</span><span><span className="block font-semibold">{g.name}</span><span className="block text-xs opacity-60">{g.description}</span></span>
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
