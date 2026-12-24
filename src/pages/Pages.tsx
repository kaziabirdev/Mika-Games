import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Gamepad2, Heart, Search, ShieldCheck, Sparkles, Trophy } from 'lucide-react';
import { CATEGORIES, GAMES, categoryBySlug, gameBySlug, gamesInCategory } from '../registry/games';
import GameShell, { GameCard } from '../components/GameShell';
import { PageShell } from '../components/Layout';
import { getRecent, useFavorites } from '../lib/game';

export function Home() {
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [cat, setCat] = useState('all');
  const { favs } = useFavorites();
  const filtered = useMemo(() => GAMES.filter((g) =>
    (cat === 'all' || g.category === cat) &&
    `${g.name} ${g.description}`.toLowerCase().includes(q.trim().toLowerCase())), [q, cat]);
  const favGames = GAMES.filter((g) => favs.includes(g.slug));
  const recentGames = getRecent().map((s) => GAMES.find((g) => g.slug === s)).filter(Boolean) as typeof GAMES;

  return (
    <div>
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-neutral-900 via-violet-950 to-pink-900 px-6 py-12 text-white sm:px-10">
        <div className="pointer-events-none absolute -right-10 -top-10 text-[11rem] opacity-15 select-none" aria-hidden>🎮</div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-bold"><Sparkles size={13} /> {GAMES.length} free games · no downloads · no sign-up · no ads</span>
        <h1 className="mt-4 max-w-2xl text-4xl font-black leading-tight sm:text-5xl">Play free games, right in your browser.</h1>
        <p className="mt-3 max-w-xl text-white/80">Snake, 2048, Sudoku, Block Stack and more — polished classics that start instantly on phone or desktop. Your scores stay on your device.</p>
        <div className="relative mt-6 max-w-md">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400" size={18} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${GAMES.length} games…`} aria-label="Search games"
            className="w-full rounded-full border-0 bg-white py-3 pl-11 pr-4 text-neutral-900 outline-none ring-violet-400 focus:ring-4" />
        </div>
        <div className="mt-6 flex flex-wrap gap-2 text-sm font-semibold">
          <span className="rounded-full bg-white/15 px-3.5 py-1.5">🎮 {GAMES.length} games</span>
          <span className="rounded-full bg-white/15 px-3.5 py-1.5">🗂️ {CATEGORIES.length} categories</span>
          <span className="rounded-full bg-white/15 px-3.5 py-1.5">📱 Mobile friendly</span>
          <span className="rounded-full bg-white/15 px-3.5 py-1.5">🏆 High scores saved</span>
        </div>
      </section>

      <section className="mt-10" id="categories">
        <h2 className="text-2xl font-black">Browse by category</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {CATEGORIES.map((c) => (
            <Link key={c.slug} to={`/category/${c.slug}`} className="group overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg dark:border-neutral-800 dark:bg-neutral-900">
              <div className={`h-2 bg-gradient-to-r ${c.gradient}`} />
              <div className="p-5">
                <p className="text-3xl" aria-hidden>{c.emoji}</p>
                <h3 className="mt-2 font-bold">{c.name} <span className="ml-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:bg-violet-900/50 dark:text-violet-300">{gamesInCategory(c.slug).length} games</span></h3>
                <p className="mt-1 text-sm opacity-65">{c.description}</p>
                <p className="mt-3 text-sm font-bold text-violet-600 dark:text-violet-400">Explore →</p>
              </div>
            </Link>
          ))}
          <a href="#games" className="grid place-items-center rounded-2xl bg-gradient-to-br from-pink-500 to-violet-600 p-5 text-center font-black text-white shadow-sm transition hover:brightness-110">
            <span><Gamepad2 className="mx-auto mb-2" size={32} />All {GAMES.length} games<span className="block text-sm font-normal opacity-85">Start playing instantly</span></span>
          </a>
        </div>
      </section>

      {recentGames.length > 0 && (
        <section className="mt-10">
          <h2 className="text-2xl font-black">▶️ Continue playing</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{recentGames.map((g) => <GameCard key={g.slug} game={g} />)}</div>
        </section>
      )}
      {favGames.length > 0 && (
        <section className="mt-10">
          <h2 className="flex items-center gap-2 text-2xl font-black"><Heart className="fill-pink-500 text-pink-500" /> Your favorites</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{favGames.map((g) => <GameCard key={g.slug} game={g} />)}</div>
        </section>
      )}

      <section className="mt-10" id="games">
        <h2 className="flex items-center gap-2 text-2xl font-black"><Trophy className="text-amber-500" /> All games</h2>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          <button type="button" onClick={() => setCat('all')} aria-pressed={cat === 'all'} className={`chip ${cat === 'all' ? 'chip-active' : ''}`}>All ({GAMES.length})</button>
          {CATEGORIES.map((c) => (
            <button key={c.slug} type="button" onClick={() => setCat(c.slug)} aria-pressed={cat === c.slug} className={`chip ${cat === c.slug ? 'chip-active' : ''}`}>{c.emoji} {c.name} ({gamesInCategory(c.slug).length})</button>
          ))}
        </div>
        {filtered.length > 0
          ? <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{filtered.map((g) => <GameCard key={g.slug} game={g} />)}</div>
          : <p className="panel mt-5 text-center opacity-70">No games match “{q}”. Try another search.</p>}
      </section>

      <section className="panel mt-10 flex flex-wrap items-center gap-4">
        <ShieldCheck className="text-emerald-500" size={36} />
        <div className="min-w-56 flex-1">
          <h2 className="font-bold">Private by design</h2>
          <p className="text-sm opacity-70">Every game runs 100% in your browser. No accounts, no ads, no tracking of your play — high scores never leave your device.</p>
        </div>
        <a href="https://kaziabirdev.github.io/Mika-Tools/" target="_blank" rel="noopener noreferrer" className="btn-secondary">🛠️ Try Mika Tools — 600 free tools</a>
      </section>
    </div>
  );
}

export function CategoryPage() {
  const { slug = '' } = useParams();
  const cat = categoryBySlug(slug);
  if (!cat) return <NotFound />;
  const games = gamesInCategory(slug);
  return (
    <div>
      <section className={`rounded-3xl bg-gradient-to-br ${cat.gradient} px-6 py-10 text-white sm:px-10`}>
        <p className="text-5xl" aria-hidden>{cat.emoji}</p>
        <h1 className="mt-2 text-4xl font-black">{cat.name} Games</h1>
        <p className="mt-2 text-white/85">{cat.description} {games.length} free games — no downloads, no sign-up.</p>
      </section>
      <div className="mt-5 flex flex-wrap gap-2">
        {CATEGORIES.filter((c) => c.slug !== slug).map((c) => <Link key={c.slug} to={`/category/${c.slug}`} className="chip">{c.emoji} {c.name}</Link>)}
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{games.map((g) => <GameCard key={g.slug} game={g} />)}</div>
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
        <p className="text-6xl" aria-hidden>👾</p>
        <h1 className="mt-3 text-3xl font-black">Game over — page not found</h1>
        <p className="mt-2 opacity-70">That page does not exist. Pick a game and keep playing.</p>
        <Link to="/" className="btn-primary mt-6">Back to all games</Link>
      </div>
    </PageShell>
  );
}

function Info({ title, children }: { title: string; children: React.ReactNode }) {
  return <PageShell><h1 className="text-3xl font-black">{title}</h1><div className="panel mt-5 space-y-4 leading-relaxed [&_h2]:pt-2 [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_p]:opacity-85">{children}</div></PageShell>;
}

export function About() {
  return <Info title="About Mika Games">
    <p>Mika Games is a free collection of browser games by <strong>Kazi Abir</strong>, creator of Mika AI, LipiVoice Pro, Zerixa and <a className="font-semibold text-violet-600" href="https://kaziabirdev.github.io/Mika-Tools/" target="_blank" rel="noopener noreferrer">Mika Tools</a> (600 free tools).</p>
    <p>Every game runs 100% in your browser: no downloads, no sign-up, no ads. High scores are saved only on your device.</p>
    <h2>Support the project</h2>
    <p>If you enjoy playing, you can <a className="font-semibold text-violet-600" href="https://buymeacoffee.com/mika_ai" target="_blank" rel="noopener noreferrer">buy me a coffee</a> — it helps keep the games free for everyone.</p>
    <p>Find Kazi on <a className="font-semibold text-violet-600" href="https://github.com/kaziabirdev" target="_blank" rel="noopener noreferrer">GitHub</a> and <a className="font-semibold text-violet-600" href="https://x.com/kazi_abir_labs" target="_blank" rel="noopener noreferrer">X (@kazi_abir_labs)</a>.</p>
  </Info>;
}

export function Contact() {
  const cards: [string, string, string][] = [
    ['📧 Email', 'admin@mika-ai.xyz', 'mailto:admin@mika-ai.xyz'],
    ['💬 WhatsApp', '+880 1729-728454', 'https://wa.me/8801729728454'],
    ['𝕏 X (Twitter)', '@kazi_abir_labs', 'https://x.com/kazi_abir_labs'],
    ['🐙 GitHub', 'kaziabirdev', 'https://github.com/kaziabirdev'],
  ];
  return <PageShell>
    <h1 className="text-3xl font-black">Contact Us</h1>
    <p className="mt-2 opacity-70">Bug report, game request, or just say hello — pick any channel.</p>
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      {cards.map(([label, value, href]) => (
        <a key={label} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="panel transition hover:-translate-y-0.5 hover:shadow-lg">
          <p className="font-bold">{label}</p><p className="mt-1 text-violet-600 dark:text-violet-400">{value}</p>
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
    <p>Questions: <a className="font-semibold text-violet-600" href="mailto:admin@mika-ai.xyz">admin@mika-ai.xyz</a></p>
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
    <p><a className="font-semibold text-violet-600" href="mailto:admin@mika-ai.xyz">admin@mika-ai.xyz</a></p>
  </Info>;
}
