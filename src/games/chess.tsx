import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Undo2 } from '../components/icons';
import { Hud } from '../components/GameShell';
import { sfx, useHighScore } from '../lib/game';

// Full chess: legal moves, castling, en passant, promotion, check/mate/stalemate.
// AI = negamax + alpha-beta, material + piece-square tables; depth by difficulty.
type Color = 'w' | 'b';
type Piece = { t: string; c: Color } | null;
interface Move { from: number; to: number; promo?: string; castle?: 'K' | 'Q'; ep?: boolean; double?: boolean }
interface State { board: Piece[]; turn: Color; castling: string; ep: number; half: number }

const VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const PST: Record<string, number[]> = {
  p: [0,0,0,0,0,0,0,0,50,50,50,50,50,50,50,50,10,10,20,30,30,20,10,10,5,5,10,25,25,10,5,5,0,0,0,20,20,0,0,0,5,-5,-10,0,0,-10,-5,5,5,10,10,-20,-20,10,10,5,0,0,0,0,0,0,0,0],
  n: [-50,-40,-30,-30,-30,-30,-40,-50,-40,-20,0,0,0,0,-20,-40,-30,0,10,15,15,10,0,-30,-30,5,15,20,20,15,5,-30,-30,0,15,20,20,15,0,-30,-30,5,10,15,15,10,5,-30,-40,-20,0,5,5,0,-20,-40,-50,-40,-30,-30,-30,-30,-40,-50],
  b: [-20,-10,-10,-10,-10,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,10,10,5,0,-10,-10,5,5,10,10,5,5,-10,-10,0,10,10,10,10,0,-10,-10,10,10,10,10,10,10,-10,-10,5,0,0,0,0,5,-10,-20,-10,-10,-10,-10,-10,-10,-20],
  r: [0,0,0,0,0,0,0,0,5,10,10,10,10,10,10,5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,-5,0,0,0,0,0,0,-5,0,0,0,5,5,0,0,0],
  q: [-20,-10,-10,-5,-5,-10,-10,-20,-10,0,0,0,0,0,0,-10,-10,0,5,5,5,5,0,-10,-5,0,5,5,5,5,0,-5,0,0,5,5,5,5,0,-5,-10,5,5,5,5,5,0,-10,-10,0,5,0,0,0,0,-10,-20,-10,-10,-5,-5,-10,-10,-20],
  k: [-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-30,-40,-40,-50,-50,-40,-40,-30,-20,-30,-30,-40,-40,-30,-30,-20,-10,-20,-20,-20,-20,-20,-20,-10,20,20,0,0,0,0,20,20,20,30,10,0,0,10,30,20],
};
const GLYPH: Record<string, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const opp = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const rc = (i: number) => [Math.floor(i / 8), i % 8] as const;
const idx = (r: number, f: number) => r * 8 + f;
const on = (r: number, f: number) => r >= 0 && r < 8 && f >= 0 && f < 8;

function initial(): State {
  const back = 'rnbqkbnr';
  const board: Piece[] = Array(64).fill(null);
  for (let f = 0; f < 8; f++) {
    board[idx(0, f)] = { t: back[f], c: 'b' }; board[idx(1, f)] = { t: 'p', c: 'b' };
    board[idx(6, f)] = { t: 'p', c: 'w' }; board[idx(7, f)] = { t: back[f], c: 'w' };
  }
  return { board, turn: 'w', castling: 'KQkq', ep: -1, half: 0 };
}

function attacked(board: Piece[], sq: number, by: Color): boolean {
  const [r, f] = rc(sq);
  const pr = by === 'w' ? r + 1 : r - 1;
  for (const df of [-1, 1]) if (on(pr, f + df)) { const p = board[idx(pr, f + df)]; if (p && p.c === by && p.t === 'p') return true; }
  for (const [dr, df] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
    if (on(r + dr, f + df)) { const p = board[idx(r + dr, f + df)]; if (p && p.c === by && p.t === 'n') return true; }
  }
  for (let dr = -1; dr <= 1; dr++) for (let df = -1; df <= 1; df++) {
    if ((dr || df) && on(r + dr, f + df)) { const p = board[idx(r + dr, f + df)]; if (p && p.c === by && p.t === 'k') return true; }
  }
  const slide = (dirs: number[][], types: string) => dirs.some(([dr, df]) => {
    let nr = r + dr, nf = f + df;
    while (on(nr, nf)) { const p = board[idx(nr, nf)]; if (p) return p.c === by && types.includes(p.t); nr += dr; nf += df; }
    return false;
  });
  return slide([[-1,0],[1,0],[0,-1],[0,1]], 'rq') || slide([[-1,-1],[-1,1],[1,-1],[1,1]], 'bq');
}
const kingSq = (board: Piece[], c: Color) => board.findIndex((p) => p && p.t === 'k' && p.c === c);
const inCheck = (board: Piece[], c: Color) => attacked(board, kingSq(board, c), opp(c));

function pseudo(st: State, color: Color): Move[] {
  const moves: Move[] = []; const { board } = st;
  for (let i = 0; i < 64; i++) {
    const p = board[i]; if (!p || p.c !== color) continue;
    const [r, f] = rc(i);
    const push = (to: number, extra?: Partial<Move>) => moves.push({ from: i, to, ...extra });
    if (p.t === 'p') {
      const dir = color === 'w' ? -1 : 1, start = color === 'w' ? 6 : 1, last = color === 'w' ? 0 : 7;
      const one = idx(r + dir, f);
      if (on(r + dir, f) && !board[one]) {
        if (r + dir === last) for (const promo of ['q', 'r', 'b', 'n']) push(one, { promo }); else push(one);
        const two = idx(r + 2 * dir, f);
        if (r === start && !board[two]) push(two, { double: true });
      }
      for (const df of [-1, 1]) {
        if (!on(r + dir, f + df)) continue;
        const to = idx(r + dir, f + df), t = board[to];
        if (t && t.c !== color) { if (r + dir === last) for (const promo of ['q', 'r', 'b', 'n']) push(to, { promo }); else push(to); }
        else if (to === st.ep) push(to, { ep: true });
      }
    } else if (p.t === 'n' || p.t === 'k') {
      const dirs = p.t === 'n' ? [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]] : [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
      for (const [dr, df] of dirs) if (on(r + dr, f + df)) { const t = board[idx(r + dr, f + df)]; if (!t || t.c !== color) push(idx(r + dr, f + df)); }
      if (p.t === 'k') {
        const home = color === 'w' ? 60 : 4;
        if (i === home && !inCheck(board, color)) {
          const rights = color === 'w' ? ['K', 'Q'] : ['k', 'q'];
          if (st.castling.includes(rights[0]) && !board[home + 1] && !board[home + 2] && board[home + 3]?.t === 'r'
            && !attacked(board, home + 1, opp(color)) && !attacked(board, home + 2, opp(color))) push(home + 2, { castle: 'K' });
          if (st.castling.includes(rights[1]) && !board[home - 1] && !board[home - 2] && !board[home - 3] && board[home - 4]?.t === 'r'
            && !attacked(board, home - 1, opp(color)) && !attacked(board, home - 2, opp(color))) push(home - 2, { castle: 'Q' });
        }
      }
    } else {
      const dirs = p.t === 'b' ? [[-1,-1],[-1,1],[1,-1],[1,1]] : p.t === 'r' ? [[-1,0],[1,0],[0,-1],[0,1]] : [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
      for (const [dr, df] of dirs) {
        let nr = r + dr, nf = f + df;
        while (on(nr, nf)) { const t = board[idx(nr, nf)]; if (!t) push(idx(nr, nf)); else { if (t.c !== color) push(idx(nr, nf)); break; } nr += dr; nf += df; }
      }
    }
  }
  return moves;
}

function apply(st: State, m: Move): State {
  const board = st.board.slice();
  const p = board[m.from]!;
  const captured = board[m.to];
  board[m.to] = m.promo ? { t: m.promo, c: p.c } : p;
  board[m.from] = null;
  if (m.ep) board[m.to + (p.c === 'w' ? 8 : -8)] = null;
  if (m.castle === 'K') { board[m.from + 1] = board[m.from + 3]; board[m.from + 3] = null; }
  if (m.castle === 'Q') { board[m.from - 1] = board[m.from - 4]; board[m.from - 4] = null; }
  let castling = st.castling;
  if (p.t === 'k') castling = castling.replace(p.c === 'w' ? /[KQ]/g : /[kq]/g, '');
  const rookHome: Record<number, string> = { 63: 'K', 56: 'Q', 7: 'k', 0: 'q' };
  if (rookHome[m.from]) castling = castling.replace(rookHome[m.from], '');
  if (rookHome[m.to]) castling = castling.replace(rookHome[m.to], '');
  return { board, turn: opp(st.turn), castling, ep: m.double ? (m.from + m.to) / 2 : -1, half: p.t === 'p' || captured || m.ep ? 0 : st.half + 1 };
}
const legal = (st: State, color: Color) => pseudo(st, color).filter((m) => !inCheck(apply(st, m).board, color));

function evaluate(st: State): number { // from White perspective
  let s = 0;
  for (let i = 0; i < 64; i++) {
    const p = st.board[i]; if (!p) continue;
    const pst = p.c === 'w' ? PST[p.t][i] : PST[p.t][idx(7 - rc(i)[0], rc(i)[1])];
    s += (p.c === 'w' ? 1 : -1) * (VAL[p.t] + pst);
  }
  return s;
}
function search(st: State, depth: number, alpha: number, beta: number): number {
  const moves = legal(st, st.turn);
  if (!moves.length) return inCheck(st.board, st.turn) ? (st.turn === 'w' ? -99999 - depth : 99999 + depth) : 0;
  if (depth === 0 || st.half >= 100) return evaluate(st);
  moves.sort((a, b) => (VAL[st.board[b.to]?.t || 'p'] || 0) - (VAL[st.board[a.to]?.t || 'p'] || 0));
  if (st.turn === 'w') {
    let best = -Infinity;
    for (const m of moves) { best = Math.max(best, search(apply(st, m), depth - 1, alpha, beta)); alpha = Math.max(alpha, best); if (beta <= alpha) break; }
    return best;
  }
  let best = Infinity;
  for (const m of moves) { best = Math.min(best, search(apply(st, m), depth - 1, alpha, beta)); beta = Math.min(beta, best); if (beta <= alpha) break; }
  return best;
}
function aiMove(st: State, level: number): Move | null {
  const moves = legal(st, 'b'); if (!moves.length) return null;
  if (level === 0 && Math.random() < 0.35) return moves[Math.floor(Math.random() * moves.length)];
  const depth = [1, 2, 3][level];
  let best = Infinity; let picks: Move[] = [];
  for (const m of moves) {
    const v = search(apply(st, m), depth - 1, -Infinity, Infinity) + (level === 0 ? Math.random() * 60 : Math.random() * 8);
    if (v < best - 0.001) { best = v; picks = [m]; } else if (Math.abs(v - best) < 0.001) picks.push(m);
  }
  return picks[Math.floor(Math.random() * picks.length)];
}

export default function Chess() {
  const [st, setSt] = useState<State>(initial);
  const [history, setHistory] = useState<State[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [level, setLevel] = useState(1);
  const [last, setLast] = useState<Move | null>(null);
  const [thinking, setThinking] = useState(false);
  const { best: wins, submit: submitWins } = useHighScore('chess-wins');
  const winsRef = useRef(wins); winsRef.current = wins;
  const counted = useRef(false);

  const myMoves = useMemo(() => (st.turn === 'w' ? legal(st, 'w') : []), [st]);
  const status = useMemo(() => {
    const moves = legal(st, st.turn);
    if (!moves.length) return inCheck(st.board, st.turn) ? (st.turn === 'w' ? 'Checkmate — computer wins' : 'Checkmate — you win! 🏆') : 'Stalemate — draw';
    if (st.half >= 100) return 'Draw (50-move rule)';
    if (thinking) return 'Computer thinking…';
    return (inCheck(st.board, st.turn) ? 'Check! ' : '') + (st.turn === 'w' ? 'Your move' : 'Computer to move');
  }, [st, thinking]);
  const over = status.includes('Checkmate') || status.includes('Stalemate') || status.startsWith('Draw');

  useEffect(() => {
    if (status.includes('you win') && !counted.current) { counted.current = true; submitWins(winsRef.current + 1); sfx.win(); }
    if (status.includes('computer wins')) sfx.over();
  }, [status, submitWins]);

  useEffect(() => {
    if (st.turn !== 'b' || over) return;
    setThinking(true);
    const t = setTimeout(() => {
      const m = aiMove(st, level);
      setThinking(false);
      if (m) { setHistory((h) => [...h, st]); setSt(apply(st, m)); setLast(m); sfx.click(); }
    }, 350);
    return () => { clearTimeout(t); setThinking(false); };
  }, [st, level, over]);

  const captured = useMemo(() => {
    const start: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const now: Record<string, Record<Color, number>> = {};
    for (const t of Object.keys(start)) now[t] = { w: 0, b: 0 };
    st.board.forEach((p) => { if (p && now[p.t]) now[p.t][p.c]++; });
    const byWhite: string[] = [], byBlack: string[] = [];
    let diff = 0;
    for (const t of ['q', 'r', 'b', 'n', 'p']) {
      for (let i = 0; i < start[t] - now[t].b; i++) byWhite.push(t);
      for (let i = 0; i < start[t] - now[t].w; i++) byBlack.push(t);
      diff += (now[t].w - now[t].b) * VAL[t] / 100;
    }
    return { byWhite, byBlack, diff };
  }, [st]);

  const click = (i: number) => {
    if (st.turn !== 'w' || over || thinking) return;
    if (sel !== null) {
      const m = myMoves.find((x) => x.from === sel && x.to === i && (!x.promo || x.promo === 'q'));
      if (m) {
        setHistory((h) => [...h, st]); setSt(apply(st, m)); setLast(m); setSel(null);
        if (st.board[i] || m.ep) sfx.hit(); else sfx.click();
        return;
      }
    }
    setSel(st.board[i]?.c === 'w' ? i : null);
  };
  const reset = useCallback(() => { setSt(initial()); setHistory([]); setSel(null); setLast(null); counted.current = false; }, []);
  const undo = () => {
    if (thinking || !history.length) return;
    const back = history.length >= 2 && st.turn === 'w' ? 2 : 1;
    setSt(history[history.length - back]); setHistory(history.slice(0, -back)); setSel(null); setLast(null); counted.current = false;
  };
  const targets = sel !== null ? myMoves.filter((m) => m.from === sel) : [];
  const checkSq = inCheck(st.board, st.turn) ? kingSq(st.board, st.turn) : -1;

  return (
    <div>
      <Hud items={[['Status', status], ['Wins', wins], ['Material', captured.diff > 0 ? `+${captured.diff}` : captured.diff]]}>
        {['Easy', 'Medium', 'Hard'].map((label, i) => (
          <button key={label} type="button" aria-pressed={level === i} onClick={() => setLevel(i)}
            className={level === i ? 'btn-primary !px-4 !py-2' : 'btn-secondary !px-4 !py-2'}>{label}</button>
        ))}
        <button type="button" className="btn-secondary" onClick={undo} disabled={!history.length}><Undo2 size={16} /> Undo</button>
        <button type="button" className="btn-secondary" onClick={reset}><RotateCcw size={16} /> Restart</button>
      </Hud>
      <div className="mx-auto w-full max-w-[520px]">
        <p className="mb-1 min-h-6 text-lg leading-none" aria-label="Pieces you captured">
          {captured.byWhite.map((t, i) => <span key={i} className="text-neutral-800 dark:text-neutral-200">{GLYPH[t]}</span>)}
        </p>
        <div className="grid grid-cols-8 overflow-hidden rounded-2xl shadow-lg ring-1 ring-black/20" data-testid="chess-board" role="grid" aria-label="Chess board">
          {st.board.map((p, i) => {
            const [r, f] = rc(i);
            const light = (r + f) % 2 === 0;
            const isTarget = targets.some((m) => m.to === i);
            return (
              <button key={i} type="button" role="gridcell" data-square={i}
                aria-label={`${'abcdefgh'[f]}${8 - r}${p ? ` ${p.c === 'w' ? 'white' : 'black'} ${p.t}` : ''}`}
                onClick={() => click(i)}
                className={`relative aspect-square text-[clamp(22px,7vw,40px)] leading-none transition ${
                  i === checkSq ? 'bg-red-400' : sel === i ? 'bg-yellow-300' : last && (last.from === i || last.to === i) ? (light ? 'bg-yellow-200' : 'bg-yellow-500/70') : light ? 'bg-[#f0d9b5]' : 'bg-[#b58863]'
                }`}>
                {f === 0 && <span className={`absolute left-0.5 top-0.5 text-[10px] font-bold ${light ? 'text-[#b58863]' : 'text-[#f0d9b5]'}`}>{8 - r}</span>}
                {r === 7 && <span className={`absolute bottom-0.5 right-0.5 text-[10px] font-bold ${light ? 'text-[#b58863]' : 'text-[#f0d9b5]'}`}>{'abcdefgh'[f]}</span>}
                {isTarget && <span className={`absolute inset-0 m-auto ${p ? 'h-[86%] w-[86%] rounded-full border-4 border-emerald-600/70' : 'h-[30%] w-[30%] rounded-full bg-emerald-600/50'}`} aria-hidden />}
                {p && <span className={p.c === 'w' ? 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.9)]' : 'text-neutral-900 drop-shadow-[0_1px_0_rgba(255,255,255,0.35)]'}>{GLYPH[p.t]}</span>}
              </button>
            );
          })}
        </div>
        <p className="mt-1 min-h-6 text-lg leading-none" aria-label="Pieces computer captured">
          {captured.byBlack.map((t, i) => <span key={i} className="text-neutral-500">{GLYPH[t]}</span>)}
        </p>
        {over && (
          <div className="mt-3 rounded-2xl bg-gradient-to-r from-pink-600 to-violet-600 p-4 text-center font-bold text-white">
            {status}
            <button type="button" className="btn-secondary ml-3" onClick={reset}>Play again</button>
          </div>
        )}
        <p className="mt-2 text-center text-xs opacity-60">You play White. Tap a piece, then a highlighted square. Promotion is automatic to Queen.</p>
      </div>
    </div>
  );
}
