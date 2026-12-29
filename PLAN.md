# Mika Games — Plan & Log

Free browser games by Kazi Abir, sibling of Mika Tools. 100% client-side, no downloads/sign-up/ads.
Live target: https://kaziabirdev.github.io/Mika-Games/ (repo kaziabirdev/Mika-Games, Pages via Actions).
Rules: one game at a time, finish + playtest-verify before the next; professional quality; global English-first;
no fake ratings/counts; inspired-by competitors, never copied; Mika identity (gradient M, pink→violet, dark premium).

## Competitor analysis (2026-12-19, web research)
- **CrazyGames** (4,500+ games): dark UI, left category sidebar, "Continue playing" (recently played),
  "Top picks for you", Featured/New sections, activity-based discovery ("With friends", "5-minute fun",
  "Just relax"), game pages with description/ratings/controls/related, fullscreen, favorites with account,
  mobile bottom nav (Home/Search/My games/Login), video/banner ads.
- **Poki** (~1,500 curated): tile feed like an app store, categories as tiles, search-first discovery,
  strict quality bar: small file size, instant entry into gameplay, ESC/space pause, visual tutorials,
  adaptive controls (touch on mobile, keyboard hints on desktop), thumbnails = one clear foreground object,
  high contrast, no text, readable at small size; animated hover thumbnails; fullscreen case-by-case.
- **Y8** (100,000+): huge catalog + Flash archive, 30+ languages, optional account = cloud saves,
  achievements, leaderboards, favorites/history; filters by genre/session/input/multiplayer; 2-player hub.
- **Kongregate**: badges/achievements/chat identity, Badge of the Day, idle/RPG strength, Kreds currency.
- **Armor Games**: strategy/idle/tower-defense curation, ratings + play counts on every game, Game of the Day, quests/forums.
- **Cool Math Games**: kids/school trust, hand-picked logic games, written instructions, level-based stopping points, minimal data collection, paid ad-free option.
- **Miniplay**: category-grid portal, Spanish-language strength, ratings/tags per game (general portal pattern).

### Patterns adopted for Mika Games (inspired, not copied)
1. Instant play: game page = play area first, one Play button, no interstitials/ads (our edge: truly ad-free).
2. Discovery: hero search + category cards + filter chips + Ctrl+K; thumbnails = one big emoji on a
   saturated gradient (reads at small size, zero asset weight), hover lift.
3. Retention without accounts: Recently Played ("Continue playing"), Favorites, local high scores,
   "Your rating" stars (local only — never fake aggregate ratings).
4. Game page: breadcrumb, controls chip, HUD (score/best), pause/restart, fullscreen, share button,
   How to play, related games in category, Buy Me a Coffee tasteful in header/footer only.
5. Mobile: touch controls per game (swipe/tap/on-screen pads), responsive boards, no overflow,
   big touch targets; keyboard hints shown on desktop.
6. Commercial-grade basics: per-game SEO (title/meta/canonical/OG/VideoGame JSON-LD), sitemap, fast
   lazy chunks per game, PWA + offline service worker, dark mode, sound toggle (WebAudio, mutable).
7. Trust: honest privacy (scores local), About/Contact/Privacy/Terms, cross-link Mika Tools.

## Architecture
Vite + React + TS + Tailwind 4, react-router (basename from BASE_URL, dynamic Pages base),
registry-driven (`src/registry/games.ts`, lazy per-game chunks), `scripts/postbuild.mjs` prerenders
SEO HTML + sitemap/robots/404 (keep game list in sync there), shared `Hud`/`GameShell`,
`src/lib/game.ts` (WebAudio sfx, high scores, favorites, rAF/keys helpers).

## Batch 1 — Foundation + 10 games (in progress, one at a time)
- [x] Foundation: layout/mega-menu/search/theme/sound, home, categories, info pages, postbuild SEO, e2e harness (route interception)
- [x] 1. Snake — canvas, speed ramp, swipe+keys+d-pad, verified playtest + screenshot
- [x] 2. 2048 — built + playtest-verified
- [x] 3. Minesweeper — built + playtest-verified
- [x] 4. Memory Match — built + playtest-verified
- [x] 5. Breakout — built + playtest-verified
- [x] 6. Flappy Flight — built + playtest-verified
- [x] 7. Tic-Tac-Toe — built + playtest-verified
- [x] 8. Sudoku — built + playtest-verified
- [x] 9. Pong — built + playtest-verified
- [x] 10. Block Stack — built + playtest-verified
- [x] Full e2e 46/46 + mobile overflow 0 + screenshots, README, GitHub Actions workflow (.github/workflows/deploy.yml)
- Note: Action category removed for Batch 1 (would be empty); re-add in Batch 2 with action games. Categories now: Arcade 3, Puzzle 4, Board & Card 1, Classic 2.

## Batch 2 — +10 games = 20 total (done 2026-12-19 night, one at a time, each playtest-verified)
- [x] 11. Chess — full legal moves/castling/en passant/promotion, negamax AI (3 levels), captured pieces, undo; e4 + AI reply verified
- [x] 12. Solitaire (Klondike) — draw-1, click-move stacks, double-click/Auto foundation, hint, undo, timer
- [x] 13. Space Shooter — waves, 3 enemy types (boss shoots back), power-ups ⚡🛡️❤️, lives
- [x] 14. Lane Racer — 3-lane traffic dodge, speed ramp, near-miss +25, coins +50, never walls off all lanes
- [x] 15. Coin Quest (platformer) — 3 levels, coyote-time jump, coins, stomp enemies, spikes, flag; camera snap on respawn
- [x] 16. Tower Defense — S-path, Arrow/Cannon(splash)/Frost(slow), sell 70%, 2x speed, boss every 5 waves
- [x] 17. Word Search — 4 themes, 10 words, 4 directions, drag select, hint, timer
- [x] 18. Sliding Puzzle — 3x3/4x4, shuffle by valid moves (always solvable), multi-tile slide, swipe/arrows
- [x] 19. Bubble Shooter — hex grid, match-3 pop, floating drop bonus, ceiling descends every 6 shots, next bubble
- [x] 20. Simon Says — tones+colours, rising speed, strict mode, Q/W/A/S keys
- Action category restored. Categories: Arcade 4, Puzzle 6, Board & Card 3, Classic 3, Action 4 = 20.
- Full e2e expanded: 84/84 passed, 0 console errors, mobile overflow 0 on home + 14 game pages.
  Build clean (tsc + vite + postbuild: 20 games, 5 categories, sitemap 30 URLs).
- tests/pt.mjs = per-game quick playtest helper used during Batch 2.

## Batch 3 — +10 games = 30 total (done 2026-12-19 night, one at a time, each playtest-verified)
- [x] 21. Checkers — forced captures, multi-jumps, kings, minimax AI (3 levels) + 2P; AI reply verified
- [x] 22. Blackjack — chips/betting, hit/stand/double, dealer soft-17, BJ pays 3:2; payout math verified (75 bet → +75)
- [x] 23. Maze Muncher — original maze, 4 ghost AIs (chase/ambush/flank/shy), scatter/chase modes, power pellets, cherry, tunnel
- [x] 24. Asteroid Blaster — rotate/thrust/drift, splitting rocks (20/50/100), hyperspace, waves, touch buttons
- [x] 25. Fruit Slice — swipe blade trail, halves+juice, bombs −life, combo bonuses; difficulty balanced after playtest
- [x] 26. Stack Tower — timing drops, overhang slice + falling cut-off, perfect +25 & regrow, camera scroll
- [x] 27. Nonogram (chosen over Crossword for quality) — 8 hand-designed pictures, drag paint, cross mode, hints, mistake/time tracking
- [x] 28. Connect Four — drop animation, win-line highlight, minimax AI (3 levels) + 2P
- [x] 29. Whack-a-Mole — 45s, golden +50, bombs −50, combo scoring, levels/speed ramp, keys 1–9
- [x] 30. Typing Speed — falling words, 60s, live WPM/accuracy, danger zone, rising speed/length
- Categories: Arcade 7, Puzzle 8, Board & Card 6, Classic 4, Action 5 = 30. Sitemap 40 URLs.
- Full e2e expanded: 107/107 passed, 0 console errors, mobile overflow 0 on home + 24 game pages.
  Build clean (tsc + vite + postbuild: 30 games, 5 categories, sitemap 40 URLs).

## Batch 4 — +10 games = 40 total (done 2026-12-19 night, one at a time, each playtest-verified)
- [x] 31. Ludo — real 15x15 board/52-square track, 4 tokens, 6 to leave base, captures, safe ⭐ squares,
      home column + exact finish, extra roll on 6/capture/finish; You vs 1/3 CPU or 2/4 local players
- [x] 32. Reversi — legal-move hints, pass rule, positional minimax AI (3 levels) + 2P
- [x] 33. Sky Hopper — bounce platforms (normal/moving/breakable/spring), edge wrap, stars +50, height score
- [x] 34. Rhythm Runner — one-button neon runner, 3 levels, spikes/blocks/bounce pads, progress %, instant retry
- [x] 35. Archery — 10 arrows, arm sway, wind drift, ring scoring to 100, stuck arrows
- [x] 36. Mahjong Solitaire — 104 layered tiles, reverse-removal deal (always solvable), hint/shuffle/undo
- [x] 37. Water Sort — scramble-from-solved levels, undo, one extra tube, level progression
- [x] 38. Color Match — Stroop reaction game, 45s, streak + speed bonuses, keys 1-4
- [x] 39. Air Hockey — puck physics with paddle-velocity transfer, CPU attack/defend AI, first to 7
- [x] 40. Penalty Kick — 5 penalties, placement risk (post/miss), keeper dive AI, confetti, record tracker
- New Sports category (Archery, Air Hockey, Penalty Kick). Categories: Arcade 8, Puzzle 10,
  Board & Card 8, Classic 5, Action 6, Sports 3 = 40. Sitemap 51 URLs.
- Full e2e expanded: 133/133 passed, 0 console errors, mobile overflow 0 on home + 34 game pages.
  Build clean (tsc + vite + postbuild: 40 games, 6 categories, sitemap 51 URLs).

## Batch 5 — +10 games = 50 total (done 2026-12-20 night, one at a time, each playtest-verified)
- [x] 41. Backgammon — full rules (bar entry, hits, blocked points, bear-off exact/higher-die),
      heuristic CPU (pip/blot/hit evaluation), undo, doubles = 4 moves; 3 full turns verified, hit observed
- [x] 42. Dominoes — double-six, boneyard draws, both-ends choice, blocked-round pip scoring,
      CPU sheds heaviest tile; full round won +18 in playtest
- [x] 43. Taxi Dash — top-down city grid, passenger→flag fares (+12s), traffic crashes −30,
      coins +25, direction arrow, touch pedals; coins collected in playtest
- [x] 44. Zombie Lane — 5-lane shooter, normal/fast/tank zombies, pistol + splash shotgun,
      coin economy (shells/repair), wave scaling; kills verified (score 160)
- [x] 45. Jewel Match — match-3 cascades xN, match-4/5 bonuses + extra move, level targets,
      no-move shuffle, hint, drag + keyboard cursor; 750 pts in 5 swaps
- [x] 46. Pipe Connect — generated levels (Hamiltonian-path split = guaranteed solvable),
      5×5→7×7, pipe cutting, fill-all win, solution hint; pair connected in playtest
- [x] 47. Lights Out — 5 levels 3×3→6×6, scramble-by-presses (always solvable),
      GF(2) Gaussian-elimination solver hints; solver verified
- [x] 48. Hangman — 6 categories × 10-12 words, SVG gallows, streaks, hint −30, physical keyboard
- [x] 49. Bowling — aim/power/spin meters, hook physics, pin chain reactions (tuned: strikes
      earned, not automatic), full 10-frame scoring incl. 10th-frame bonus balls + scorecard
- [x] 50. Mini Golf — 9 holes (par 29), drag-putt physics, wall bounces, water +1 penalty,
      sand friction, lip-outs, scorecard; strokes verified
- Categories: Arcade 8, Puzzle 13, Board & Card 10, Classic 6, Action 8, Sports 5 = 50. Sitemap 61 URLs.
- tests/pt5.mjs = Batch 5 per-game playtests (all 10 passed, 0 errors, screenshots reviewed).

## Batch 6 — +10 games = 60 total (done 2026-12-20, owner chose more games before publishing)
- [x] 51. Spider Solitaire — 1-suit, 10 columns, 5 stock deals, descending-run moves, K-A sweep, undo/hint/timer
- [x] 52. Yahtzee — 5 dice, hold, 13 categories, upper bonus +35, extra-Yahtzee +100
- [x] 53. Balloon Pop — 60s canvas, golden +50, bomb -30, combo streaks, rising speed
- [x] 54. Cave Flyer — hold-to-climb helicopter, narrowing cave, pillars, distance score
- [x] 55. Worm Arena — 7 AI worms, pellets, boost costs length, head-crash deaths, kills
- [x] 56. Tank Battle — WASD drive + mouse turret, enemy waves, destructible brick walls, 3 lives
- [x] 57. KenKen — generated 4x4 Latin-square cages (+/x/-/÷), conflict marks, solver-free rule win, hints
- [x] 58. Word Guess — 5-letter word in 6 tries, duplicate-letter-correct judging, streaks, 240-word list
- [x] 59. Basketball Hoops — drag-back shots, moving hoop, rim/board physics, swish 3 / basket 2, 60s
- [x] 60. Mini Pool — 10-ball rack, drag-back cue with guide+power, elastic physics, pockets, scratch penalty
- Categories: Arcade 10, Puzzle 15, Board & Card 12, Classic 6, Action 10, Sports 7 = 60. Sitemap 71 URLs.

## Batch 7 — +10 games = 70 total (done 2026-12-20, one at a time, each playtest-verified)
- [x] 61. FreeCell — 8 cascades, 4 free cells, supermove capacity, safe auto-home, undo/hint/timer
- [x] 62. Gin Rummy — vs CPU, exact meld/deadwood solver, knock/gin/undercut, simplified scoring labelled, match to 100
- [x] 63. Barrel Climb — slanted girders, ladders, ape throws barrels (ladder drops), jump bonus, levels
- [x] 64. Road Crosser — traffic lanes + river logs/diving turtles, 5 home bays, timer, levels
- [x] 65. Star Defender — formation + diving aliens, bosses, bonus star double-shot, waves
- [x] 66. Ninja Runner — endless rooftops, double-jump/slide, birds/barriers/coins, 3 hearts, parallax
- [x] 67. Futoshiki — generated 5x5 Latin square + inequalities (solvable by construction), 3 difficulties, conflicts/hints
- [x] 68. Crossword — 3 hand-made themed mini puzzles, entries derived+verified from placements, check/reveal
- [x] 69. Cricket Batting — 2 overs, speed/line/length/swing, timing+aim outcomes, chase target or free scoring
- [x] 70. Table Tennis — spin/smash/chop, net + double-bounce rules, first to 11 win-by-2, 3 CPU levels
- Categories: Arcade 12, Puzzle 17, Board & Card 14, Classic 6, Action 12, Sports 9 = 70. Sitemap 81 URLs.
- tests/pt7.mjs = Batch 7 playtests (26/26). Bug found in full e2e: cricket aim buttons overflowed
  mobile by 45px — fixed with min-w-0/smaller padding, re-verified 0 overflow.

## Batch 8 — +10 games = 80 total (done 2026-12-20, one at a time, each playtest-verified)
- [x] 71. Hearts — vs 3 CPU, rotating pass, follow suit, first-trick/no-points, hearts-broken,
      Q♠=13, shoot the moon −26, match to 100
- [x] 72. Gomoku — 15×15 five-in-a-row, pattern-scoring AI (open fours/threes, double threats), 3 levels
- [x] 73. Centipede — splitting chains, shot segments→mushrooms, spider (300/600/900), flea, levels
- [x] 74. Territory (Qix-style) — flood-fill claim, slow-draw ×2, border sparks, 75% target, 2 Qix at L4+
- [x] 75. Maze Bomber — cross flames + chain reactions, hidden door, power-ups, chaser AI, timer
- [x] 76. Jetpack Dash — hold-to-thrust, zappers (4 angles), coin shapes, shield bubbles, rising speed
- [x] 77. Kakuro — hand-verified base puzzle, clue sums computed, rule-based win, 3 levels, hints
- [x] 78. Sokoban — 6 hand-designed warehouses, all BFS-solver-verified, undo, dead-corner warning
- [x] 79. Darts 501 — real board order/doubles/trebles/bull, sway aim, bust rule, exact finish (labelled), 3 CPU levels
- [x] 80. Badminton — shuttle drag, clear/drop/jump-smash, net collision, rally scoring to 11 win-by-2, 3 CPU levels
- Categories: Arcade 14, Puzzle 19, Board & Card 16, Classic 6, Action 14, Sports 11 = 80. Sitemap 91 URLs.
- tests/pt8.mjs = Batch 8 playtests (25/25). Bugs found/fixed: Sokoban L6 not solver-verified in
  budget → redesigned smaller and verified; Darts bust round-start score for next player fixed.

## Batch 9 — +10 games = 90 total (done 2026-12-20, one at a time, each playtest-verified)
- [x] 81. Spades — CPU partner vs 2 CPU, bidding with suggested bid, follow suit, spades trump/broken,
      simplified scoring labelled (no Nil/bags), first team to 300
- [x] 82. Mancala — Kalah rules, extra turn, opposite-pit capture, alpha-beta CPU (3 levels) + 2P
- [x] 83. Tunnel Digger — dig tunnels, pump monsters to pop (deeper = more), falling rocks +1000,
      phasing monsters, bonus vegetable, levels
- [x] 84. Gem Cave — dig/collect quota/open exit, boulder+gem gravity and rolling, pushable boulders,
      firefly wall-followers, crush bonus, timer + time bonus, levels
- [x] 85. Jungle Commando — run-and-gun, 8-way aim, crouch, spread-shot power-up, soldiers/runners/
      turrets, fortress core boss per stage, one-hit lives
- [x] 86. Monster Horde — arena survival, auto-fire wand, XP gems + magnet, level-up choice of
      3 upgrades (8 kinds), elites, scaling horde, survival timer
- [x] 87. Hitori — generated from a valid solution (no-adjacent shading, connected whites),
      rule-based win, shade/circle marks, check + hints, 5x5/6x6/8x8
- [x] 88. Rush Hour — generated puzzles BFS-verified solvable with optimal move count,
      drag + keyboard, undo, hint plays next optimal move, 5 levels
- [x] 89. Volleyball — 1v1 beach, bump/set/spike, 3-touch rule, net/out/four-touch calls,
      rally scoring to 11 win-by-2 cap 15, 3 CPU levels
- [x] 90. Skateboard Halfpipe — pendulum pump physics, lip launches, 4 timed tricks (bail if
      unfinished), combo multiplier, 90s runs, level targets +25s
- Categories: Arcade 16, Puzzle 21, Board & Card 18, Classic 6, Action 16, Sports 13 = 90. Sitemap 101 URLs.
- tests/pt9.mjs = Batch 9 playtests (27/27); tests/pt9-deep.mjs = deep playtests (12/12):
  Spades full hand, Mancala full game, Hitori solved, Rush Hour solved via optimal hints,
  Monster Horde level-up + upgrade pick, Volleyball point, longer sessions for the rest.
- Bugs found/fixed: Rush Hour generation took ~31s (naive BFS) → bitmask BFS, load+hint ~1.6s;
  Rush Hour exit arrow overflowed mobile by 36px → fixed; Skateboard blind trick timing bailed
  repeatedly in e2e → 70%-complete trick grace + stronger pump + mode-aware playtest; Fruit Slice e2e flake (fruit apex too low, 3 misses before a slice)
  → higher launches, wider slice tolerance, zigzag playtest with retry (verified 3/3 isolated).

## Later (owner direction needed)
- Publish (repo + Pages), Search Console/Bing, GoatCounter for games, promo brief

## Roadmap to 500 games (owner target, set 2026-12-20)
Long-term target: **500 games total**. Build slowly, one game at a time, test properly,
keep increasing level/difficulty depth, keep optimizing. Never rush or lower quality
to chase the count — quantity is no proof of quality.

### Category expansion plan (target mix at 500)
- Arcade ~90 · Puzzle ~110 · Board & Card ~70 · Classic ~50 · Action ~90 · Sports ~50
- New categories to add as they earn real depth (never empty): Racing, Strategy,
  Word, Kids, Multiplayer (same-device), .io-style, Idle/Clicker, Music/Rhythm.
  A category launches only with 3+ finished games in it.
- Grow by batches of 10 (one category focus or mixed), each batch fully tested
  before the next starts. Variants count only when gameplay genuinely differs
  (new rules/mechanics), never reskins with a new name.

### Quality gate per game (all must pass before it counts)
- Fully playable start→finish: win/lose or score loop, pause/restart, game-over flow.
- Real input tested: keyboard + touch/mouse, state actually changes, output sensible,
  edge input checked (empty, zero, spam clicks, resize, dark mode).
- Score + localStorage best, sound (mutable, no assets), How to play, registry
  metadata + SEO prerender entry, emoji-gradient thumbnail.
- No placeholder, stub, mock output or "coming soon" card. Anything that cannot be
  made fully playable is removed/replaced, not shipped half-done.
- Level/difficulty progression: every game has rising difficulty (levels, speed,
  waves, AI strength, or board size) and depth to replay — difficulty options
  where the genre expects them (board/card vs computer: Easy/Medium/Hard).

### Performance budget
- Per-game lazy chunk (target < 15 kB gzip each); homepage loads no game code.
- Homepage stays light at any catalog size: cap rendered cards per section,
  search filters the registry, images are CSS/SVG/emoji only (no heavy assets).
- Canvas games: devicePixelRatio-aware where it matters, dt-clamped RAF loop,
  no per-frame React state storms (refs for simulation, state for HUD).
- Full e2e must stay practical: play-check every game each batch; if suite time
  grows, split per-category suites but never drop a game from coverage.

### Batch reporting format
After every batch report: running total count (e.g. 60/500), category counts,
exact test result (e.g. e2e 187/187 passed, 0 console errors), bugs found/fixed,
what was NOT tested, and the next batch plan. Publish only on owner approval.

## Batch 10 — +10 games = 100 total (done 2026-12-20, slow pace, one at a time, deep playtests)
- [x] 91. Crazy Eights — vs CPU, wild 8s with suit choice, draw-two 2s, skipping Queens,
      hand-value scoring, match to 200; deep session played toward round end
- [x] 92. Nine Men's Morris — place/slide/fly, mills + protected-piece removal rule,
      minimax CPU (3 levels) + 2P, keyboard cursor
- [x] 93. Missile Command — 6 cities + 3 bases, chain explosions, MIRVs, bombers,
      score multiplier, bonus city every 10,000
- [x] 94. Lunar Lander — rotation/thrust physics, x2/x3/x5 pads, fuel bonus, wind from L2, 3 landers
- [x] 95. Desert Strike — run-and-gun, grenades (boss shells hurt only the player),
      POW rescues, heavy machine gun, tank boss per stage
- [x] 96. Neon Arena — twin-stick (mouse + dual touch sticks), chasers/wanderers/
      spinners (split into minis)/weavers (dodge bullets), geom multiplier, bombs
- [x] 97. Slitherlink — generated from a real single loop (degree+connectivity verified),
      rule-based win (any valid loop), cross mode, hints, 5x5/7x7/9x9; solved end-to-end in test
- [x] 98. Bridges (Hashiwokakero) — generated connected solution, no-crossing enforced,
      counts + connectivity win check, hints, 7x7/9x9/11x11; solved end-to-end in test
- [x] 99. Ice Hockey — 3v3 + goalies, control switching, body-check steals, faceoffs,
      2-minute clock, 3 CPU levels; CPU scored in playtest (AI works)
- [x] 100. Boxing — jab/hook/block/dodge, stamina, counters +45%, knockdowns + count,
      3 rounds, judges' decision, 3 CPU levels
- Categories: Arcade 18, Puzzle 23, Board & Card 20, Classic 6, Action 18, Sports 15 = 100. Sitemap 111 URLs.
- tests/pt10.mjs = Batch 10 playtests incl. deep: Slitherlink + Bridges solved fully,
  Crazy Eights long session, Morris placement phase.
- Bugs found/fixed: Crazy Eights mobile overflow 17px (smaller cards, wrapping CPU row);
  Desert Strike boss shells originally damaged enemies/boss (friendly fire) → foe-flagged;
  damageBoss used before declaration (moved); Neon Arena TS kind narrowing; Boxing TS action narrowing.

## Batch 11 — +10 games = 110 total (done 2026-12-20, slow pace, deep playtests)
- [x] 101. Color Cards — Uno-style vs CPU, skip/reverse/+2/wild/wild+4, ONE! shout
      penalty, colour choice, match to 300; deep session played
- [x] 102. Xiangqi — full Chinese Chess rules (palace, river, hobbled horse,
      cannon screen, elephant eye, flying generals), negamax AI 3 depths, undo;
      cannon capture + CPU reply verified
- [x] 103. Brick Breaker DX — 5 patterned layouts, 2–3 hit + steel bricks,
      power-ups (wide/multi-ball/laser/slow/life), sticky launch
- [x] 104. Planet Defender — Defender-style wrap world + radar, abduction/rescue,
      mutants, smart bombs, waves
- [x] 105. Shadow Ninja — 3-stage platformer, double-jump, katana slash,
      shuriken, archers/bats/patrols, scrolls, torii goals
- [x] 106. Castle Defense — gravity-arrow archer defense, gold economy,
      multi-shot/damage/repair/oil upgrades, runner/soldier/sapper/ogre waves
- [x] 107. Akari — generated from a real solution (walls added only while the
      solution stays valid), numbered walls, hints/check, 7/9/11; solved in test
- [x] 108. Kuromasu — generated from a valid connected shading, visibility
      clues, hints/check, 6/8/10; solved in test
- [x] 109. Tennis — top-down, real 15/30/40 + deuce/advantage, games to 3,
      bounce target, aim/timing quality, 3 CPU levels
- [x] 110. F1 Racing — closed Catmull-Rom circuit, 3 laps vs 5 AI (curvature
      braking, mild rubber-banding), live position, lap timing, off-track drag
- Categories: Arcade 20, Puzzle 25, Board & Card 22, Classic 6, Action 20,
  Sports 17 = 110. Sitemap 121 URLs.
- tests/pt11.mjs = Batch 11 deep playtests (25/25): Akari + Kuromasu solved
  end-to-end, Xiangqi capture, long sessions, mobile overflow 0 on all 10.
- Bugs found/fixed: Brick Breaker DX laser/drop handlers referenced
  damage/applyPower before declaration (TDZ) — reordered before first build;
  Castle Defense unused variable caught by tsc; full e2e first run 306/307
  (Skateboard blind-trick flake, score=0) — e2e now scores clean airs and
  the isolated check passed 3/3; all 110 games + mobile overflow verified.

## Batch 12 — +10 games = 120 total (done 2026-12-20, slow pace, deep playtests)
- [x] 111. President — vs 3 CPUs, equal-rank sets, 2s highest, four-of-a-kind
      Revolution flips rank order, finish points 3/2/1/0, match to 10
- [x] 112. Seega — Egyptian 5×5, 2-at-a-time placement (centre safe/empty),
      orthogonal slides, sandwich captures, 3 CPU levels; full placement +
      movement played in test
- [x] 113. Vector Tunnel — Tempest-style rim shooter, flippers/spikers/
      tankers, spikes, superzapper, 5 tunnel shapes, rim-walkers
- [x] 114. Robot Arena — Robotron twin-stick (WASD + arrows/mouse/dual
      touch sticks), grunts/enforcers/hulks/electrodes/brains, human rescues
- [x] 115. Robot Hero — Mega Man-style platformer, 3 stages, charge shot,
      slide, E-tanks, spikes/pits, boss per stage with HP bar + arena lock
- [x] 116. Garden Defense — PvZ-style lane defense, sun economy, 6 plants
      (sunflower/peashooter/snow/repeater/wall-nut/cherry), cone/bucket/fast/
      flag zombies, lawn mowers, 5 levels of waves
- [x] 117. Sudoku X — diagonals must hold 1–9, unique-solution generation
      (MRV solver), notes/hints/mistakes, 3 difficulties
- [x] 118. Hex Mines — honeycomb Minesweeper (6 neighbours), first-click
      safe clearing, flag mode, chording, 3 sizes
- [x] 119. Snooker — vs CPU, 15 reds alternating colours with respots,
      colour-order finish, fouls (min 4), break scoring, 3 CPU levels
- [x] 120. Moto Racing — pseudo-3D highway racer, traffic weaving, near-miss
      combo, wheelie double points, checkpoint time extensions
- Categories: Arcade 22, Puzzle 27, Board & Card 24, Classic 6, Action 22,
  Sports 19 = 120. Sitemap 131 URLs.
- tests/pt12.mjs = Batch 12 deep playtests; e2e extended to all 120 games
  + mobile overflow.
- Verification: tsc clean; build clean (120 games, sitemap 131 URLs, double
  base path 0; largest new chunk robot-hero ~4.9 kB gzip);
  tests/pt12.mjs 29/29 passed; full e2e 330/330 passed, 0 console/page
  errors, mobile overflow 0 on home + all 120 game pages.
- Bugs found/fixed: postbuild catalog was still at 110 after registry hit
  120 (added 10 SEO entries; sitemap 121→131); Vector Tunnel unused param
  (tsc); Garden Defense HOME label overlapped mower emoji (moved);
  President card-back glyph rendered as tofu in headless (CSS card backs).
- Not tested: live site (unpublished), real-device touch, full-length
  sessions (President match to 10, Snooker full frame, Garden level 5,
  Robot Hero stage 3 boss) — deep sessions played, endings reasoned.

## Batch 13 — +10 games = 130 total (done 2026-12-20, slow pace, deep playtests)
- [x] 121. Durak — 36-card Russian game vs CPU (3 levels): attack/defend,
      trump suit, throw-ins matching table ranks, bout limit, take-or-beat,
      refill attacker-first, lowest-trump first attacker; deep session played
      to a win (deck empty, card conservation checked)
- [x] 122. Fanorona — 9×5 Madagascar board, approach/withdrawal line
      captures, compulsory capture, chains with visited-point rule, 3 CPU
      levels; deep session played to completion
- [x] 123. Sky Joust — flap knight duels, higher-lance-wins, eggs that hatch
      into stronger knights, Bounder/Hunter/Shadow Lord waves, lava pit
- [x] 124. Marble Maze — isometric tilt-maze, momentum physics, 5 seeded
      courses (solvable by construction, hazard-free path guaranteed),
      gems/holes/acid, checkpoint-free timer + finish bonus
- [x] 125. Vampire Castle — Castlevania-style whip platformer, 3 stages,
      candles/hearts/axes, skeletons/zombies/bats, teleporting Vampire Lord
      boss with fireballs, sealed door until boss falls
- [x] 126. Base Commander — mini RTS (honest scope): crystal income,
      Barracks/Refinery/Turret building, Troopers/Tanks, drag-box selection,
      enemy waves, 3 missions, destroy-the-HQ win
- [x] 127. Calcudoku — 5×5/6×6/7×7 arithmetic cages (+/−/×/÷) generated
      from a Latin-square solution, rule-based win, cage state colours, hints;
      solved end-to-end in test
- [x] 128. Shikaku — rectangle-division puzzles 6×6/8×8/10×10 generated by
      recursive slicing (solution guaranteed), drag-to-draw, hints;
      solved end-to-end in test (64/64 covered)
- [x] 129. Baseball — 3-inning game: bat the top (fast/curve/changeup,
      timing + aim height, take balls), pitch the bottom (pitch choice +
      target), real count/walks/bases/outs, extra innings if tied
- [x] 130. Snowboard Downhill — pseudo-3D carving, slalom gates, ramps with
      spin/grab tricks and clean-landing combo, checkpoints, trees/rocks
- Categories: Arcade 24, Puzzle 29, Board & Card 26, Classic 6, Action 24,
  Sports 21 = 130. Sitemap 141 URLs.
- tests/pt13.mjs = Batch 13 deep playtests (25/25): Durak played to a win,
  Fanorona to completion, Calcudoku + Shikaku solved fully, Baseball scored
  runs, mobile overflow 0 on all 10.
- Verification: tsc clean; build clean (130 games, sitemap 141 URLs, double
  base path 0; largest new chunk vampire-castle ~6.0 kB gzip);
  tests/pt13.mjs 25/25 passed; full e2e 350/350 passed, 0 console/page
  errors, mobile overflow 0 on home + all 130 game pages.
- Bugs found/fixed: hand-drawn Marble Maze maps had unreachable goals
  (BFS check caught 4/5) → seeded maze generator with guaranteed
  hazard-free path + per-level tile scaling for 17×17; Vampire Castle spike
  pits were instant-death falls → spike floor + damage-and-bounce;
  Calcudoku unused param (tsc); Fanorona test assertion corrected (CPU
  legitimately captured all pieces vs random play on Medium).
- Not tested: live site (unpublished), real-device touch, full-length
  sessions (Base Commander mission 3 / enemy HQ kill, Baseball full
  3 innings + pitching half deep, Vampire Castle stage 3 boss kill,
  Marble Maze levels 4–5 completion) — deep sessions played, endings
  reasoned.

## Batch 14 — +10 games = 140 total (verified 2026-12-21)
- [x] 131. Teen Patti — seen-hand vs 3 CPUs, 3 betting rounds, call/raise/fold,
      Trail>Pure Sequence>Sequence>Colour>Pair, chips carry across hands
- [x] 132. Konane — Hawaiian checkers, every move a capturing jump, chains,
      no legal jump loses
- [x] 133. Vector Tanks — Battlezone-style wireframe first-person tank, radar,
      cover objects, kill-quota waves
- [x] 134. Highway Patrol — Spy Hunter-style road combat, oil slicks,
      civilian penalty, weapons van rendezvous
- [x] 135. Dungeon Blaster — Doom-style raycaster, 3 floors, key + exit
      portal, minimap, health/ammo
- [x] 136. Empire Builder — AoE-lite mini RTS (honest scope): gather, build,
      advance ages, army, raze enemy keep, 3 missions
- [x] 137. Tapa — connected black wall, clue run-lengths, no 2x2 black;
      solved end-to-end in test
- [x] 138. Heyawake — rooms, no touching blacks, white connectivity,
      numbered rooms exact; solved end-to-end in test
- [x] 139. American Football — play-calling + timing meter, 4 quarters,
      downs/field position/clock, overtime
- [x] 140. Curling — aim/curl/power/sweep, takeouts, 4 stones x 4 ends
- Categories: Arcade 26, Puzzle 31, Board & Card 28, Classic 6, Action 26,
  Sports 23 = 140. Sitemap 151 URLs.
- Verification (resumed after interruption): tsc clean; build clean
  (140 games, sitemap 151, double base path 0; largest new chunk
  empire-builder ~7.7 kB gzip); tests/pt14.mjs 28/28 passed (deep:
  Empire train/build/gather/attack, Tapa + Heyawake solved, Football
  progressed to Q2, Curling both sides threw); full e2e 370/370 passed,
  0 console/page errors, mobile overflow 0 home + all 140 game pages.
- Bugs found/fixed this verification: e2e Tapa check expected >20 decided
  from one hint (hint decides one cell; screenshot showed hint working) ->
  5 hints, decided must increase; e2e Curling throw button below fold so
  mouse missed -> scrollIntoView + longer hold; e2e Vector Tunnel blind
  sweep flake (score 0 in 8s) -> sweep until score, capped ~22s.
  No game-code bugs found; all three were test-harness issues.
- Not tested: live site (unpublished), real-device touch, full-length
  sessions (Empire mission 3 / keep kill, Dungeon floor 3 escape,
  Football full game + overtime, Curling full 4 ends) — deep sessions
  played, endings reasoned.

## Batch 15 — +10 games = 150 total (verified 2026-12-21)
- [x] 141. Bridge — simplified contract choice (labelled, no full auction),
      dummy + declarer vs CPU defenders, duplicate-style scoring, first to 500;
      full hand played end-to-end in test
- [x] 142. International Draughts — 10×10, flying kings, men capture both
      ways, compulsory maximum capture, promotion only ending on last rank,
      alpha-beta CPU (3 levels) + 2P
- [x] 143. Phoenix Attack — Galaxian-style convoy, swooping divers (double
      points), flagships, hatching eggs, waves
- [x] 144. Moon Patrol — buggy over hills, jump craters, forward+up cannon,
      UFOs, checkpoint levels
- [x] 145. Alien Storm — twin-stick arena (WASD+mouse/arrows, dual touch
      sticks), chasers/spitters/splitters, boss every 5 waves, pickups
- [x] 146. Crypt Delver — turn-based roguelike, generated rooms/corridors,
      fog of war, BFS-hunting monsters, potions/gold/swords, stairs, permadeath
- [x] 147. Fillomino — solver-verified partition templates (5×5/6×6/7×7,
      dihedral transforms), rule-based win, check + hints; solved in test
- [x] 148. Word Strands — 6 themes, words snake via random Hamiltonian path
      covering all 36 letters, hint highlights a word; word found in test
- [x] 149. Rugby — run/pass/kick vs CPU defence, rucks/turnovers/interceptions,
      tries 5 + timed conversions 2, CPU attack phases, scaled 4-min clock
- [x] 150. Ski Jump — takeoff timing, lean/lift flight model, telemark
      landing, distance+style scoring, 3 jumps, bigger hills + wind
- Categories: Arcade 28, Puzzle 33, Board & Card 30, Classic 6, Action 28,
  Sports 25 = 150. Sitemap 161 URLs.
- Verification: tsc clean; build clean (150 games, sitemap 161);
  tests/pt15.mjs 20/20 passed (deep: Bridge full hand, Draughts 14 moves,
  Fillomino solved, Strands word found, Ski Jump 3 jumps scored, mobile
  overflow 0 on all 10); full e2e 390/390 passed, 0 console/page errors,
  mobile overflow 0 home + all 150 game pages. Screenshots reviewed
  (bridge, moon-patrol, crypt-delver, ski-jump, fillomino).
- Bugs found/fixed: Fillomino first generator almost always failed its
  same-size-adjacency rejection and fell back to an invalid stripe solution
  (filled grid could never win) -> replaced with solver-verified partition
  templates + transforms; re-solved end-to-end in test.
- Not tested: live site (unpublished), real-device touch, full-length
  sessions (Bridge match to 500, Draughts endgame, Alien Storm boss wave,
  Crypt depth 3+, Rugby full match) — deep sessions played, endings reasoned.

## Batch 16 — +10 games = 160 total (verified 2026-12-21)
- [x] 151. Pinochle — simplified 2-player (labelled, no auction/partnerships),
      meld (run/marriages/pinochle/around/trump 9), trump choice, must-head
      trick rules, counters, first to 100; full 12-trick hand in test
- [x] 152. Turkish Draughts — Dama 8×8, orthogonal men (never backwards),
      flying kings, compulsory majority capture chains, alpha-beta CPU
      (3 levels) + 2P
- [x] 153. Time Pilot — centred plane, rotating sky, 5 eras with kill
      quotas and time warps, parachute rescues, enemy fire from 1940
- [x] 154. Elevator Action — 8 floors, 2 lifts, escalators, red-door
      documents (3), shooting/ducking guards, garage escape, buildings level up
- [x] 155. Shadow Blade — Shinobi-style platformer, katana/shuriken,
      double jump, scrolls, 3 stages, Blade Master boss
- [x] 156. Steel Titans — mech arena, WASD+mouse, twin cannons with heat/
      overheat, homing missiles, dash, scout/sniper/brute waves, pickups
- [x] 157. Numberlink — generated from Hamiltonian snake segments
      (solution guaranteed), drag pipes with cutting, 5×5/6×6/7×7, hints;
      solved end-to-end in test
- [x] 158. Takuzu — solver-generated unique-solution binary puzzles
      6×6/8×8, equal counts, no triples, unique rows/columns; solved in test
- [x] 159. Handball — alternate attack/defend possessions, dribble past
      tackling defenders, shot clock, keeper saves both ways, 2-min match
- [x] 160. Rowing Race — alternate-stroke rhythm with timing ring,
      stamina/combo, 500m vs 3 CPU crews, 3 regatta levels
- Categories: Arcade 30, Puzzle 35, Board & Card 32, Classic 6, Action 30,
  Sports 27 = 160. Sitemap 171 URLs.
- Verification: tsc clean; build clean (160 games, sitemap 171, double
  base path 0); tests/pt16.mjs 20/20 passed (deep: Pinochle full hand,
  Dama 16 moves, Numberlink + Takuzu solved, Rowing 74m in 1st, mobile
  overflow 0 on all 10); full e2e 410/410 passed, 0 console/page errors,
  mobile overflow 0 home + all 160 game pages. Screenshots reviewed
  (pinochle, steel-titans, numberlink, rowing-race).
- Bugs found/fixed: Steel Titans cannon damage too low to kill before
  overheat in playtest (1→2, missiles 4→5); Shadow Blade touch buttons
  overflowed mobile by 43px (min-w-0 + shorter labels); 2 TS errors
  (missing fireCd init, unused param).
- Not tested: live site (unpublished), real-device touch, full-length
  sessions (Pinochle match to 100, Time Pilot era 5, Elevator building 2+,
  Shadow Blade boss kill, Handball full 2 minutes, Rowing full 500m) —
  deep sessions played, endings reasoned.

## Batch 17 — +10 games = 170 total (verified 2026-12-21)
- [x] 161. Canasta — simplified (labelled, one deck + jokers, no frozen
      pile/initial minimum), meld sets, wild 2s/jokers, canasta bonuses,
      go out, first to 500 vs CPU; 8 turns with melds in test
- [x] 162. Russian Draughts — Shashki 8×8, men capture both ways, flying
      kings, compulsory capture (no maximum rule), promotion mid-capture
      continues as king, alpha-beta CPU (3 levels) + 2P; 40 moves in test
- [x] 163. Scramble — side-scrolling jet, terrain + cave, fuel drain,
      bomb fuel tanks to refuel, missiles/bombs, sector bonus
- [x] 164. Balloon Defense — Pooyan-style elevator archer, pop wolf
      balloons, meat lures, quota levels, piglet lives
- [x] 165. Knight Quest — Ghosts 'n Goblins-style platformer, lance,
      zombies/skeletons/bats/ogres, armour-strip hits, stage gates
- [x] 166. Dragon Flight — Space Harrier-style pseudo-3D, checkerboard
      plain, pillars/bats/wyverns, boss dragon per stage
- [x] 167. Domino Pips — cover numbered board with tray dominoes, pips
      match both cells, generated from real tiling (solvable), hints;
      solved end-to-end in test
- [x] 168. Queens — LinkedIn-style, one queen per row/column/colour,
      no touching, regions grown from a solution, auto-✕ + hints;
      solved end-to-end in test
- [x] 169. Futsal — 5-a-side indoor football, dribble/pass/shoot/tackle,
      CPU pressing + keeper saves, two 60s halves
- [x] 170. Weightlifting — snatch + clean & jerk, 3 attempts each,
      pull/catch/stand timing stops, rising weights, CPU total;
      full 6-attempt competition in test
- Categories: Arcade 32, Puzzle 37, Board & Card 34, Classic 6, Action 32,
  Sports 29 = 170. Sitemap 181 URLs.
- Verification: tsc clean; build clean (170 games, sitemap 181, double
  base path 0; new chunks ≤ ~9.5 kB raw); tests/pt17.mjs 20/20 passed
  (deep: Canasta melds over 8 turns, Shashki 40 moves, Scramble 22% sector
  + score, Balloon 2 popped, Knight 3 kills, Dragon kill, Domino + Queens
  solved, Futsal played, Weightlifting full competition, mobile overflow
  0 on all 10); full e2e 430/430 passed, 0 console/page errors, mobile
  overflow 0 home + all 170 game pages. Screenshots reviewed (canasta,
  dragon-flight, queens, futsal).
- Bugs found/fixed: stale phase closure in useKeys made holding Space
  repeatedly restart Scramble/Balloon/Knight/Dragon/Futsal/Weightlifting
  (0 kills/pops) -> phaseRef pattern in all six; projectile hitboxes
  widened for low-fps frames; Dragon Flight checkerboard ground math
  broken (smearing/white gaps) -> proper perspective rows; e2e strict-mode
  duplicate "Next attempt" button; 2 TS errors in Shashki evaluate/apply.
- Not tested: live site (unpublished), real-device touch, full-length
  sessions (Canasta match to 500, Scramble sector clear, Knight stage
  gate, Dragon boss kill, Futsal full match) — deep sessions played,
  endings reasoned.

## Batch 18 — +10 games = 180 total (verified 2026-12-21)
- [x] 171. Euchre — you + CPU partner vs two CPUs, 24-card deck,
      right/left bowers, order-up + second-round bidding, dealer
      pickup/discard, follow-suit, march/euchre scoring, first to 10;
      full hand played in test
- [x] 172. Brazilian Draughts — 8×8, men capture both ways, flying
      kings, compulsory MAXIMUM capture, promotion only ending on last
      rank, alpha-beta CPU 3 levels + 2P; 40-move deep game in test
- [x] 173. Super Cobra — side-scroll helicopter cavern, gravity/lift,
      fuel drain + depots, shoot/bomb, POW rescue, turrets/tanks return
      fire, stages/lives
- [x] 174. Carnival Gallery — 60s shooting gallery, 3 moving rows,
      6-shot magazine + reload, golden ducks/stars/balloons, bomb
      targets, combos
- [x] 175. Blade Runner Ninja — Strider-style platformer, double jump,
      plasma slash, invincible cartwheel dash, sentries/drones,
      3 stages, Blade Golem boss + sealed gate
- [x] 176. Polarity — Ikaruga-style, black/white switch, absorb
      same-colour bullets to charge bomb, opposite kills, opposite
      shots 2x damage, same-colour chains of three, waves/carriers
- [x] 177. Tango — LinkedIn-style 6×6 suns/moons, 3+3 per line, no
      three alike adjacent, =/✕ clues, uniqueness-checked generator,
      hints/conflicts; solved end-to-end in test
- [x] 178. Zip — LinkedIn-style Hamiltonian path, numbered checkpoints
      in order, walls off-solution, drag/tap + backtrack, undo/hints,
      6×6/7×7/8×8; solved end-to-end in test
- [x] 179. Beach Soccer — 4-a-side sand football, nearest-player
      control, pass/tackle/shoot, bicycle kicks, CPU pressing/passing,
      keepers, two 60s halves
- [x] 180. Javelin — 6 throws vs CPU, alternate-tap run-up speed, ~36°
      angle stop, release in green zone before foul line, wind, best
      throw counts; full competition in test
- Categories: Arcade 34, Puzzle 39, Board & Card 36, Classic 6,
  Action 34, Sports 31 = 180. Sitemap 191 URLs.
- Verification: tsc clean; build clean (180 games, 6 categories, 4 info
  pages, sitemap 191, double base path 0); tests/pt18.mjs 20/20 passed
  (deep: Euchre full hand 5 tricks, Brazilian 40 moves, Cobra 12%,
  Carnival 12 hits/1185, Ninja kill + survived, Polarity 910 + charge,
  Tango + Zip solved, Beach Soccer played, Javelin full 6 throws,
  mobile overflow 0 on all 10); full e2e 450/450 passed, 0 console/page
  errors, mobile overflow 0 home + all 180 game pages. Screenshots
  reviewed (euchre, polarity, tango, javelin).
- Bugs found/fixed: postbuild batch-18 SEO entries first inserted into
  INFO array (170 games/14 info) -> moved to GAMES, rebuilt 180/4/191;
  Super Cobra cavern too harsh (terrain amplitude, hitboxes, lift/
  gravity, enemy fire rate) -> gentler + smaller boxes, deep test then
  passed; Carnival moving targets unclickable by Playwright stability
  wait -> evaluate-click in tests (real clicks fine, targets large);
  e2e Cobra check held Space without steering and crashed -> steer
  alternating like a player. First full e2e 449/450 (that check only),
  rerun 450/450.
- Not tested: live site (unpublished), real-device touch, full-length
  sessions (Euchre match to 10, Cobra stage clear, Ninja boss kill,
  Polarity late waves, Beach Soccer full match) — deep sessions played,
  endings reasoned.

### Batch 19 (181–190) — 190/500, local verified, NOT published
Whist (Board; you+CPU partner vs two CPUs, dealer's last card fixes trump, follow suit, 1pt per trick over six, first to 5), Italian Draughts (Board; men capture forward only, man cannot capture king, capture-priority rules most pieces→by king→most kings→earliest king, promotion ends turn, CPU alpha-beta 3 levels + 2P), Vanguard (Arcade; 4-direction arrow fire + WASD move, energy/fuel pods, zones, gate guardian boss every 3rd zone), Bagman (Arcade; 4 mine floors + ladders, carry one money bag at a time to the wheelbarrow — carrying slows you, X drops bag or swings pickaxe to stun guards, guards chase across floors), Grapple Commando (Action; Bionic Commando-style, NO jump — hold ↑ to grapple the ceiling, pendulum swing + pump + reel-in, 3 stages, stage-3 mech boss gates the exit), Star Viper (Action; Gradius-style power meter SPEED/MISSILE/DOUBLE/LASER/OPTION/SHIELD bought with capsules via X, options trail your path, terrain corridor, core boss per stage, hit strips weapons), Patches (Puzzle; LinkedIn-style 6×6, generated guillotine partition, clue = area + shape square/tall/wide/any, tap clue then opposite corners, hint places a patch), Killer Sudoku (Puzzle; dashed cages sum to corner number, no cage repeats; base puzzle solver-verified UNIQUE with 10 givens, new games via digit/row/column/transpose symmetry transforms, Easy +16 givens / Medium +6 / Hard +0, notes mode + hints), Kabaddi (Sports; raid/defend vs CPU, tag defenders on one breath, bonus line when CPU ≥6, grapple drain when two defenders close, all-out +2 & revival, first to 21), Shot Put (Sports; 6 throws vs CPU, alternate ←→ spin, stop angle near 42°, release in green, red end fouls).
- Categories: Arcade 36, Puzzle 41, Board & Card 38, Classic 6, Action 36, Sports 33 = 190. Sitemap 201.
- Full e2e 470/470, 0 console/page errors, mobile overflow 0 home + all 190 game pages. Deep playtest pt19 20/20 (whist full 52-card hand 6–7; italian 40 moves; vanguard 17% zone; bagman bag delivered score 400; grapple 69% of stage 1; star viper 19%; patches solved 36/36; killer solved 81/81 conflicts 0; kabaddi raid tagged 3 + bonus = 4 pts; shot put full 6 throws best 21.72 vs CPU 21.76; mobile overflow 0 all 10).
- Bugs found & fixed: bagman level-1 bag set contained no bottom-floor bag (first bag unreachable start) → bag order fixed; kabaddi breath/grapple drain too harsh to ever return → tuned (raid now scores).
- Screenshots reviewed: whist, grapple-commando, killer-sudoku, kabaddi.
- Not tested: live site (unpublished), real-device touch, whist full match to 5, grapple stages 2–3/boss, star viper boss kill, vanguard zone boss.

### Batch 20 (191–200) — 200/500, local verified, NOT published
Old Maid (Board; 52+Old Maid vs 3 CPUs, auto pair discard, blind draw from next player, last holder loses), Pool Checkers (Board; men capture both ways, flying kings, compulsory maximum capture, alpha-beta CPU 3 levels + 2P), Zaxxon (Arcade; isometric fortress, altitude walls/gates, fuel tanks, robot boss per sector), Mr. Do (Arcade; dig tunnels, cherries, falling apples, returning power ball, levels), Rolling Thunder (Action; two-floor spy action, doorway hiding, ammo doors, exit timer, stages), Bio Ship (Action; R-Type-style Force pod dock/launch/recall, charge beam, bio-cavern, core boss), Mini Sudoku (Puzzle; 6×6, solver-verified unique, notes/hints, 3 difficulties), Connections (Puzzle; 16 words, 4 groups, one-away, 4 mistakes, 6 puzzles), Sepak Takraw (Sports; foot-volleyball touch/set/bicycle spike, first to 11 win-by-2), Hammer Throw (Sports; cage spins, 44° angle, sector release foul, 6 throws vs CPU).
- Categories: Arcade 38, Puzzle 43, Board & Card 40, Classic 6, Action 38, Sports 35 = 200. Sitemap 211.
- Full e2e 490/490, 0 console/page errors, mobile overflow 0 home + all 200 game pages. Deep playtest pt20 20/20 (old maid full game 21 draws; pool 40 moves; zaxxon 15%; mr do score 910; rolling thunder 69%; bio ship 15%; mini sudoku solved 36/36; connections solved 4/4 zero mistakes; sepak point won 1–0 in test rally; hammer full 6 throws; mobile overflow 0 all 10).
- Bugs found & fixed: sepak deep test initially scored no point (blind movement) → ball-tracking test play, point won; first full e2e 489/490 from pre-existing Slitherlink/Bridges mobile "generation failed" flake → generation attempts raised (300→4000, 400→6000), rerun 490/490.
- Screenshots reviewed: old-maid, zaxxon, connections, sepak-takraw.
- Not tested: live site (unpublished), real-device touch, zaxxon/bio-ship boss kills, rolling thunder stage clear, sepak full match.

### Batch 21 — 210/500 ✅ (2026-12-21, local only, no push)
New: Go Fish, Czech Draughts (Board & Card); Congo Bongo, Tutankham (Arcade); Green Beret, Twin Cobra (Action); Letter Boxed, Spelling Bee (Puzzle); Kho Kho, Discus (Sports).
Categories: Arcade 40, Puzzle 45, Board & Card 42, Classic 6, Action 40, Sports 37 = 210. Sitemap 221 URLs.
Rules verified: Czech draughts men capture forward only, flying kings, compulsory capture with king priority, no maximum-capture rule, promotion ends move. Letter Boxed side/chain rules with 2 curated puzzles (par 3/2, dictionaries filtered to legal words). Spelling Bee centre-letter rule, 3 hives, pangram +7.
Deep playtests pt21: 20/20 (Go Fish 15 asks; Czech 40 moves; Congo maxheight 361 score 300; Tutankham laser fired charges 6→5; Green Beret progress 75 score 1200; Twin Cobra 2 kills; Letter Boxed solved in par 3; Spelling Bee pangram+words score 38; Kho Kho tag made; Discus full 6-throw competition best 61.73m; mobile overflow 0 on all 10).
Full e2e: 510/510 passed, 0 console/page errors (run before final Congo jump-queue tweak; pt21 re-verified after).
Bugs found & fixed: Space keyup activating focused Pause (preventDefault + button blur); quick Space taps missed between frames (keydown queues for Tutankham laser + Congo jump); Tutankham laser now fires in last horizontal facing; Letter Boxed test chain-letter tap; Kho Kho runner too fast to tag (tuned + steered test); Discus spin/power/CPU balance; Go Fish card-back emoji tofu replaced.
Screenshots: tests/screenshots/{go-fish,czech-draughts,congo-bongo,tutankham,green-beret,twin-cobra,letter-boxed,spelling-bee,kho-kho,discus}.png — spot-checked go-fish/twin-cobra/letter-boxed/kho-kho visually.
Not tested: full Go Fish game to completion, Czech king-priority edge position in browser, Twin Cobra boss kill, Green Beret stage clear, Kho Kho full 4 turns.

### Batch 22 — 220/500 ✅ (2026-12-21, local only, no push)
New: War, Slovak Draughts (Board & Card); Jungle Hunt, Lady Bug (Arcade); Trojan, Sky Aces (Action); Word Wheel, Anagram Sprint (Puzzle); Carrom, Pole Vault (Sports).
Categories: Arcade 42, Puzzle 47, Board & Card 44, Classic 6, Action 42, Sports 39 = 220. Sitemap 231 URLs.
Rules verified: Slovak draughts men capture forward only, flying kings, compulsory capture with king priority, no maximum-capture rule, mid-jump promotion continues as flying king (differs from Czech). War tie = WAR with 3 face-down each, shuffled pot. Carrom white 10/black 5/queen 50 with cover rule, foul −10. Word Wheel centre-letter rule, 9-letter word 100.
Deep playtests pt22: 23/23 (War 40 battles, 4 wars, cards conserved 10+42=52; Slovak 88 moves; Jungle Hunt scene progress score 86+; Lady Bug 7 dots eaten, all 105 dots BFS-reachable; Trojan 2 kills score 500; Sky Aces 3 kills + roll used; Word Wheel 4 words score 123; Anagram 6 solved level 2; Carrom 4 shots incl. CPU turns; Pole Vault cleared 4.75m, bar rose to 4.90; mobile overflow 0 on all 10; 0 console/page errors).
Full e2e: 530/530 passed (after hardening flaky blind-play checks: Carrom drag scroll-into-view + retry, Trojan alternating fight, Monster Horde longer kite; earlier runs 529/528 from those flakes only).
Bugs found & fixed: Jungle Hunt score rounding to 0 per frame → fractional accumulation; Lady Bug centre pockets trapped player/bugs → open centre row, turnstiles rotate after leaving and start aligned with corridor; Sky Aces hitbox widened + rollsUsed tracking; Carrom pointer capture so drag-release outside canvas shoots; Pole Vault clear detection while still rising.
Screenshots: tests/screenshots/{war,slovak-draughts,jungle-hunt,lady-bug,trojan,sky-aces,word-wheel,anagram-sprint,carrom,pole-vault}.png — spot-checked lady-bug/carrom/sky-aces/pole-vault visually.
Not tested: live site (unpublished), real-device touch, full War game to 52, Slovak mid-jump promotion edge position in browser, Trojan Warlord boss kill, Sky Aces bomber kill, Carrom queen-cover sequence in browser, Pole Vault 3-miss elimination.

### Batch 23 — 230/500 ✅ (2026-12-21, local only, no push)
New: Snap, Frisian Draughts, Snakes & Ladders (Board & Card); Roc'n Rope, Burger Time (Arcade); Black Tiger, Cosmic Serpent (Action); Daily Mini Crossword, Word Ladder (Puzzle); High Jump (Sports).
Note: task list said "Ludo" but Ludo already exists (batch 2), so Snakes & Ladders was substituted to avoid a duplicate — Board & Card gains 3 this batch, Sports 1.
Categories: Arcade 44, Puzzle 49, Board & Card 47, Classic 6, Action 44, Sports 40 = 230. Sitemap 241 URLs.
Rules verified: Frisian draughts (web-checked vs FMJD/Wikipedia) 10x10, men move diagonally forwards but capture in 8 directions incl. orthogonal (dark-square step 2), flying kings capture at range in 8 directions, compulsory highest-VALUE shot (k kings = 2k-0.5 men), king priority at equal value, 3-consecutive-king-move limit while men remain, promotion only ending on king row. Snap false-snap 3-card fine, CPU reaction delay by level. Snakes & Ladders standard squares, exact roll, overshoot bounce-back, six = extra turn. Word Ladder BFS par + dead-end detection. Mini Crossword 4 curated 5x5 puzzles, daily rotation by date, no accidental entries.
Full e2e: 550/550 passed, 0 console/page errors, mobile overflow 0 home + all 230 game pages. Deep playtests pt23: 24/24 (Snap 36 flips/2 snaps/cards conserved; Frisian 21 moves; Roc 4 climbs; Burger 3 layers dropped; Black Tiger 2 kills; Cosmic 3 kills; Mini typed 1-Across + solved 19/19; Ladder CAT->DOG at par 3; Snakes 16 rolls; High Jump cleared 1.72+1.77; mobile overflow 0 on all 10; 0 console/page errors).
Bugs found & fixed: Mini Crossword fast typing lost letters (stale state/ref overwrite during render) -> ref-mirrored setters, never assign refs in render; test initially clicked the already-selected cell which toggles direction (by design) -> test clicks neighbour first. Burger layer segments made contiguous. e2e search placeholder count 220->230.
Screenshots: tests/screenshots/{snap,frisian-draughts,roc-n-rope,burger-time,black-tiger,cosmic-serpent,mini-crossword,word-ladder,snakes-and-ladders,high-jump}.png — spot-checked frisian-draughts/burger-time/mini-crossword/snakes-and-ladders visually.
Not tested: live site (unpublished), real-device touch, full Snap match to 52, Frisian king endgame/3-move-limit edge in browser, Roc egg steal, Burger level clear, Black Tiger dragon kill, Cosmic serpent boss kill, Snakes full race to 100, High Jump 3-miss elimination.

### Batch 24 — 240/500 ✅ (2026-12-21, local only, no push)
New: Cheat, Canadian Draughts, Parcheesi (Board & Card); Q*bert, Dig Dug (Arcade); Rastan, Metal Fish (Action); Jigsaw Sudoku, Nurikabe (Puzzle); Long Jump (Sports). No duplicates (checked registry first).
Categories: Arcade 46 · Puzzle 51 · Board & Card 50 · Classic 6 · Action 46 · Sports 41 = 240. Sitemap 251 URLs, double base path 0.
Rules/features: Cheat claim A→K vs 3 CPUs, challenge window, caught liar/wrong challenger picks up pile; Canadian draughts 12x12, 30 pieces each, men capture both ways, flying kings, compulsory maximum capture, promotion only ending on last rank, alpha-beta CPU 3 levels + 2P; Q*bert 28-cube pyramid, Coily chase, bouncing balls, side discs, level colour/flip-back progression; Dig Dug dirt tunnelling, pump inflation, Pooka/Fygar flame, falling rocks, vegetable bonus; Rastan sword platformer, archers/arrows cut by sword, platforms, guardian boss + gate; Metal Fish Darius-style shooter, weapon capsules to 5-way, 18 kills summons mechanical whale boss; Jigsaw Sudoku irregular regions (solver-verified unique givens Easy 45/Medium 35/Hard 29, symmetry+digit-permutation variants), notes/hints/conflicts; Nurikabe generated 5x5/7x7/9x9 (island growth, sea connectivity + no-2x2 checked), rule-based win validation, hints; Parcheesi streamlined one-die edition (labelled in-game copy as race/capture/safe/blockade), 52-square cross track, enter 1/6, safe stars, blockades, bonus rolls, exact home; Long Jump run-up/board foul line/stretch/wind, 6 jumps vs CPU.
Verification: tsc clean; build clean (240 games, 6 categories, 4 info pages, sitemap 251; new chunks ~6.2–7.7 kB raw). Deep playtests pt24: 21/21 passed, 0 console/page errors (Cheat 12 plays/9 challenges; Canadian 17 moves, captures both sides 28 vs 27; Q*bert 10 hops/9 cubes; Dig Dug 12 cells dug; Rastan 1 kill score 275; Metal Fish 3 kills; Jigsaw solved 81/81 via 36 hints; Nurikabe 5x5 solved 25/25; Parcheesi 16 rolls; Long Jump 2 jumps best 8.32m; mobile overflow 0 on all 10). Full e2e: 570/570 passed, 0 console/page errors, mobile overflow 0 home + all 240 game pages.
Bugs found & fixed: Canadian aria-label said "your/opponent" so test harness could not find white pieces (game itself moved correctly in debug) -> white/black labels; Parcheesi movable pawn used animate-bounce (Playwright stability timeout, also jittery) -> ring highlight; Space re-triggered focused Start buttons in new canvas games -> blur on start/restart; Rastan sword range too tight while running (0 kills, hp 51) -> wider arc + hit score, retest 1 kill; Long Jump foul window too tight and distance formula unrealistic (best 0.00 from fouls) -> wider board window, distance from takeoff speed/quality/stretch/wind, retest best 8.32m. Jigsaw region construction: a web-found example pattern proved inconsistent under solver, so regions were built as near-box shapes with bite exchanges and givens solver-verified unique.
Screenshots: tests/screenshots/{cheat,canadian-draughts,qbert,dig-dug,rastan,metal-fish,jigsaw-sudoku,nurikabe,parcheesi,long-jump}.png — spot-checked qbert/jigsaw-sudoku/parcheesi/canadian-draughts visually (clean).
Not tested: live site (unpublished), real-device touch, full-length sessions (Cheat full game to empty hand, Canadian endgame/kings, Q*bert level clear/disc lure, Dig Dug rock crush/level clear, Rastan boss kill, Metal Fish whale kill, Nurikabe 7x7/9x9 solve, Parcheesi full race home, Long Jump full 6-jump competition) — deep sessions played, endings reasoned.

### Batch 25 — 250/500 ✅ (2026-12-21, local only, no push)
New: Daifugo, Thai Draughts, Acey-Deucey (Board & Card); Millipede, Pengo
(Arcade); Wardner, Thunder Wings (Action); Kropki Sudoku, Masyu (Puzzle);
Triple Jump (Sports). Duplicate check first — all 10 new.
Categories: Arcade 48 · Puzzle 53 · Board & Card 53 · Classic 6 ·
Action 48 · Sports 42 = 250. Sitemap 261 URLs, double base path 0.
Rules verified (web): Makhos 8 pieces each, men move+capture forwards only,
compulsory capture with free route choice (no maximum rule), flying kings
land immediately beyond the captured piece, promotion ends the jump.
Daifugo streamlined house rules labelled in-game: 53 cards, sets + same-suit
runs (joker wild), 8-cut, revolution on four of a kind, lone joker falls
only to spade-3, foul finish (joker/2/8-set/spade-3 return) ranks last.
Acey-Deucey American rules: all 15 start off board, enter in opponent home,
entered men may move, doubles = 4 moves + roll again, 1-2 = play 1+2 then
name any double then roll again (bonus only if both playable), home men
wait until all arrive, exact bear-off, maximal dice use enforced.
Kropki: all dots shown (white consecutive, black double incl. 1-2, no dot
neither), solver-verified unique solution, notes/hints/conflicts.
Masyu: single-loop validation (degree/reciprocity/one cycle + circle
conditions), 6x6/8x8/10x10, click-cycle + drag drawing, hints.
Verification: tsc clean; build clean (250 games, 6 categories, 4 info,
sitemap 261; new chunks ~7.2-10.6 kB raw). Deep playtests pt25: 21/21
passed, 0 console/page errors (Daifugo 16 plays; Thai 19 moves; Millipede
score 135; Pengo 12 pushes; Wardner 2 kills; Thunder Wings 5 kills + bomb;
Kropki solved 81/81; Masyu 6x6 solved, circles 8/8; Acey-Deucey 14 rolls,
reserve 15->13; Triple Jump 2 attempts, best 16.33m; mobile overflow 0 on
all 10). Full e2e: 590/590 passed, 0 console/page errors, mobile overflow
0 home + all 250 game pages.
Bugs found & fixed: Wardner fireballs missed (0 kills in first deep run) ->
wider hitbox, chest-height spawn, faster fire rate, hold-to-fire test,
retest 2 kills; Triple Jump foul window too tight (best 0.00 from fouls)
-> wider board window + press buffering, retest best 16.33m; Acey-Deucey
dice-face glyphs rendered as tofu in headless Chromium -> [n] labels.
Screenshots: tests/screenshots/{daifugo,thai-draughts,millipede,pengo,
wardner,thunder-wings,kropki,masyu,acey-deucey,triple-jump}.png —
spot-checked daifugo/pengo/kropki/acey-deucey visually (clean).
Not tested: live site (unpublished), real-device touch, full-length
sessions (Daifugo full ranking, Thai king endgame, Pengo diamond line-up,
Wardner stage 3/wizard kill, Thunder Wings boss kill, Acey-Deucey full
bear-off race, Triple Jump full 6 attempts) — deep sessions played,
endings reasoned.

### Batch 26 — 260/500 ✅ (2026-12-21, local only, no push)
New: Tien Len, Malaysian Draughts, Shut the Box (Board & Card); Gyruss,
Mappy (Arcade); Wonder Boy, Xevious (Action); Thermo Sudoku, Slalom
(Puzzle); Hurdles (Sports). Duplicate check first — all 10 new.
Categories: Arcade 50 · Puzzle 55 · Board & Card 56 · Classic 6 ·
Action 50 · Sports 43 = 260. Sitemap 271 URLs, double base path 0.
Rules verified (web): Malaysian/Singaporean checkers 12x12, 30 pieces,
men move+capture forwards only, compulsory maximum capture, captured
pieces removed at end of turn, flying kings land anywhere beyond,
promotion only when stopping on far edge (traditional forfeiture
replaced by compulsory-capture enforcement, labelled in code); Slalom
(Suraromu) one loop from circled number through every dotted gate
exactly once perpendicularly, numbered gates in order either direction,
black squares are walls — generator prototyped + verified in Node first
(6x6: 4 gates, 7x7: avg 4.5, 8x8: avg 5.2, 0 failures in 600 puzzles).
Tien Len streamlined house rules labelled (3♠ leads, suit order
♠<♣<♦<♥, sequences take no 2s, bombs chop 2s, pass = locked out).
Build clean (tsc + vite + postbuild: 260 games, 6 categories, 4 info,
sitemap 271; new chunks ~6.7-10.1 kB raw). Deep playtests pt26: 21/21
passed, 0 console/page errors (Tien Len 16 plays, 1 card left;
Malaysian 19 moves, 25v28 pieces; Gyruss 3 kills/150; Mappy 1 good
recovered; Wonder Boy 22% progress, 450, 1 kill; Xevious 3 kills/300;
Thermo solved 81/81, 7 thermometers; Slalom 6x6 solved, gates 4/4;
Shut the Box full round + CPU round; Hurdles 72% progress, 6/10
cleared; mobile overflow 0 on all 10).
Bugs found & fixed: Xevious blind playtest lost all 3 lives in ~15s ->
ground fire slower/less frequent, air enemies slower; Slalom loop
notch duplicated a cell at 7x7 in prototype -> notches only at 8x8.
Screenshots: tests/screenshots/{tien-len,malaysian-draughts,gyruss,
mappy,wonder-boy,xevious,thermo-sudoku,slalom,shut-the-box,hurdles}.png
— spot-checked mappy/slalom/thermo-sudoku/tien-len visually (clean).
Not tested: live site (unpublished), real-device touch, full-length
sessions (Tien Len full ranking, Malaysian king endgame, Gyruss Earth
wave, Mappy level clear/Goro, Wonder Boy stage 3/win, Xevious
mothership kill, Shut the Box full match, Hurdles full race/heat
advance) — deep sessions played, endings reasoned.
Full e2e: 610/610 passed, 0 console/page errors, mobile overflow 0
home + all 260 game pages.

### Batch 27 — 270/500 ✅ (2026-12-21, local only, no push)
New: Big Two, Ghanaian Draughts, Farkle (Board & Card); Juno First,
Flicky (Arcade); Adventure Island, Tiger Heli (Action); Arrow Sudoku,
Corral (Puzzle); Steeplechase (Sports). Duplicate check first — all 10
new.
Categories: Arcade 52 · Puzzle 57 · Board & Card 59 · Classic 6 ·
Action 52 · Sports 44 = 270. Sitemap 281 URLs, double base path 0.
Rules verified (web): Ghanaian Damii 10x10, 20 pieces, men move forwards
but capture both ways, capture compulsory with free choice (no majority
rule), flying kings, promotion only when stopping on far row, reduced to
one piece loses at once; Corral/Bag/Cave one loop enclosing all numbers,
each number = cells visible orthogonally inside incl. itself. Big Two
streamlined house rules labelled (3♦ leads, ♦<♣<♥<♠, 5-card tiers,
pass/re-enter). Arrow Sudoku generator + Corral generator prototyped in
Node first (unique solutions verified by solver count; corral regions
connected inside/outside, no 2x2 checkerboard, 50/50 per size).
Build clean (tsc + vite + postbuild: 270 games, 6 categories, 4 info,
sitemap 281; new chunks ~6.8-10.1 kB raw). Deep playtests pt27: 21/21
passed, 0 console/page errors (Big Two 16 plays; Ghanaian 19 moves;
Juno 3 kills; Flicky 3 following; Adventure 28% progress; Tiger Heli
kills+bomb; Arrow solved 81/81, 7 arrows; Corral 6x6 solved 36/36;
Farkle 8 rolls; Steeplechase 50% progress, 3 barriers cleared, 1 splash;
mobile overflow 0 on all 10). Screenshots spot-checked visually
(big-two/flicky/arrow-sudoku/corral/tiger-heli/steeplechase — clean).
Bugs found & fixed: Juno First blind-play kills unreliable (side-spawn
enemies crossed too fast) -> top-spawn squadrons, twin shots, wider
hitbox, faster fire, softer enemy fire; Flicky cats caught blind player
before any chick -> slower cats, smaller catch radius, two chicks
guaranteed on first floor, wider collect radius; Steeplechase blind run
cleared 0/5 barriers -> stronger jump, kinder clearance threshold
(retest 3 cleared + 1 splash); Big Two card-back glyph tofu in headless
-> styled card backs; old flaky e2e checks hardened (Twin Cobra longer
sweep). Full e2e: 630/630 passed, 0 console/page errors, mobile
overflow 0 home + all 270 game pages (earlier runs 629/630, 628/630 from
the flaky blind-play checks above, fixed and rerun clean).
Not tested: live site (unpublished), real-device touch, full-length
sessions (Big Two full ranking, Ghanaian king endgame/1-piece loss,
Juno stage 2+ clear, Flicky level clear/door delivery chain, Adventure
stage 3/win, Tiger Heli fortress kill, Corral 8x8/10x10 solve, Farkle
full match to 5,000, Steeplechase full race/heat advance) — deep
sessions played, endings reasoned.

## Batch 28 log (2026-12-21) — 280/500 verified
Games: Capsa (Capsa Banting house rules labelled: pass lock-out, bomb beats
single 2, A-2-3-4-5 / 2-3-4-5-6 top straights, flush suit-first, leftover-2
penalty), Nigerian Draughts (free-choice capture tradition labelled),
Star Force, Bomb Jack, Alex Kidd, Storm Raider, Sandwich Sudoku
(solver-verified unique, outside 1-9 sandwich clues), Yajilin (Nikoli rules,
6/8/10), Greed (10,000 entry-500 house table labelled), Marathon.
Categories: Arcade 54, Puzzle 59, Board & Card 62, Classic 6, Action 54,
Sports 45 = 280. Sitemap 291 URLs, doubled base path 0, dist/game 280 dirs.
Verification: tsc clean, build clean, deep playtest tests/pt28.mjs 21/21
(Capsa 16 plays, Nigerian 19 moves, Star Force 4 kills, Bomb Jack bombs,
Alex 30% progress, Storm 4 kills, Sandwich+Yajilin solved via hints,
Greed 9 rolls, Marathon 30% / 12.5 km, mobile overflow 10/10, 0 errors),
full e2e 650/650, 0 console/page errors. Screenshots spot-checked visually
(capsa, bomb-jack, sandwich, yajilin, alex, marathon, star-force).
Tuning from playtest: Marathon too slow/stamina-heavy (SIM 26->52, stamina
drain halved); Bomb Jack foes too fast/numerous (speed, chase range, catch
radius, foe count reduced).
Not tested: live site (unpublished, no push), real-device touch (Playwright
mobile viewport only), full-length endings (Capsa ranking, Nigerian king
endgame, Star Force fortress, Bomb Jack level clear, Alex boss RPS win,
Storm gunship kill, Greed full match to 10,000, Marathon full 42.2 km) —
deep sessions played, endings reasoned.

## Batch 29 log (2026-12-21) — 290/500 verified
Games: Sevens (Fan Tan, 7♦ leads, must-play, pass chip, pool), Senegalese
Draughts (International rules: maximum capture compulsory), Exerion
(pseudo-3D horizon shooter, piercing charge), Kick Start (bike trials,
3 courses, lean/landings/checkpoints), Psycho Fox (punch platformer,
egg powers, Warp Bear), Truxton (P-orb power to five-way, skull bomb,
Dogurava), Little Killer Sudoku (14 diagonal arrow clues, solver-verified
unique), Ripple Effect (regions 1..size, ripple distance, unique),
Liar's Dice (Perudo, ones wild labelled, probability CPU), Triathlon
(swim/bike/run rhythm + transition timing).
NOTE: Kurodoko is another name for Kuromasu (already in catalogue), so
Ripple Effect was substituted to avoid a duplicate.
Categories: Arcade 56, Puzzle 61, Board & Card 65, Classic 6, Action 56,
Sports 46 = 290. Sitemap 301 URLs, doubled base path 0, dist/game 290 dirs.
Verification: tsc clean, build clean, deep playtest tests/pt29.mjs 21/21
(Sevens 18 plays, Senegalese 19 moves, Exerion/Truxton 5 kills each,
Kick Start 44% course 1, Psycho Fox 33% + egg, Little Killer + Ripple
solved end-to-end, Liar's Dice 10 bids/6 rounds, Triathlon into bike leg,
mobile overflow 10/10, 0 errors), full e2e 670/670, 0 console/page errors.
Screenshots spot-checked visually (sevens, kick-start, little-killer,
liars-dice, exerion, ripple, triathlon, psycho-fox).
Bugs found & fixed: Exerion kill score used z=99 sentinel (50000) ->
score before sentinel; Liar's Dice bid counter reset each round ->
cumulative; Psycho Fox punch range widened; Truxton enemy fire softened;
e2e search placeholder 280->290. First full e2e run was killed by a
service restart at ~351 checks; rerun completed 670/670.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Sevens round
win, Senegalese king endgame, Exerion/Truxton boss kill, Kick Start
course 3, Psycho Fox Warp Bear kill, Liar's Dice full match, Triathlon
full race) — deep sessions played, endings reasoned.

## Batch 30 log (2026-12-21) — 300/500 verified
Games: Durak Duo (2v2 partner Podkidnoy, streamlined house rules labelled),
Cameroonian Draughts (International 10x10, maximum capture, flying kings),
Star Jacker (squadron shooter, cannons+bombs, crescent boss), City
Connection (paint roads, oil-can police stun, flag cat), Sky Kid (tower
platform bow climb), Hellfire (4-direction shot cycling, rear boss cores),
Renban Sudoku (consecutive lines, unique solution), Hidoku (king-path
chain 5/6/7), Pirate Dice (full Dudo: wild ones, aces bidding, CALZA,
PALAFICO), Decathlon (all 10 events vs 3 rivals).
Categories: Arcade 58, Puzzle 63, Board & Card 68, Classic 6, Action 58,
Sports 47 = 300. Sitemap 311 URLs, doubled base path 0, dist/game 300 dirs.
Verification (resumed after user pause interrupted first e2e run): tsc/build
clean (300 games, 6 categories, 4 info, sitemap 311), deep playtest
tests/pt30.mjs 21/21 (Durak Duo flowing, Cameroonian 19 moves, Star Jacker
5 kills/1350, City painted 24%, Sky Kid 36% progress, Hellfire 5 kills,
Renban solved 81/81, Hidoku solved 36/36, Pirate 12 bids/5 rounds,
Decathlon event 4 with 2497 pts, mobile overflow 10/10, 0 errors), full
e2e 690/690, 0 console/page errors, mobile overflow 0 home + all 300.
Screenshots spot-checked visually (city-connection, decathlon — clean;
header "Search 300 games" correct).
Not tested: live site (unpublished, no push), real-device touch,
full-length endings (Durak Duo team win, Cameroonian king endgame, Star
Jacker/Hellfire boss kill, City level clear, Sky Kid stage clear, Pirate
PALAFICO/full match, Decathlon full 10 events) — deep sessions played,
endings reasoned.

## Batch 31 log (2026-12-21) — 310/500 verified
Games: Durak Throw-In (4-player Podkidnoy, all may throw in matching
ranks even while defender takes), Ivorian Draughts (International
10x10, maximum capture, flying kings, notation/hint/undo), Astro
Blaster (splitting asteroids, UFOs, cannon upgrades, mothership every
5th wave), Root Beer Tapper (4 counters, serve patrons, catch empty
mugs, tips), Zillion (laser robots, keycards/force doors, hostage
rescue, 3 sectors, morph-ball roll), Vapor Trail (heli shooter,
power pods, Vapor Bomb, missile cruiser every 4th stage), German
Whispers Sudoku (green lines, neighbours differ >=5, solver-verified
unique), Moon or Sun (Nikoli loop through every cell, moons turn /
suns straight, 6x6/8x8), Mexico (bar dice, 21=Mexico, doubles,
lowest loses a life, double damage on Mexico), Heptathlon (all 7
events vs 3 rivals).
Categories: Arcade 60, Puzzle 65, Board & Card 71, Classic 6,
Action 60, Sports 48 = 310. Sitemap 321 URLs, doubled base path 0,
dist/game 310 dirs.
Verification: tsc clean, build clean (310 games, 6 categories, 4
info, sitemap 321; new chunks ~5.4-9.6 kB raw), deep playtest
tests/pt31.mjs 21/21 (Durak Throw-In 24 plays, Ivorian 19 moves,
Astro 6 kills, Tapper served 4, Zillion 30% + hostage rescued,
Vapor 11 kills + bomb, German Whispers solved 81/81, Moon or Sun
loop solved clues 11/11, Mexico round 4, Heptathlon event 4 with
2456 pts, mobile overflow 10/10, 0 errors), full e2e 710/710, 0
console/page errors, mobile overflow 0 home + all 310.
Screenshots spot-checked visually (durak-throw-in, root-beer-tapper,
zillion, moon-or-sun — clean; header "Search 310 games" correct).
Bugs found & fixed: Tapper blind play served 0 and lost all lives
(mugs flying off empty counters) -> exposed patron/empty lanes as
data attrs for player-like test play, softened patron speed and
empty-mug return speed; Durak card-back glyph tofu in headless ->
styled card backs; old Hellfire e2e check flaky (709/710) -> longer
sweep with restart-if-over, rerun 710/710 (one rerun died at 106
checks in a service restart, rerun completed).
Not tested: live site (unpublished, no push), real-device touch,
full-length endings (Durak Throw-In fool finish, Ivorian king
endgame, Astro mothership kill, Tapper level clear, Zillion sector
3 clear, Vapor cruiser kill, Mexico full match, Heptathlon full 7
events) — deep sessions played, endings reasoned.

## Batch 32 log (2026-12-22) — 320/500 verified
Games: Svoi Koziri Durak (36 cards, 4 players each with a different
personal trump suit, sixes passed to their suit owner, beat the top
card with a higher same-suit card or your own trump then you must
play another card, pickup 3 / 5 if top is your trump / whole pile
for your trump ace, last holding cards is the fool; you are spades),
Malian Draughts (Mali plays International 10x10, maximum capture,
flying kings, notation/hint/undo), Bosconian (free-roam wrapping
1600x1600 sector, 8-dir ship firing forward+backward, bases with 6
pods + core, fighters/mines/spy, radar, CONDITION green/yellow/red),
Timber (chop left/right, dodge branches, timer bar, levels), Quartet
(choose Mary/Joe/Lee/Edgar, run/jump/shoot platformer, keycard on a
high platform, exit door, 3 stages), Air Buster (horizontal shooter,
power to five-way, hold-X charge Buster Bomb, carrier boss per
stage), Dutch Whispers Sudoku (orange lines, neighbours differ >=4,
5 may sit beside 1 or 9, solver-verified unique), Castle Wall
(one loop through cell centres, never enters clue cells, white clues
inside, black outside, number+arrow counts loop length that way;
6x6/8x8/10x10), Ship Captain Crew (5 dice, 3 rolls, auto-bank
6-5-4 in order, cargo = last two dice, vs 3 CPUs, first to 5 round
wins), Pentathlon (streamlined modern pentathlon: Fencing timing,
200m Swimming tap, Equestrian Jumping timing, Laser Shooting
timing, 3000m Laser Run tap).
Categories: Arcade 62, Puzzle 67, Board & Card 73, Classic 6,
Action 62, Sports 49 = 320. Sitemap 331 URLs, doubled base path 0,
dist/game 320 dirs.
Verification: tsc clean, build clean (320 games, 6 categories, 4
info, sitemap 331; new chunks ~5.5-9.4 kB raw), deep playtest
tests/pt32.mjs 22/22 (Svoi Koziri 26 plays hand 14 pile 16, Malian
19 moves you 16 CPU 17, Bosconian score 200 pod destroyed, Timber
40 chops score 400 level 2, Quartet progress 48% kills 2 score 400,
Air Buster kills 4 score 600 bomb launched, Dutch Whispers solved
81/81 4 lines, Castle Wall solved 20 segments 8 clues 6x6 via hints,
Ship Captain Crew round 4 wins 1, Pentathlon event 3 with 2317 pts,
mobile overflow 10/10, 0 errors), full e2e 730/730, 0 console/page
errors, mobile overflow 0 home + all 320.
Screenshots spot-checked visually (castle-wall solved loop, bosconian
radar/CONDITION, timber, svoi-koziri trump suits — clean; header
"Search 320 games" correct).
Bugs found & fixed: Castle Wall generator (2x2 loop expansion) made
loops with no enclosed free cells so makePuzzle recursed/hung and the
page never rendered -> start from a rectangular ring then deform
edges outward, relaxed fallback after 40 attempts; Timber blind
alternating chopping died at 7 chops -> exposed data-next-branch for
player-like test play (40 chops), canopy clipping fixed by drawing 8
segments; flaky old e2e checks hardened one by one across reruns
(Hellfire, Flicky, Taxi timer window, Castle Defense clicks,
President steps, Trojan, Pengo, Vapor Trail restart, Bosconian e2e
sweep, Neon Arena repeat sweeps) plus two service-restart-killed
runs and one transient Ludo timeout, final clean run 730/730
(tests/e2e32j.log).
Not tested: live site (unpublished, no push), real-device touch,
full-length endings (Svoi Koziri fool finish, Malian king endgame,
Bosconian sector clear, Quartet key/stage clear, Air Buster boss
kill, Castle Wall 8x8/10x10 solve, Ship Captain Crew full match,
Pentathlon full 5 events) — deep sessions played, endings reasoned.

## Batch 33 (330/500) — 2026-12-22
Perevodnoy Durak (transferable: defender adds matching rank before
defending, attack passes to next player; throw-ins retained,
streamlined labelled), Burkinabè Draughts (International 10x10,
maximum capture, flying kings, notation/hint/undo), Sinistar (mine
planetoids for crystals, sinibombs, worker/warrior ships, build
meter then chasing Sinistar), Paperboy (subscriber mailbox +250 /
yard +100 / broken window -150, cars/dogs/hydrants, paper bundles,
day routes), Kenseiden (katana platformer, skeleton/bat/oni quota,
warlord boss), Final Star Force (tap rapid fire, hold-release
piercing Final Buster, power pods, sector core boss), Palindrome
Sudoku (teal palindrome lines, solver-verified unique; prototype:
>=3 lines in 191/200 grids), LITS (Nikoli tetromino per region,
connected, no 2x2, identical shapes never touch; solver-generated
8x8, 7/8/9 regions — 10x10 generation too slow in prototype, not
shipped), Cee-lo (4-5-6 instant win, trips, points, 1-2-3 instant
loss, chip pot vs banker + 2 CPUs), Aquathlon (1000m swim,
transition needle bonus, 5km run, steady-rhythm stamina).
Categories: Arcade 63, Puzzle 69, Board & Card 76, Classic 6,
Action 64, Sports 50 = 330. Sitemap 341 URLs, doubled base 0.
Verification: tsc clean, build clean (330 games, 6 categories, 4
info, sitemap 341), deep playtest tests/pt33.mjs 24/24 (Perevodnoy
flowing, Burkinabe 19 moves you 16 CPU 17, Sinistar score 450
kills 2 sinibomb launched build 9%, Paperboy delivered 2 score 250,
Kenseiden kills 3 score 800, Final Star Force kills 5 score 750,
Palindrome solved 81/81 4 lines, LITS solved 32/32 8 regions,
Cee-lo round 5 chips 73, Aquathlon into run leg progress 12%,
mobile overflow 10/10, 0 errors), full e2e 750/750, 0 console/page
errors, mobile overflow 0 home + all 330 (tests/e2e33b.log; first
run tests/e2e33.log killed by service restart at 458 checks, 0
fails, rerun clean).
Screenshots spot-checked visually (sinistar building meter/rocks,
paperboy subscriber/no-paper houses, lits solved tetrominoes —
clean; header "Search 330 games" correct).
Bugs found & fixed: sfx.shoot/explode/jump do not exist in lib ->
mapped to click/hit (tsc caught); Sinistar BUILDING label clipped
at canvas top -> clamped.
Not tested: live site (unpublished, no push), real-device touch,
full-length endings (Perevodnoy fool finish, Burkinabe king
endgame, Sinistar completed-form kill, Paperboy full day/perfect
route, Kenseiden warlord kill, Final Star Force core kill, LITS
hard 9-region solve, Cee-lo match bankruptcy, Aquathlon full meet)
— deep sessions played, endings reasoned.

## Batch 34 (340/500) — 2026-12-22
Durak Pairs (partnership 2v2: you+Olga vs Boris+Ivan, partners opposite,
only attacking pair throws in, defender alone, partner covers an out
player's seat, first pair out wins; streamlined labelled), Togolese
Draughts (International 10x10, maximum capture, flying kings,
notation/hint/undo), Robotron (twin-stick WASD+arrows, family rescue
chain 1000-5000, grunts/hulks/electrodes, spheroids spawn enforcers,
brains prog family, tanks bouncing shells, friendly fire), Choplifter
(fly to barracks, land gently, load 16 hostages, unload at base, tanks
+ jets from level 2, 2-hit armour), E-SWAT (district quota, thugs/
gunmen/bikers, civilians -300 if shot, armour triple cannon + jetpack,
crime boss), Phelios (Apollo vertical shooter, power pods widen beams,
spirit option, hold-X Sun Lance, mythic bosses, Artemis rescue),
Between Lines Sudoku (amber lines, inside digits strictly between
circled endpoints, solver-verified unique), Kurotto (Nikoli: circled
number = total size of black groups touching it, counted once, 6/8/10),
Bunco (partners, round N rolls for Ns, mini Bunco 5, BUNCO 21, first
pair to 21, six-round set), Duathlon (5km run / 20km bike / 2.5km run,
two transitions, steady-rhythm stamina).
Categories: Arcade 65, Puzzle 71, Board & Card 79, Classic 6,
Action 66, Sports 51 = 340. Sitemap 351 URLs, doubled base 0,
dist/game 340 dirs.
Verification: tsc clean, build clean (340 games, 6 categories, 4
info, sitemap 351; new chunks ~5.8-11.1 kB raw), deep playtest
tests/pt34.mjs 24/24 (Durak Pairs 34 plays partner out, Togolese 19
moves you 15 CPU 18, Robotron kills 5 score 425, Choplifter x1570
aboard 2 lives 3, E-SWAT kills 5 score 500, Phelios kills 6 score
1300 Sun Lance fired, Between Lines solved 81/81 4 lines, Kurotto
solved 27 shaded 26/26 circles, Bunco round 5 rolls 203, Duathlon
into final run leg progress 10%, mobile overflow 10/10, 0 errors),
full e2e 770/770, 0 console/page errors, mobile overflow 0 home +
all 340 (tests/e2e34e.log; earlier runs: browser-closed crash at 576
checks 0 fails, service-restart kill at 222, flaky Ludo timeout at 71,
flaky Thermo hint timeout at 338 — rerun clean).
Screenshots spot-checked visually (robotron arena, kurotto solved
circles, durak-pairs partner table, phelios, e-swat city,
between-lines solved endpoints — clean; header "Search 340 games").
Bugs found & fixed: Between Lines generation hung (weak solver
pruning) -> endpoint/inside candidate pruning + spread>=4 lines +
givens 40/34/29, then solved 81/81; Choplifter deep test died
repeatedly (perfect-aim tank shells, harsh landing) -> slower/
inaccurate shells, fewer tanks, jets from level 2, forgiving landing,
2-hit armour, test weaves + retries, then aboard 2-5 lives 3 across
runs; Robotron wave 1 softened (grunt count/speed).
Not tested: live site (unpublished, no push), real-device touch,
full-length endings (Durak Pairs pair-out finish, Togolese king
endgame, Robotron wave clear/bonus life, Choplifter quota/level 2,
E-SWAT armour jetpack + boss arrest, Phelios boss kill, Kurotto
10x10 solve, Bunco full set, Duathlon full meet) — deep sessions
played, endings reasoned.

## Batch 35 (350/500) — 2026-12-22
Shithead (hand -> face-up -> blind face-down, 2 resets, 10/four-of-a-kind
burns, pickup pile, streamlined labelled), Beninese Draughts
(International 10x10, maximum capture, flying kings, notation/hint/undo),
Defender (wrap-around planet, landers lift humanoids, catch falling
humanoids +500, pods/swarmers/mutants/baiter, smart bomb, hyperspace,
radar), Stargate (shared Defender engine + warp gate to endangered
humanoid, invisio cloak meter), Moonwalker (hidden kids behind doors,
dance attack meter, hat throw, Mr. Big boss), Forgotten Worlds
(orbiting satellite cannon Z/X rotate, zenny, power, sky dragon boss),
Parity Sudoku (grey cells even, solver-verified unique, notes/hints),
Shakashaka (streamlined labelled: numbered black cells count touching
triangles, exact triangle budget, 6/8/10), Kismet (coloured pips
1&6 black/2&5 red/3&4 green, flush/same-colour categories, 15 rounds
vs CPU), Winter Biathlon (3 ski legs, 2 shooting ranges x5 targets,
miss = +3s penalty).
Categories: Arcade 68, Puzzle 73, Board & Card 83, Classic 6,
Action 68, Sports 52 = 350. Sitemap 361 URLs, doubled base 0,
dist/game 350 dirs.
Verification: tsc clean, build clean (350 games, 6 categories, 4
info, sitemap 361; new chunks ~0.25-12.3 kB raw, Stargate shares
Defender chunk), deep playtest tests/pt35.mjs 21/21 (Shithead 30 plays
burns 3, Beninese 19 moves you 16 CPU 18, Defender kills 4 score 750,
Stargate kills 4 score 700, Moonwalker rescued 2/3 kills 1,
Forgotten kills 5, Parity solved 81/81 20 grey cells, Shakashaka
solved clues 7/7 triangles 10/10, Kismet round 5, Biathlon into final
leg hits 2, mobile overflow 10/10, 0 errors), full e2e 790/790, 0
console/page errors, mobile overflow 0 home + all 350
(tests/e2e35b.log; first run tests/e2e35.log killed by service
restart at 423 checks, 0 fails, rerun clean).
Screenshots spot-checked visually (defender radar/mutant, moonwalker
kids/dance meter, shakashaka solved clues, kismet categories — clean;
header "Search 350 games").
Bugs found & fixed: Kismet dice faces rendered as identical dice emoji
(unreadable values) -> custom coloured pip grids + numeric CPU roll;
Defender landers lifted humanoids too fast (6/10 left in deep session)
-> slower descend/lift.
Not tested: live site (unpublished, no push), real-device touch,
full-length endings (Shithead loser finish, Beninese king endgame,
Defender/Stargate wave clear + humanoid catch-to-ground, Moonwalker
Mr. Big kill, Forgotten dragon kill, Shakashaka 8x8/10x10 solve,
Kismet full 15 rounds, Biathlon full meet) — deep sessions played,
endings reasoned.

## Batch 36 (360/500) — 2026-12-22
Karma (Palace variant, streamlined labelled: 2 resets, 7 forces low,
8 transparent, 10/four-of-a-kind burns, hand->face-up->blind),
Nigerien Draughts (International 10x10, maximum capture, flying kings,
notation/hint/undo), Joust (ostrich knight duels, eggs hatch stronger,
pterodactyl from wave 2 lanced from above +1000), Bubbles (sink bubble
cleans crumbs/ants to grow, broom/spider/razor, quota then centre
drain), Willow (magic-acorn platformer, trolls/death dogs/bats,
champion of Bavmorda gate boss, 3 stages), Last Duel (alternating
ground-car/sky-ship vertical shooter, power pods, fortress boss),
Odd Sudoku (circled cells odd 1/3/5/7/9, solver-verified unique,
notes/hints), Minesweeper Flags (12x12, 25 mines, dig/flag race vs
deducing CPU, first to 13), Balut (streamlined labelled Filipino dice:
Fours/Fives/Sixes/Straight/Full House/Choice/BALUT+30, vs CPU),
Skeleton (head-first sled, sprint start, banked curves, racing line,
wall scrapes, 4 runs total time).
Categories: Arcade 70, Puzzle 75, Board & Card 86, Classic 6,
Action 70, Sports 53 = 360. Sitemap 371 URLs, doubled base 0,
dist/game 360 dirs.
Verification: tsc clean, build clean (360 games, 6 categories, 4
info, sitemap 371), deep playtest tests/pt36.mjs 21/21 (Karma plays
30+, Nigerien 19 moves you 14 CPU 18, Joust kills 2 score 3500 wave 2,
Bubbles cleaned 4, Willow kills 3 progress 26%, Last Duel kills 5
power x2, Odd solved 81/81 circled 22, Flags you 1 CPU 3 moves 14
open 22, Balut round 5, Skeleton dist 450m, mobile overflow 10/10,
0 errors), full e2e 810/810, 0 console/page errors, mobile overflow
0 home + all 360 (tests/e2e36g.log; earlier runs: e2e36 808/810
bubbles+willow e2e checks, e2e36b killed by service restart at 232,
e2e36c hung in mobile at 705, e2e36d 809/810 flaky last-duel,
e2e36e thermo hint timeout crash, e2e36f killed by restart at 225 —
fixes below, rerun clean).
Screenshots spot-checked visually (bubbles sink/drain, joust egg
collect wave 2, skeleton racing line, minesweeper-flags field — clean;
header "Search 360 games").
Bugs found & fixed: Willow apostrophe syntax error (tsc); Bubbles
enemies too deadly in blind play (cleaned 4 then game over) -> slower
broom/spider chase, faster bubble, bigger clean radius, longer
invuln; Willow e2e never clicked Start -> test clicks Start; Last
Duel e2e flaky kills -> denser spawns, wider hitbox, carrier/turret
hp 4->3, e2e longer sweep + restart-if-over.
Not tested: live site (unpublished, no push), real-device touch,
full-length endings (Karma loser finish, Nigerien king endgame, Joust
pterodactyl kill, Bubbles drain/next sink, Willow champion kill,
Last Duel fortress/sky stage, Flags full match to 13, Balut full 7
rounds, Skeleton full 4 runs) — deep sessions played, endings reasoned.

## Batch 37 (370/500) — 2026-12-22
Scoundrel (solo dungeon cards: 44-card deck, rooms of 4 resolve 3,
one potion/room, weapon degrades to last slain, avoid never twice),
Chadian Draughts (International 10x10, maximum capture, flying
kings, notation/hint/undo), Mario Bros (sewer arena, bump platforms
to flip, kick flipped, POW x3, crabs 2 bumps, coins, phases),
Donkey Kong 3 (greenhouse spray, DK climbs down vines, bugs steal
5 flowers, super spray), Karnov (strongman platformer, fire
breath, ladders, treasure, 3 stages + gate bosses), Gondomania
(8-way aimed vertical shooter, gold drops, weapon shop between
stages, fortress bosses), Prime Sudoku (circled cells prime
2/3/5/7, solver-verified unique, notes/hints), Battleship Puzzle
(Bimaru 8x8, fleet 4/3/3/2/2/1/1/1, row/col counts, no-touch rule,
givens, hint/check), Generala (11 categories, Escalera/Full/Poker/
Generala/Double, +5 servida first-roll bonus, vs CPU), Luge
(feet-first sled, start handles, racing line, 2 runs total time).
Categories: Arcade 72, Puzzle 77, Board & Card 89, Classic 6,
Action 72, Sports 54 = 370. Sitemap 381 URLs, doubled base 0,
dist/game 370 dirs.
Verification: tsc clean, build clean (370 games, 6 categories, 4
info, sitemap 381), deep playtest tests/pt37.mjs 21/21 (Scoundrel
rooms 5 kills 8, Chadian 19 moves you 17 CPU 19, Mario score 2400,
DK3 kills 3 score 840 flowers 5/5, Karnov kills 4 progress 31%,
Gondomania kills 5, Prime solved 81/81 circled 18, Battleship
solved placed 17/17, Generala round 6, Luge dist 450m, mobile
overflow 10/10, 0 errors), full e2e 830/830, 0 console/page
errors, mobile overflow 0 home + all 370 (tests/e2e37b.log; first
run tests/e2e37.log killed by runtime restart at 418 checks, 0
fails, rerun clean).
Screenshots spot-checked visually (scoundrel cards/weapon-dull,
mario POW/platforms, karnov ladder/treasure, gondomania battlefield
— clean; header "Search 370 games").
Bugs found & fixed: Generala helpers cut during adaptation (tsc);
Mario coin missing onGround field (tsc); pt37 DK3 selector strict-
mode clash with related-game favorite buttons -> exact name;
Gondomania too deadly in blind play (kills 1, lives 0) -> slower
enemy fire/bullets, smaller hitbox, test aims diagonally up;
Battleship generator allowed ships to overlap (sol sometimes
14-16 segments, hint stuck, unsolvable) -> overlap check added,
then solved 17/17; Mario coin rate + kick radius up after a
score-0 blind run.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Scoundrel
dungeon clear, Chadian king endgame, Mario phase clear, DK3 stage
clear, Karnov boss/stage 3, Gondomania shop purchase/boss kill,
Generala full 11 rounds, Luge full 2 runs) — deep sessions played,
endings reasoned.

## Batch 38 (380/500) — 2026-12-22
Regicide (streamlined solo castle cards: 4J/4Q/4K tiers, suit powers
heal/draw/double/shield, enemy suit immunity, combos same-rank ≤10
or Ace+one, exact-kill recruit, yield), Central African Draughts
(International 10x10, maximum capture, flying kings, notation/
hint/undo), Wrecking Crew (4-floor demolition, hammer panels,
ladders, bomb chains, Gotchawrench/Foreman Spike bonks, phases),
Clu Clu Land (lane swimming, turn posts, hidden gold picture
ingots, sonic-wave stun + squash urchins, stages), Dragon Buster
(knight sword platformer, mid-air slash, flame sword, fire-
breathing dragon boss, princess rescue, stages), Tiger Road
(warrior monk, boomerang axe, double jump, tigers/ninjas/archers,
warlord boss, stages), Composite Sudoku (circled cells composite
4/6/8/9, solver-verified unique, notes/hints), Star Battle (one
star per row/col/region, no-touch rule, 6/7/8 sizes, check/hint),
Yacht (Korean Yacht Dice, 12 categories, Choice/Four of a Kind/
straights/YACHT 50, upper bonus +35 at 63), Bobsleigh (four-man
bob, sprint-push start, heavier steering, 4 heats total time).
Categories: Arcade 74, Puzzle 79, Board & Card 92, Classic 6,
Action 74, Sports 55 = 380. Sitemap 391 URLs, doubled base 0,
dist/game 380 dirs.
Verification: tsc clean, build clean (380 games, 6 categories, 4
info, sitemap 391; new chunks ~5.7-10.4 kB raw), deep playtest
tests/pt38.mjs 21/21 (Regicide defeated 2 in 5 plays, Central
African 19 moves you 17 CPU 18, Wrecking smashed 2 score 1600,
Clu found 3/13, Dragon kills 3 progress 41%, Tiger kills 4
progress 46%, Composite solved 81/81 circled 18, Star solved
6 stars 6 hints, Yacht round 6, Bob dist 501m, mobile overflow
10/10, 0 errors), full e2e 850/850, 0 console/page
errors, mobile overflow 0 home + all 380 (tests/e2e38d.log; earlier
runs 849/850 from flaky Flicky, then Regicide empty-hand dead-end
found by e2e screenshot and fixed, rerun clean).
Screenshots spot-checked visually (regicide royals/hand, wrecking
floors/panels/bombs, clu lanes/gold, star regions/stars — clean;
header "Search 380 games").
Bugs found & fixed: Star Battle stars/solved useMemo stale on
mutated marks array (hints placed but data-stars stayed 0) ->
plain computation; Regicide empty hand was a dead-end (yield-only) -> immediate defeat;
Wrecking Crew mobile overflow 6px (touch row)
-> smaller padding + flex-wrap, foes softened after blind run
lost all lives; e2e search placeholder 370->380.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Regicide
12-royal clear, Central African king endgame, Wrecking phase
clear, Clu picture/stage clear, Dragon/Tiger boss kill, Star
Battle 7x7/8x8 solve, Yacht full 12 rounds, Bobsleigh full
4 heats) — deep sessions played, endings reasoned.

## Batch 39 (390/500) — 2026-12-22
The Mind (streamlined cooperative 1-100 ascending vs 3 CPU
teammates with hesitation timing, levels/lives/throwing stars),
Congolese Draughts (International 10x10, maximum capture, flying
kings, notation/hint/undo), Balloon Fight (flap physics, pop
balloonists by landing, parachuter kick, leaping fish, waves),
Ice Climber (scrolling ice-brick climb, hammer/head-smash, Topi
seals repair holes, vegetables, condor summit), Magic Sword
(sword platformer, key frees ally who follows and shoots, iron
key door, dragon boss gate), Chiki Chiki Boys (twin brothers
swap leader, coins, shop huts, Ogre King boss), Square Sudoku
(circled square digits 1/4/9, solver-verified unique, notes/
hints), Color Nonogram (multi-colour run clues, same-colour gap
rule, 7 curated pictures 8x8/10x10, hint/check), Poker Dice
(9-A card dice vs CPU, 7 poker categories), Speed Skating
(500m stride rhythm, crossover curves lean, 2 heats total time).
Duplicate check: Nonogram already existed, so Color Nonogram is
a distinct multi-colour game; other 9 new.
Categories: Arcade 76, Puzzle 81, Board & Card 95, Classic 6,
Action 76, Sports 56 = 390. Sitemap 401 URLs, doubled base 0,
dist/game 390 dirs.
Verification: tsc clean, build clean (390 games, 6 categories, 4
info, sitemap 401; new chunks ~7.1-15 kB raw), deep playtest
tests/pt39.mjs 21/21 (Mind level 3 lives 2 mistakes 1, Congolese
19 moves you 15 CPU 19, Balloon pops 3 score 1750, Ice height
12% broken 1, Magic kills 3 progress 60%, Chiki kills 3
progress 61% coins 84, Square solved 81/81 circled 15, Color
solved 44/44, Poker round 5, Skate dist 322m, mobile overflow
10/10, 0 errors), full e2e 870/870, 0 console/page errors,
mobile overflow 0 home + all 390 (tests/e2e39.log).
Screenshots spot-checked visually (the-mind level clear,
balloon-fight parachuter kick, ice-climber bricks/carrot,
color-nonogram solved apple — clean; header "Search 390 games").
Bugs found & fixed: poker-dice unused variable (tsc); pt39 Mind
test needed Next-level click on clear phase.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Mind
level 12, Congolese king endgame, Balloon wave clear, Ice
condor/stage clear, Magic/Chiki boss kill, Color 10x10 solve,
Poker full 7 rounds, Skating full 2 heats) — deep sessions
played, endings reasoned.

## Batch 40 (400/500) — 2026-12-22
Hanabi (streamlined cooperative fireworks vs 2 CPU teammates Mia/Leo,
hidden own hand, colour/rank clues, stacks 1-5, 3 strikes, 25 perfect),
Gabonese Draughts (International 10x10, maximum capture, flying kings,
notation/hint/undo), Excitebike (motocross throttle/turbo/lanes/ramps,
air pitch + level landings, temperature gauge, mud, cool strips, 3 rivals),
Duck Hunt (3 shots per duck, colour points 500/800/1200, bag quota
rounds, laughing dog), Ghouls 'n Ghosts (armour-strip hits, double jump,
lance/dagger/torch, chests, Astaroth boss), Cadash (action-RPG hero
choice Fighter/Mage/Priest/Ninja, XP levels, gold, shop hut heal/upgrade,
Balrog boss), Cube Sudoku (circled cube digits 1/8, solver-verified
unique, notes/hints), Kakuro Cross (cross-shaped 7x7 Kakuro, hand-verified
solution, 3 levels, hints), Crown and Anchor (sailors' symbol dice
betting, chip sizes, match payouts, growing bank), Short Track Skating
(pack racing, stride rhythm, crossover curves, two finals total time).
Duplicate check: Kakuro already existed, so Kakuro Cross is a distinct
cross-shaped variant; other 9 new.
Categories: Arcade 78, Puzzle 83, Board & Card 98, Classic 6,
Action 78, Sports 57 = 400. Sitemap 411 URLs, doubled base 0,
dist/game 400 dirs.
Verification: tsc clean, build clean (400 games, 6 categories, 4
info, sitemap 411; new chunks ~5.7-10 kB raw), deep playtest
tests/pt40.mjs 21/21 (Hanabi score 3 turns 5 strikes 0, Gabonese
19 moves you 15 CPU 18, Excitebike dist 458 crash 1, Duck Hunt
bagged 3/4 score 2100, Ghouls kills 3 progress 39, Cadash kills 3
progress 27, Cube solved 81/81 circled 12, Kakuro Cross solved
21/21, Crown bank 110 rolls 6, Short Track dist 323, mobile
overflow 10/10, 0 errors), full e2e 890/890, 0 console/page
errors, mobile overflow 0 home + all 400 (tests/e2e40.log).
Screenshots spot-checked visually (hanabi stacks/clues, duck-hunt
duck/crosshair/dog, cadash valley, crown-and-anchor dice/bets —
clean; header "Search 400 games").
Bugs found & fixed: Excitebike air pitch too twitchy (blind throttle
crashed every landing) -> pitch rate 2.4->1.5, crash threshold
0.65->0.9, rebuilt before full e2e; e2e search placeholder 390->400.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Hanabi
25/perfect or 3-strike finish, Gabonese king endgame, Excitebike
full race finish, Duck Hunt round clear/game over, Ghouls/Cadash
boss kill + stage clear, Crown bank empty, Short Track full
2 finals) — deep sessions played, endings reasoned.

## Batch 41 (410/500) — 2026-12-22
The Crew (streamlined cooperative trick-taking, 3 CPU astronauts,
task cards assigned to specific players, rockets trump, missions),
Equatorial Guinean Draughts (International 10x10, maximum capture,
flying kings, notation/hint/undo), Hogan's Alley (light-gun windows,
shoot gangsters only, innocents cost life, 6-shot magazine/reload,
quota rounds), Wild Gunman (high-noon reaction duels, foul on early
draw, fake-draw twitches from round 3, 3 losses ends), Demon's Crest
(gargoyle platformer, double-jump + glide, fireballs, crest collect,
Phalanx dragon boss), King of Dragons (5-hero fantasy brawler, lanes,
level-ups, treasure, Gildiss dragon boss), Fibonacci Sudoku (circled
1/2/3/5/8, solver-verified unique, notes/hints), Country Road
(streamlined Nikoli loop through every coloured region in one stretch,
number = loop cells in region, 6x6/8x8/10x10), Chuck-a-Luck
(carnival dice cage betting, 1 match even, 2 pays 2-to-1, chuck
10-to-1), Figure Skating (timing-needle elements, short + free
program vs 3 rivals, falls/GOE).
Duplicate check: all 10 new (Ship Captain Crew / Wrecking Crew are
distinct games). Final target remains 500 only.
Categories: Arcade 80, Puzzle 85, Board & Card 101, Classic 6,
Action 80, Sports 58 = 410. Sitemap 421 URLs, doubled base 0,
dist/game 410 dirs.
Verification: tsc clean, build clean (410 games, 6 categories, 4
info, sitemap 421; new chunks ~5.6-8.7 kB raw), deep playtest
tests/pt41.mjs 21/21 (Crew tricks 5 tasks 1/3, Eq. Guinean 19 moves
you 15 CPU 19, Hogan hits 4/4 shots score 1400 lives 3, Gunman
3 wins 0.047s draw, Demon's Crest kills 4 progress 26, King of
Dragons kills 3 progress 33, Fibonacci solved 81/81 circled 18,
Country Road solved regions 8/8, Chuck rolls 6, Skating program 2
clean 4 falls 3, mobile overflow 10/10, 0 errors), full e2e
910/910, 0 console/page errors, mobile overflow 0 home + all 410
(tests/e2e41.log).
Screenshots spot-checked visually (country-road solved loop/regions,
hogans-alley windows/explosion — clean; header "Search 410 games").
Bugs found & fixed: Crew mission failed on trick 1 in first deep run
-> task cards now rank >= 6, CPU ducks under task tricks and leads
into teammates' task suits (then tricks 5, task complete); that
duck logic crashed on incomplete tricks (null suit) -> trickWinner
null-safe, rebuild + pt41 rerun 21/21; e2e search placeholder
400->410.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Crew mission
win, Eq. Guinean king endgame, Hogan round clear/game over, Gunman
3-loss finish, Demon's Crest/King of Dragons boss kill + stage clear,
Country Road 10x10 solve, Chuck bank empty, Skating full 2 programs
medal) — deep sessions played, endings reasoned.

## Batch 42 (420/500) — 2026-12-23
The Fox in the Forest (streamlined trick-taking vs CPU, decree trump,
odd-tricks scoring 0-3/7-9=6, 4/5/6=1/2/3, 10+=0, first to 21),
Sao Tomean Draughts (International 10x10, maximum capture, flying
kings, notation/hint/undo), Gumshoe (detective run/jump/shoot with
aim up/down, balloon pops, mob boss rescue), Stack-Up (R.O.B. crane
stacks conveyor blocks to rebuild target tower vs clock, wrong drop
-5s, levels grow), Knights of the Round (Arthur/Lancelot/Perceval
brawler, lanes, level-ups, Garibaldi boss, Holy Grail), Warriors of
Fate (five Shu generals brawler, Lu Bu boss), Triangular Sudoku
(circled 1/3/6, solver-verified unique, notes/hints), Tilepaint
(Nikoli: region clue = black count, all black connected, no 2x2,
6x6/8x8/10x10, generated from real solution, rule-based win),
Grand Hazard (streamlined historic dice: main 5-9, main wins even,
2/3/11/12 hazard loses, chance before main wins), Ice Dancing
(rhythm + free dance timing needle, twizzles/lifts, perfect unison).
Duplicate check: all 10 new. Final target remains 500 only.
Categories: Arcade 82, Puzzle 87, Board & Card 104, Classic 6,
Action 82, Sports 59 = 420. Sitemap 431 URLs, doubled base 0,
dist/game 420 dirs.
Verification: tsc clean, build clean (420 games, 6 categories, 4
info, sitemap 431; new chunks ~5.8-8.5 kB raw), deep playtest
tests/pt42.mjs 21/21 (Fox tricks 8 mine 4 cpu 4, Sao Tomean 19
moves you 15 cpu 18, Gumshoe progress 32 kills 4 balloons 3,
Stack-Up placed 5/9, Knights progress 30 kills 2, Warriors
progress 29 kills 2, Triangular solved 81/81 circled 14,
Tilepaint solved painted 14 regions 8/8, Hazard rolls 6,
Ice Dancing score 74 clean 4 falls 3 program 2, mobile overflow
10/10, 0 errors), full e2e 930/930, 0 console/page errors, mobile
overflow 0 home + all 420 (tests/e2e42b.log; first run killed by
service restart at 447 checks, 0 fails, rerun clean).
Screenshots spot-checked visually (fox tricks/cards, stack-up
target/conveyor towers, tilepaint solved regions/clues, gumshoe
city/detective — clean; header "Search 420 games").
Bugs found & fixed: pt42 header truncated (go not defined) -> header
rebuilt from pt41; Stack-Up deep test blind column-trying racked up
111 mistakes/-5s penalties before placing 5 (test behaviour, game
correctly penalised; placed check still passed).
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Fox match
to 21, Sao Tomean king endgame, Gumshoe/Knights/Warriors boss kill
+ stage clear, Stack-Up level clear, Tilepaint 8x8/10x10 solve,
Hazard bank empty, Ice Dancing full 2 dances medal) — deep
sessions played, endings reasoned.

## Batch 43 (430/500) — 2026-12-23
Claim (streamlined two-phase trick-taking: phase 1 winner claims
face-up card, loser blind; phase 2 trump tricks, first to 25),
Angolan Draughts (International 10x10, maximum capture, flying
kings, notation/hint/undo), Gyromite (Professor Hector zaps Smicks,
aim up/down, dynamite, Smick king boss), Mach Rider (motorcycle
combat highway, accelerate/steer/shoot, fuel, 3000m sectors),
Captain Commando (Captain/Mack/Baby/Hoover brawler, dinosaur boss),
Battle Circuit (Cyber Blue/Captain Silver/Yellow Iris/Alien Green
brawler, Dr Saturn boss), Pentagonal Sudoku (circled 1/5,
solver-verified unique, notes/hints), Creek (Nikoli corner-count
black/white painting, white connected, 6x6/8x8/10x10), Passage
(streamlined historic three-dice over/under, exact 10/11 passage
house takes half), Pairs Skating (short program + free skate timing
needle, lifts/throws/death spiral).
Duplicate check: all 10 new. Final target remains 500 only.
Categories: Arcade 84, Puzzle 89, Board & Card 107, Classic 6,
Action 84, Sports 60 = 430. Sitemap 441 URLs, doubled base 0,
dist/game 430 dirs.
Verification: tsc clean, build clean (430 games, 6 categories, 4
info, sitemap 441; new chunks ~5.1-8.7 kB raw), deep playtest
tests/pt43.mjs 21/21 (Claim stage 2 tricks 3 mine 2 cpu 1, Angolan
19 moves you 16 cpu 17, Gyromite progress 32 kills 4 dynamite 3,
Mach Rider dist 440 kills 5 fuel 86, Captain progress 31 kills 3,
Battle progress 31 kills 3, Pentagonal solved 81/81 circled 14,
Creek solved decided 36 clues 25/25, Passage rolls 6 wins 1 bank
82, Pairs score 73 clean 4 falls 5 program 2, mobile overflow
10/10, 0 errors), full e2e 950/950, 0 console/page errors, mobile
overflow 0 home + all 430 (tests/e2e43d.log).
Screenshots spot-checked visually (claim phase 2/trump cards, mach
rider highway, creek solved corner clues, captain commando brawler
— clean; header "Search 430 games").
Bugs found & fixed: pt43 header truncated (fox fragment) -> rebuilt;
"Passage" name clashed with old President/Sevens /Pass/ e2e
selectors (strict-mode crash at 190 checks) -> exact button names;
flaky Patches hint check hardened (up to 3 hints); e2e reruns:
first crashed on Pass selector, second Thermo hint timeout at 338,
third service-restart kill at 512 with 1 flaky Patches fail, final
rerun 950/950 clean; e2e search placeholder 420->430.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Claim match
to 25, Angolan king endgame, Gyromite/Captain/Battle boss kill +
stage clear, Mach Rider sector clear, Creek 8x8/10x10 solve,
Passage bank empty, Pairs full 2 programs medal) — deep sessions
played, endings reasoned.

## Batch 44 (440/500) — 2026-12-23
Schnapsen (streamlined Austrian trick game: marriages 20/40, trump
Jack exchange, close talon forces follow-suit, first to 66, match
points to 7), Mozambican Draughts (International 10x10, maximum
capture, flying kings, notation/hint/undo), Urban Champion (street
brawler, high/low punch, block, manhole push, falling flowerpots),
10-Yard Fight (gain 10 in 4 downs, dodge/stiff-arm tacklers,
touchdowns, quarters), Armored Warriors (Rash/Justice/Guldin/Sirene
mech brawler, Raian war machine boss), Cyberbots (Blodia/Reptos/
Lightning/Super-8 VA brawler, Warlock boss), Hexagonal Sudoku
(circled 1/6, solver-verified unique, notes/hints), Mochikoro
(Nikoli white rectangles, area clues, corner-connected, no 2x2
black, 6x6/8x8/10x10 verified templates), Mia Dice (streamlined
two-dice bluffing, doubles then Mia 21 highest, lives), Synchronized
Swimming (technical + free routine timing needle, lifts/spins).
Duplicate check: all 10 new. Final target remains 500 only.
Categories: Arcade 86, Puzzle 91, Board & Card 110, Classic 6,
Action 86, Sports 61 = 440. Sitemap 451 URLs, doubled base 0,
dist/game 440 dirs.
Verification: tsc clean, build clean (440 games, 6 categories, 4
info, sitemap 451; new chunks ~5.9-9.3 kB raw), deep playtest
tests/pt44.mjs 21/21 (Schnapsen tricks 6 pts 54-45, Mozambican 19
moves you 15 cpu 19, Urban hits 4, Yard gained 24 ball on 44,
Armored progress 30 kills 3, Cyberbots progress 30 kills 3,
Hexagonal solved 81/81 circled 14, Mochikoro solved decided 36
clues 3/3 rectangles 4, Mia claims 6, Sync score 89 clean 6
program 2, mobile overflow 10/10, 0 errors), full e2e 970/970,
0 console/page errors, mobile overflow 0 home + all 440
(tests/e2e44b.log; first run killed by runtime restart at 473
checks, 0 fails, rerun clean; cosmetic emoji-size fix after e2e,
rebuild + pt44 rerun 21/21).
Screenshots spot-checked visually (schnapsen cards/trump, urban
street/manhole, yard field/runner, mochikoro solved rectangles,
mia claim/decide — clean; header "Search 440 games").
Bugs found & fixed: Mochikoro template rectangles at grid edge were
diagonally isolated (8x8/10x10) -> widened neighbouring rectangles,
all templates re-verified (no orth adjacency, no 2x2 black, king-
connected); initial Mochikoro puzzle/state generated separately ->
single initial puzzle; Hexagonal solved message said 1, 3 or 6 ->
1 or 6; Urban/Yard emoji oversized in screenshots -> resized.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Schnapsen
match to 7, Mozambican king endgame, Urban 2-round win, Yard
touchdown/turnover finish, Armored/Cyberbots boss kill + stage
clear, Mochikoro 8x8/10x10 solve, Mia full lives finish, Sync full
2 routines medal) — deep sessions played, endings reasoned.

## Batch 45 (450/500) — 2026-12-23
Mariage (streamlined German 32-card trick game: marriages 20/40,
trump exchange, close talon, first to 66, match to 7), Zambian
Draughts (International 10x10, maximum capture, flying kings,
notation/hint/undo), Soccer NES (5-a-side retro football, pass/
shoot/tackle/keepers, 90s vs CPU), Tennis NES (top-down retro
tennis, swing timing + aim, 15/30/40 deuce, first to 2 games),
Alien vs Predator (Dutch/Linn/Predator/Schaefer brawler, Predator
elder boss), Tower of Doom (Fighter/Cleric/Elf/Dwarf D&D brawler,
Archlich Deimos boss), Heptagonal Sudoku (circled 1/7,
solver-verified unique, notes/hints), Shirokuro (connect same-
colour circle pairs, paths never cross, undo/hint, 6x6/8x8/10x10),
Mäxchen Dice (German two-dice bluffing, Mäxchen 21 highest, lives),
Diving (springboard + platform rounds, timing needle, rip entries).
Duplicate check: all 10 new (Soccer/Tennis NES distinct from Beach
Soccer/Sports Tennis). Final target remains 500 only.
Categories: Arcade 88, Puzzle 93, Board & Card 113, Classic 6,
Action 88, Sports 62 = 450. Sitemap 461 URLs, doubled base 0,
dist/game 450 dirs.
Verification: tsc clean, build clean (450 games, 6 categories, 4
info, sitemap 461), deep playtest tests/pt45.mjs 21/21 (Mariage
tricks 6 pts 28-63, Zambian 19 moves you 15 cpu 18, Soccer shots 2
time 85, Tennis pts 0-2 rally played, AvP progress 31 kills 3,
Tower progress 31 kills 3, Heptagonal solved 81/81 circled 14,
Shirokuro solved 4/4, Mäxchen claims 6, Diving score 69 clean 5
program 2, mobile overflow 10/10, 0 errors), full e2e 990/990,
0 console/page errors, mobile overflow 0 home + all 450
(tests/e2e45h.log; earlier runs: Thermo hint timeout crash at 338,
runtime-restart kills at 262/222/500, 989/990 flaky Bosconian then
Soccer then Bubbles blind-play checks — all hardened, final rerun
clean). Screenshots spot-checked visually (mariage cards/trump,
soccer pitch, tennis court, shirokuro solved paths — clean; header
"Search 450 games"; soccer players redrawn as jersey circles after
screenshot review).
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Mariage
match to 7, Zambian king endgame, Soccer full 90s win, Tennis full
match win, AvP/Tower boss kill + stage clear, Shirokuro 8x8/10x10
solve, Mäxchen full lives finish, Diving full 2 rounds medal) —
deep sessions played, endings reasoned.

## Batch 46 (460/500) — 2026-12-23
Sixty-Six (streamlined 24-card trick game, marriages, trump
exchange, close talon, first to 66, match to 7), Zimbabwean
Draughts (International 10x10, maximum capture, flying kings,
notation/hint/undo), Golf NES (retro 9 holes, aim + hold-release
power swing, sand slows, water penalty, trees bounce), Baseball
NES (retro batting vs CPU pitcher — fastball/curve/slider/
changeup, swing timing, balls/walks, runners, 3 innings), Shadow
over Mystara (Fighter/Cleric/Elf/Dwarf brawler, red dragon boss),
The Punisher (Punisher/Nick Fury brawler, Kingpin boss), Octagonal
Sudoku (circled 1/8, solver-verified unique, notes/hints), Aqre
(region black counts exact, all black connected, no 4 consecutive
either colour; verified solution templates under rotation/
reflection, generated regions/clues, rule-based win, 6x6/8x8/
10x10), Chicago Dice (targets climb 2 to 12, exact total scores
the target, vs CPU), Synchronized Diving (springboard + platform
pairs on the timing needle).
Duplicate check: all 10 new (Golf/Baseball NES distinct from Mini
Golf/Sports Baseball; Synchronized Diving distinct from Diving/
Synchronized Swimming). Final target remains 500 only.
Categories: Arcade 88, Puzzle 95, Board & Card 115, Classic 6,
Action 88, Sports 63 = 460. Sitemap 471 URLs, doubled base 0,
dist/game 460 dirs.
Verification: tsc clean, build clean (460 games, 6 categories, 4
info, sitemap 471; new chunks ~4.7-9.3 kB raw), deep playtest
tests/pt46.mjs 21/21 (Sixty-Six tricks 6 pts 16-60, Zimbabwean 19
moves you 17 cpu 17, Golf hole 2 strokes 2 total 2, Baseball runs
3-0 hits 3 inning 1, Mystara progress 31 kills 3, Punisher
progress 32 kills 3, Octagonal solved 81/81 circled 14, Aqre
solved black 15 clues 10/10, Chicago score 4-0 target 7 rolls 6,
Sync Diving score 91 clean 5 program 2, mobile overflow 10/10,
0 errors), full e2e 1010/1010, 0 console/page errors, mobile
overflow 0 home + all 460 (tests/e2e46b.log; first run killed by
service restart at 439 checks, 0 fails, rerun clean). Screenshots
spot-checked visually (golf hole/power, baseball diamond, aqre
solved grid, sixty-six cards/trump — clean; header "Search 460
games"; golf power bar reset after swing after screenshot review,
rebuilt before e2e).
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Sixty-Six
match to 7, Zimbabwean king endgame, Golf full 9 holes, Baseball
full 3 innings win, Mystara/Punisher boss kill + stage clear,
Aqre 8x8/10x10 solve, Chicago full 11 rounds, Sync Diving full 2
rounds medal) — deep sessions played, endings reasoned.

## Batch 47 (470/500) — 2026-12-23
Ulti (streamlined Hungarian solo card game: Parti/Ulti/Betli
contracts, trump 7 last trick, marriages 20/40, follow/head-trick
rules), Malawian Draughts (International 10x10, maximum capture,
flying kings, notation/hint/undo), Pinball NES (plunger, flippers,
pop bumpers, PINB lanes, drop targets, multiplier, tilt nudge),
Volleyball NES (retro indoor 2v2, auto-switch control, CPU
teammate, bump/set/spike, first to 15 best of 3 sets), Cadillacs &
Dinosaurs (Jack/Hannah/Mustapha/Mess jungle brawler, T. rex boss),
Saturday Night Slam Masters (4 wrestlers, 6-bout ladder to
Scorpion, strike/grapple-throw/pin, mash to kick out), Nonagonal
Sudoku (circled 1/9, solver-verified unique, notes/hints), Dotchi
Loop (Nikoli: one loop through white circles avoiding black, each
room all-straight or all-turning; generated from a real loop +
rooms, rule-based win, 6x6/8x8/10x10), Boston Dice (Going to
Boston: keep highest of 3, higher of 2, last die; first to 5
rounds), Trampoline (push timing for height, arrow-key tricks,
centred landings, 10-bounce routine + final vs 3 rivals).
Duplicate check: all 10 new (Volleyball NES distinct from Sports
Volleyball as retro indoor 2v2). Final target remains 500 only.
Categories: Arcade 92, Puzzle 97, Board & Card 119, Classic 6,
Action 92, Sports 64 = 470. Sitemap 481 URLs, doubled base 0,
dist/game 470 dirs.
Verification: tsc clean, build clean (470 games, 6 categories, 4
info, sitemap 481; new chunks ~5.1-9.0 kB raw), deep playtest
tests/pt47.mjs 21/21 (Ulti tricks 8 pts 40-40, Malawian 19 moves
you 15 cpu 17, Pinball score 3500 bumperHits 4, Volleyball NES
rallies 3 score 0-3 spikes 3, Cadillacs progress 32 kills 2,
Slam strikes 3 throws 2 ehp 1, Nonagonal solved 81/81 circled 14,
Dotchi solved edges 20 white 14 black 6, Boston wins 1-1 round 3
throws 9, Trampoline score 344 program 2 bounce 3 tricks 3,
mobile overflow 10/10, 0 errors), full e2e 1030/1030, 0
console/page errors, mobile overflow 0 home + all 470
(tests/e2e47b.log; first run killed by runtime restart at 443
checks, 0 fails, rerun clean). Screenshots spot-checked visually
(pinball flippers/score, dotchi solved loop/rooms, ulti trick/
cards, slam ring — clean; header "Search 470 games").
Bugs found & fixed: Pinball shooter-lane diagonal blocked launch
(ball drained 3x, score 0) -> removed blocker, lane fallback =
free relaunch; Slam quick-tap attacks lost between frames (only
2 landed, player pinned) -> queued strike/grapple on keydown/touch
+ softer enemy cadence; Boston mobile overflow 23px -> responsive
dice/gap; Trampoline push window widened, trick height threshold
lowered; pt47 Boston selector clashed with Durak Throw-In
favorite -> exact name.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Ulti
contract finish, Malawian king endgame, Pinball extra ball/game
over, Volleyball NES full match, Cadillacs T. rex kill, Slam
ladder/pin finish, Dotchi 8x8/10x10 solve, Boston full 5 rounds,
Trampoline final medal) — deep sessions played, endings reasoned.

## Batch 48 (480/500) — 2026-12-23
Tarock (streamlined Königrufen: tarocks I-XXI trumps, Sküs excuse,
call a King for a secret partner or Solo, 30 card points wins),
Botswanan Draughts (International 10x10, maximum capture, flying
kings, notation/hint/undo), Rad Racer (pseudo-3D highway racer,
turbo double points, checkpoints), R.C. Pro-Am (top-down RC racing,
3 laps vs 3 rivals, turbo/wrench pickups, oil slicks, grass slow),
Muscle Bomber (tag-team wrestling, partner assist strikes, ladder
to Scorpion, pin), Ring of Destruction (mech-armour wrestling,
armour cracks at 2/3 and shatters at 1/3 health), Decagonal Sudoku
(circled cells hold 1, solver-verified unique, notes/hints),
Pencils (Nikoli: body/tip/line partition, exact-cover generation
and rule-based win validation, 5x5/7x7), Hooligan Dice (call a row
after rolling, Hooligan straight 20, five-of-a-kind banks and
rerolls, 7 rounds vs CPU), Rhythmic Gymnastics (hoop/ball/clubs/
ribbon timing-needle routines vs 3 rivals).
Duplicate check: all 10 new. Final target remains 500 only.
Categories: Arcade 94, Puzzle 99, Board & Card 122, Classic 6,
Action 94, Sports 65 = 480. Sitemap 491 URLs, doubled base 0,
dist/game 480 dirs.
Verification: tsc clean, build clean (480 games, 6 categories, 4
info, sitemap 491), deep playtest tests/pt48.mjs 21/21 (Tarock
tricks 9 pts 36-2, Botswanan 19 moves you 15 cpu 17, Rad Racer
score 701 overtakes 3, RC Pro-Am progress 3 pickups 4, Muscle
strikes 2 throws 2 assists 1, Ring strikes 2 throws 1 armorBreaks
2, Decagonal solved 81/81 circled 9, Pencils solved 25/25 pencils
7, Hooligan filled 4 score 56-30, Rhythmic score 26 program 3,
mobile overflow 10/10, 0 errors), full e2e 1050/1050, 0
console/page errors, mobile overflow 0 home + all 480
(tests/e2e48b.log; first run killed by service restart at 412
checks, 0 fails, rerun clean). Screenshots spot-checked visually
(rc-pro-am track/cars, pencils solved grid, tarock trick/cards,
hooligan sheet — clean; header "Search 480 games").
Bugs found & fixed: pt48 Rad Racer missed the Play button (test
fix); Tarock card-point total was inconsistent with the stated
target -> pip/tarock points zeroed, 30-point target; RC Pro-Am
gate order/direction corrected to anticlockwise from the start.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings (Tarock
deal finish, Botswanan king endgame, Rad Racer course finish, RC
Pro-Am full 3-lap podium, Muscle/Ring ladder champion, Pencils
7x7 solve, Hooligan full 7 rounds, Rhythmic full all-around medal)
— deep sessions played, endings reasoned.

## Batch 49 (490/500) — 2026-12-23
Games: Zwanzigerrufen (Board & Card, streamlined Austrian tarock:
call trump XX-XVI for hidden partner or Solo, 30 card points wins,
labelled streamlined), Namibian Draughts (Board & Card, 10x10
maximum capture, flying kings), Road Blasters (Arcade, Rad Racer
engine + queued cannon blast, touch FIRE), Spy Hunter (Arcade,
Highway Patrol engine: shoot/oil/weapons van/civilians), X-Men
Arcade (Action, Cyclops/Wolverine/Storm/Colossus, Magneto boss),
The Simpsons Arcade (Action, Homer/Marge/Bart/Lisa, Mr Burns
boss), Hendecagonal Sudoku (Puzzle, circled cells hold 1),
Five Cells (Puzzle, Nikoli pentomino partition, clue = border
edges incl. outer boundary, rule-based win), Thirty Dice (Board
& Card, six dice keep-at-least-one, under/exact/over-hunt rules),
Artistic Gymnastics (Sports, Floor/Vault/Bars/Beam timing).
Duplicate check: all 10 new (Kuromasu/Heyawake/Kurotto already
done, so Five Cells; Highway Patrol was Spy Hunter-style but Spy
Hunter itself new). Categories: Arcade 96, Puzzle 101, Board &
Card 125, Classic 6, Action 96, Sports 66 = 490. Sitemap 501
URLs, doubled base 0, dist/game 490 dirs.
Verification: tsc clean, build clean (490 games, 6 categories, 4
info, sitemap 501), deep playtest tests/pt49.mjs 21/21 final run
(Zwanzigerrufen tricks 9 pts 9-34, Namibian 19 moves you 16 cpu
15, Road Blasters score 500 speed 168 kills 2, Spy Hunter score
114 dist 353 kills 1 armor 100, X-Men progress 32 kills 2,
Simpsons progress 30 kills 2, Hendecagonal solved 81/81 circled
9 hints 43, Five Cells solved 25/25 clues 8, Thirty round 4
lives 29-25 throws 12, Artistic score 24 apparatus 2 clean 3,
mobile overflow 10/10, 0 errors). Full e2e complete run
1069/1070, 0 console/page errors (tests/e2e49b.log) — sole fail
Road Blasters mobile overflow 25px from the new FIRE button row;
fixed with flex-wrap + smaller button, rebuilt, pt49 mobile
re-verified no overflow; two further full-e2e reruns were killed
by service restarts at 419 and 482 checks with 0 fails before the
kill (tests/e2e49.log, tests/e2e49c.log), so no single clean
1070/1070 run exists. Screenshots spot-checked visually
(five-cells solved pentominoes, road-blasters road/cars,
thirty-dice sheet, zwanzigerrufen trick/cards — clean; header
"Search 490 games").
Bugs found & fixed: brawler deep test brief Space taps missed
attack frames (hold Right+Space, kills now required); Road
Blasters blast could miss between frames (queued fire, wider
aim, touch FIRE button, canvas label); X-Men/Simpsons boss drew
the T. rex emoji and jungle text (boss kind + city/Springfield);
old Super Cobra e2e check flaky (max-dist tracking + Fly again
restart, passed in rerun); Road Blasters mobile overflow above.
Not tested: live site (unpublished, no push), real-device touch
(Playwright mobile viewport only), full-length endings
(Zwanzigerrufen deal finish, Namibian king endgame, Road
Blasters/Spy Hunter course finish, X-Men/Simpsons boss clear,
Five Cells 10x5 solve, Thirty full elimination, Artistic full
all-around medal) — deep sessions played, endings reasoned.

## Batch 50 (FINAL) — 500/500 complete (2026-12-23/24)
Games: Dreiertarock (Board, streamlined labelled: 54-card deck,
16 each, talon two packets of 3, take packet + discard 3 or Solo,
declarer vs both defenders, 54 of 106 nominal points wins),
South African Draughts (Board, International 10x10 maximum
capture, flying kings), Out Run (Arcade, coastal sunset
checkpoint racer, turbo, fork routes), Chase H.Q. (Arcade, ram
the suspect 3x to arrest, turbo charges, HQ van), Teenage
Mutant Ninja Turtles (Action, lane brawler, Foot Clan, pizza,
Shredder), Sunset Riders (Action, Wild West gun brawler, Sir
Richard Rose), Dodecagonal Sudoku (Puzzle, circled cells = 1,
solver-verified unique), Tasukuea (Puzzle, Nikoli square
shading, rule-validated win, generated 6x6/8x8/10x10), Faro
Dice (Board, streamlined hazard-bank dice, first to 200 or
richest after 12 rounds), Breakdancing (Sports, timing-needle
battle, 4 rounds). Duplicate check: all 10 slugs new (0 registry
hits each); Kuromasu/Nurikabe/Heyawake/Minesweeper already
existed, so Tasukuea was the puzzle pick.
Categories final: Arcade 98, Puzzle 103, Board & Card 128,
Classic 6, Action 98, Sports 67 = 500. Sitemap 511 URLs,
dist/game 500 dirs, doubled base path 0.
Verified: tsc clean, build clean (postbuild "500 games, 6
categories, 4 info pages, sitemap 511 URLs"), deep playtest
tests/pt50.mjs 21/21 (Dreiertarock tricks 10 pts 20-54 blind
low-card play, South African 19 moves you 15 cpu 18, Out Run
score 660 overtakes 3 stage 2, Chase H.Q. score 757 dist 394
armor 68, TMNT progress 32 kills 2, Sunset progress 28 kills 3,
Dodecagonal solved 81/81 circled 9 hints 43, Tasukuea solved
36/36 clues 7 squares 8 hints 29, Faro round 5 bank 100-100,
Breakdancing score 19 round 2 clean 3 perfect 1, mobile
overflow 10/10, 0 errors). Screenshots spot-checked visually
(out-run fork/checkpoint, tasukuea solved grid, dreiertarock
trick/cards, TMNT lane — clean; header "Search 500 games").
Full e2e: first complete run 1089/1090 (tests/e2e50.log), sole
fail old Cosmic Serpent flaky check, hardened (longer sweep);
rerun killed by service restart at 360 checks 0 fails
(tests/e2e50b.log); next complete run 1089/1090
(tests/e2e50c.log), sole fail old Final Star Force flaky check,
hardened (longer sweep); rerun killed by service restart at 438
checks 0 fails (tests/e2e50d.log); final single clean run
1090/1090, 0 console/page errors, mobile overflow 0 incl.
Road Blasters (tests/e2e50e.log). This also closes the Batch 49
outstanding clean-full-e2e requirement.
500 CAP REACHED — no more games. Local only, no push, not
published; publish approval pending with Kazi Abir. Next per
his plan: publish decision, then games one at a time to sell on
the platform he will reveal.
Not tested: live site (unpublished), real-device touch
(Playwright mobile viewport only), full-length endings
(Dreiertarock deal finish, South African king endgame, Out
Run/Chase H.Q. course finish + arrest, TMNT/Sunset boss clear,
Tasukuea 10x10 solve, Faro full match, Breakdancing full
battle) — deep sessions played, endings reasoned.

## 3D Premium Redesign (2026-12-29, boss order, LOCAL ONLY — not published)
Research docs/3D-RESEARCH.md; plan revised 5 times docs/3D-PLAN.md before building;
worker Antigravity (gemini-helium-high), manager-verified each task T1-T6, notes
docs/NOTES-3D.md. Stack installed: three 0.188.0 (lazy hero chunk gzip 195.81 kB),
lenis 1.3.32, @types/three 0.188.0 + @material-symbols/svg-400 0.51.0 (dev).
R3F/drei/postprocessing/GSAP/Motion/Spline/template-copy rejected with reasons
(React 18, taste gate, licence, bundle). Material Symbols inline SVG everywhere
(lucide removed, 502 files repointed, NOTICE.md). 500 transparent procedural SVG
game icons (815 kB total) + docs/FLOW-ICON-PROMPTS.md (500 Flow prompts; Flow-made
count honestly 0). Hero: one calm glossy WebGL scene, pause/degrade/reduced-motion
fallback. Tilt cards, Lenis (fine-pointer only), incremental 60-card grid, SW v2.
Discovery tags + buymeacoffee.com/mika_ai unchanged. 500 games, sitemap 511.
Awaiting boss screenshot approval before any publish/push.
