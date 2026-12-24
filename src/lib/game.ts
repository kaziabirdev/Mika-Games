import { useCallback, useEffect, useRef, useState } from 'react';

// Tiny WebAudio beeps — no audio assets, mutable, persisted.
let ctx: AudioContext | null = null;
export function soundOn(): boolean {
  try { return localStorage.getItem('mika-games:sound') !== 'off'; } catch { return true; }
}
export function setSoundOn(on: boolean) {
  try { localStorage.setItem('mika-games:sound', on ? 'on' : 'off'); } catch { /* ignore */ }
}
export function beep(freq = 440, dur = 0.08, type: OscillatorType = 'sine', gain = 0.05) {
  if (!soundOn()) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + dur);
  } catch { /* audio unavailable */ }
}
export const sfx = {
  eat: () => beep(660, 0.07, 'sine'),
  hit: () => beep(180, 0.12, 'square', 0.04),
  score: () => { beep(880, 0.08); setTimeout(() => beep(1174, 0.1), 70); },
  over: () => { beep(330, 0.15, 'triangle'); setTimeout(() => beep(196, 0.25, 'triangle'), 140); },
  click: () => beep(520, 0.04),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.12), i * 90)),
};

export function useHighScore(key: string) {
  const [best, setBest] = useState<number>(() => {
    try { return Number(localStorage.getItem(`mika-games:best:${key}`) || 0); } catch { return 0; }
  });
  const submit = useCallback((score: number) => {
    setBest((b) => {
      if (score > b) { try { localStorage.setItem(`mika-games:best:${key}`, String(score)); } catch { /* ignore */ } return score; }
      return b;
    });
  }, [key]);
  return { best, submit };
}

export function useFavorites() {
  const [favs, setFavs] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('mika-games:favs') || '[]') as string[]; } catch { return []; }
  });
  const toggle = useCallback((slug: string) => {
    setFavs((f) => {
      const next = f.includes(slug) ? f.filter((s) => s !== slug) : [...f, slug];
      try { localStorage.setItem('mika-games:favs', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);
  return { favs, toggle };
}

/** requestAnimationFrame loop helper; callback receives dt seconds. */
export function useRaf(running: boolean, cb: (dt: number) => void) {
  const ref = useRef(cb); ref.current = cb;
  useEffect(() => {
    if (!running) return;
    let raf = 0; let last = performance.now();
    const loop = (t: number) => { const dt = Math.min(0.05, (t - last) / 1000); last = t; ref.current(dt); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running]);
}

export function useKeys(handler: (e: KeyboardEvent) => void, deps: unknown[] = []) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => handler(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function recordRecent(slug: string) {
  try {
    const cur = JSON.parse(localStorage.getItem('mika-games:recent') || '[]') as string[];
    localStorage.setItem('mika-games:recent', JSON.stringify([slug, ...cur.filter((s) => s !== slug)].slice(0, 8)));
  } catch { /* ignore */ }
}
export function getRecent(): string[] {
  try { return JSON.parse(localStorage.getItem('mika-games:recent') || '[]') as string[]; } catch { return []; }
}
export function getRating(slug: string): number {
  try { return Number(localStorage.getItem(`mika-games:rating:${slug}`) || 0); } catch { return 0; }
}
export function setRating(slug: string, stars: number) {
  try { localStorage.setItem(`mika-games:rating:${slug}`, String(stars)); } catch { /* ignore */ }
}
