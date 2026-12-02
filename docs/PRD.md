# reptcgl (TCG Live Replay) — Product Requirements Document

**Status:** Ready to build · **Owner:** Bren · **Last updated:** 2026-12-01

> **For Claude Code:** Read this whole document before writing code. A working single-file prototype is in `reference/prototype.html`. Its parser (`parseLog`, lines ~424–707) is tested against real TCG Live exports and is the behavioral reference: port its logic and keep its line patterns, but restructure it as described in §6. Build milestone by milestone (§12), run the tests after each one, and stop at the end of each milestone for review.

---

## 1. Summary

Pokémon TCG Live lets players copy a finished match's **Battle Log** to the clipboard as plain text. TCG Live Replay is a web app that takes that text and rebuilds the match as a visual board you can seek through. Users paste a log and then step, scrub or jump to any point to see the board as it was: Active and Bench Pokémon, damage, Energy, Tools, Special Conditions, Prize cards, Stadium, discard pile and Lost Zone.

## 2. Goals and non-goals

### Goals
- Paste a raw TCG Live battle log and get a replay in under one second.
- Seek to **any step**, randomly accessed, in under one frame (16 ms).
- Board state is correct for everything the log states explicitly.
- Show real card images when they can be resolved, with a clean text fallback.
- Logs stay in the user's browser. The server only sees card names, for image lookup.
- Surface lines the parser didn't understand so the parser can be improved quickly.

### Non-goals (v1)
- Accounts, a backend database or public replay hosting.
- Reconstructing hidden information the log doesn't reveal (exact hand contents, deck order).
- Validating game rules or detecting cheating.
- Non-English logs (keep the parser structured so locales can be added later).
- Mobile apps. The web app must be responsive, though.

## 3. Users and core flows

**Primary user:** a competitive or improving TCG Live player reviewing their own matches, or a coach or content creator walking through a game.

| # | Flow | Steps |
|---|------|-------|
| F1 | First replay | Open the app → paste a log (button or Ctrl/⌘+V anywhere) → board loads at the start of Turn 1 |
| F2 | Review a moment | Drag the timeline / click a log line / use the keyboard → board updates instantly |
| F3 | Watch | Press Play → steps advance automatically at 0.5×–4× speed, with longer pauses on turns, attacks and KOs |
| F4 | Inspect | Click Discard / Lost Zone → sheet lists the cards in that pile at the current step |
| F5 | Better images | Optionally paste each player's deck list → images resolve to the exact printings |
| F6 | Come back later | Recent replays (last 10) are listed on the home screen from local storage |
| F7 | Debug | "Parser report" panel lists unrecognized lines with line numbers, plus a copy button |

## 4. Tech stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | Latest stable **Next.js, App Router**, React Server Components | Replay page is a client component; image resolution is server-side |
| Language | **TypeScript**, `strict: true`, `noUncheckedIndexedAccess: true` | |
| Styling | **Tailwind CSS v4** with CSS variable design tokens | Port tokens from the prototype `:root` block |
| State | **Zustand** store for playback (cursor, playing, speed, flipped) | Replay data itself is immutable, so it doesn't live in reactive state |
| Immutability | **Immer** (`produce`) in the reducer | Structural sharing keeps per-step snapshots cheap |
| Validation | **Zod** for API inputs and persisted data | |
| Storage | **idb-keyval** (IndexedDB) for recent replays | localStorage as fallback; wrap everything in try/catch |
| Tests | **Vitest** (unit/golden), **Playwright** (e2e) | |
| Lint/format | ESLint (next config) + Prettier | |
| Package manager | **pnpm** | |

## 5. Architecture

```
src/
  app/
    page.tsx                      # Home: paste area + recent replays
    replay/page.tsx               # Replay view (client); reads from store / IndexedDB by id
    api/card-images/route.ts      # POST names (+ optional deck refs) → image URL map
  lib/
    replay/                       # PURE TS: no React, no DOM, no fetch
      lex.ts                      # text → Line[] (text, depth, lineNo)
      players.ts                  # detect players + turn order
      patterns.ts                 # regex builders, ordered pattern table
      classify.ts                 # Line → Action (discriminated union)
      reduce.ts                   # (GameState, Action) → GameState  (Immer)
      build.ts                    # orchestrates → Replay { players, steps, turns, diagnostics }
      types.ts
      index.ts                    # export parseReplay(text): Replay | ParseError
    deck/
      parse-decklist.ts           # TCG Live deck export → DeckCard[]
    cards/
      resolve.ts                  # server-only: names/deck refs → image URLs (cached)
    storage/
      recent.ts                   # IndexedDB recent replays
  components/replay/
    Board.tsx  PlayerSide.tsx  PokemonCard.tsx  KoGhost.tsx  EmptySlot.tsx
    PrizeCards.tsx  CenterRail.tsx  BattleLog.tsx  Timeline.tsx  Transport.tsx
    PileSheet.tsx  PasteDialog.tsx  ParserReport.tsx
  stores/playback.ts              # Zustand
tests/
  fixtures/*.txt                  # battle logs
  replay/*.test.ts
  e2e/*.spec.ts
```

**Core rule:** everything under `lib/replay` is pure and synchronous, so it can be unit tested and moved into a Web Worker later without changes.

## 6. Domain model and parser

### 6.1 Types (starting point)

```ts
export type PlayerId = string; // in-game username

export interface Pokemon {
  uid: number;             // stable across steps, used as the React key
  name: string;            // current (top) card name, e.g. "Charizard ex"
  evolvedFrom: string[];   // bottom → top, e.g. ["Charmander"]
  energy: string[];        // attached Energy card names
  tools: string[];
  damage: number;          // in HP (counters × 10)
  conditions: SpecialCondition[];
}
export type SpecialCondition = "Poisoned" | "Burned" | "Asleep" | "Paralyzed" | "Confused";

export interface PlayerState {
  active: Pokemon | null;
  bench: Pokemon[];
  prizesLeft: number;      // starts at 6
  handEstimate: number;    // approximate, see §6.6
  discard: string[];       // card names; UNKNOWN_CARD when the log doesn't name it
  lostZone: string[];
  damageDealt: number;
}

export interface GameState {
  players: Record<PlayerId, PlayerState>;
  stadium: { name: string; owner: PlayerId } | null;
  turn: { number: number; player: PlayerId | null }; // number 0 / null = Setup
  winner: PlayerId | null;
}

export type FocusTone = "actor" | "hit" | "ko";
export interface Focus { owner: PlayerId; zone: "active" | "bench"; index: number; tone: FocusTone; amount?: number; name?: string }

export interface Step {
  index: number;
  lineNo: number;          // 1-based line in the source text
  text: string;            // the log line
  depth: number;           // 0 = top-level, 1+ = sub-bullet
  details: string[];       // folded child lines (damage breakdown, revealed card lists…)
  action: Action;
  focus: Focus[];
  state: GameState;        // full snapshot AFTER this step
}

export interface Replay {
  players: [PlayerId, PlayerId];   // [goesFirst, goesSecond]
  logOwner: PlayerId;              // the exporter (see §6.5)
  steps: Step[];
  turnStarts: number[];            // step indexes
  diagnostics: { unknownLines: { lineNo: number; text: string }[] };
}
```

`Action` is a discriminated union, one variant per row in §6.3 (`{ type: "attach"; player; card; target; zone }`, and so on), plus `{ type: "unknown" }` and `{ type: "info" }`.

### 6.2 Pipeline

1. **Lex.** Normalize line endings, drop blank lines, strip bullet glyphs (`• - * ◦ · – ▪`), and compute `depth` from leading whitespace (≈3 spaces per level) plus 1 if the line had a bullet. Cap depth at 3.
2. **Detect players.** Collect names from `X drew N cards for the opening hand`, `X won the coin toss`, `X decided to go first|second`, `X chose heads|tails`, and `Turn # N - X's Turn`. Turn order comes from "decided to go…", falling back to the first `Turn #` header. Error out if fewer than two players are found.
3. **Build patterns** with the escaped player names joined as an alternation group (`(Alice|Bob)`). Names can contain spaces, underscores or digits, so never use `\w+`.
4. **Fold detail lines.** A line is folded into the previous step's `details`, and does **not** create a step, when it is:
   - a damage breakdown (`Damage breakdown:`, `Base damage: …`, `Something: +30 damage`)
   - `N drawn cards.`
   - `X shuffled their deck|hand|cards.`
   - a **revealed card list**: no player prefix, no verb (`was/were/is/are/wins/took`), and either the previous step expects one or depth ≥ 2.
   When the previous step expects a list that fills unknown pile entries (e.g. `discarded 2 cards` followed by `• Counter Catcher, Eri`), replace the `UNKNOWN_CARD` placeholders with the named cards and recompute that step's snapshot.
5. **Classify** each remaining line into an `Action` using the ordered table in §6.3. **First match wins, and order matters** (for example, `drew X and played it to the Bench` must come before `drew X`).
6. **Reduce** with Immer, store the snapshot and record focus.

### 6.3 Line patterns (ordered)

`P` = player alternation group. `Zone` = `in the Active Spot` | `on the Bench`.

| # | Pattern (summary) | Action | Effect |
|---|---|---|---|
| 1 | `^Turn # (\d+) - (.+)'s Turn` | `turnStart` | set turn; record in `turnStarts` |
| 2 | `^Setup$` | `turnStart` (setup) | turn 0 |
| 3 | `P drew N cards for the opening hand` | `openingHand` | hand = N; expect a list |
| 4 | `P drew N more card(s) because …mulligan` | `draw` | hand += N |
| 5 | `P drew X and played it to the (Bench\|Active Spot)` | `searchToBoard` | place Pokémon; focus actor |
| 6 | `P drew N cards` | `draw` | hand += N; expect a list |
| 7 | `P drew a card` | `draw` | hand += 1 |
| 8 | `P drew <Card>` | `draw` | hand += 1 (named draw, used for §6.5) |
| 9 | `P played X to the Stadium spot` | `stadium` | old Stadium → its owner's discard |
| 10 | `P played X to the (Bench\|Active Spot)` | `playPokemon` | place; hand −1 if depth 0 |
| 11 | `P played X.` | `playTrainer` | → discard; hand −1 if depth 0 |
| 12 | `P attached X to [P's] Y Zone` | `attach` | Energy if the name contains "Energy", otherwise Tool; focus |
| 13 | `P evolved X to Y Zone` | `evolve` | push X to `evolvedFrom`, rename, clear conditions |
| 14 | `P retreated X to the Bench` | `retreat` | Active → Bench; clear conditions |
| 15 | `P's X used Atk on P's Y for N damage` | `attack` | Y.damage += N; attacker.damageDealt += N; focus actor + hit |
| 16 | `P's X was Knocked Out` | `knockOut` | remove; Pokémon + `evolvedFrom` + attachments → discard; focus ko ghost |
| 17 | `P's X used Y` | `ability` | focus actor |
| 18 | `P took (a\|N) Prize card(s)` | `takePrize` | prizesLeft −= N (min 0) |
| 19 | `(a card\|N cards\|X) was/were added to P's hand` | `addToHand` | hand += N |
| 20 | `P discarded X from P's Y` / `X was discarded from P's Y` | `detach` | remove from Pokémon → discard (`hand`/`deck` as Y means a plain discard) |
| 21 | `… discarded from the Stadium` | `stadiumRemoved` | Stadium → discard |
| 22 | `P discarded N cards` | `discard` | push N `UNKNOWN_CARD`; expect a list to fill them |
| 23 | `P discarded X` | `discard` | push X |
| 24 | `P put N cards on the bottom of their deck` | `handToDeck` | hand −= N (Iono, etc.) |
| 25 | `P shuffled N cards into their deck` | `handToDeck` | hand −= N |
| 26 | `P moved P's N cards to their deck` | `handToDeck` | hand −= N (Judge) |
| 27 | `P's X is now in the Active Spot` | `switch` | promote X; old Active → Bench (or the slot X left) |
| 28 | `P switched/moved X to the Active Spot` | `switch` | same |
| 29 | `N damage counter(s) … placed on <P's X>` | `placeCounters` | damage += N×10; if `Special Condition Y` → add condition |
| 30 | `P's X is now <Condition>` | `condition` | add |
| 31 | `P's X is no longer / recovered from <Condition>` | `conditionRemoved` | remove |
| 32 | `… X … to the Lost Zone` | `lostZone` | push; numeric form expects a list |
| 33 | `P wins` | `win` | winner |
| 34 | `P conceded` | `concede` | winner = the other player |
| 35 | `P ended their turn` | `endTurn` | — |
| 36 | `heal … N damage` + mentions `P's X` | `heal` | damage −= N (min 0) |
| 37 | coin flip / toss / decided to go | `info` | — |
| — | anything else | `unknown` | keep as a step, no board change, add to diagnostics |

**Pokémon lookup** (`find(owner, name, zoneHint)`): case-insensitive exact name match. Prefer the zone hint; otherwise prefer Active, then the first Bench match. If a referenced Pokémon isn't on the board, **create it** in the hinted zone so the board stays consistent; never throw.

**`mention(text)`**: for lines that name a Pokémon somewhere in free text (counters, heals), choose the longest matching `"<player>'s <pokemon name>"` substring.

### 6.4 Snapshots and seeking

- Precompute `steps[i].state` for every step at parse time. Immer's structural sharing keeps this cheap: logs are 100–600 lines.
- Seeking is an array lookup, with no replaying.
- `uid` stays stable across steps, so React reconciles cards and CSS transitions (damage changes, KO) work between adjacent steps.

### 6.5 Log owner (whose perspective)

The exporter sees their own draws by name (`Alice drew Boss's Orders.`), while the opponent's draws appear as `Bob drew a card.` Count **top-level** named draws per player (ignore sub-bullets like `drew Pidgeot ex` from a search). The player with more is `logOwner` and goes on the bottom of the board by default. If there's a tie or no named draws, the second player is the default.

### 6.6 Known limitations (by design; show them in the UI)
- **Hand size is an estimate** ("Hand ≈ 5"). The log doesn't always say whether a card came from the hand or the deck.
- Opponent hand contents are unknown.
- Effects with unusual wording become `unknown` steps until a pattern is added. That's what the Parser report is for.

## 7. Replay UI

Port the prototype's layout and visual language: playmat-green neutrals; blue for the player going first and red for the second; a condensed display face (Saira Condensed) for names and turn labels; Instrument Sans for body text; JetBrains Mono for data. Support light and dark themes through CSS variables.

### 7.1 Layout
- **Desktop (≥ 860px):** header across the top. The board on the left is a playmat with the opponent's side on top, a center rail, and your side on the bottom. A full-height battle log sits on the right (360px). The transport bar docks under the board.
- **Mobile:** stack header → board → sticky transport → log (max 60vh, scrolls on its own). Hide the prize grid; prize count stays in the side header.

### 7.2 Board
- **Side header:** player name (player color), "On turn" / "Winner" flag, prizes left, Hand ≈ N, Discard N (button), Lost Zone N (button, only when > 0), damage dealt.
- **Prize cards:** a 2×3 grid with taken prizes shown as dashed outlines.
- **Active slot:** a larger tile. **Bench:** at least 5 slots, growing if more are present (e.g. Area Zero), with empty slots dashed.
- **Pokémon tile:**
  - name, with the suffix (ex, V, VSTAR, VMAX, GX) styled
  - card image when resolved (§8); otherwise text only
  - red damage badge
  - Special Condition chips
  - Tools listed under a dashed rule
  - Energy pips colored by type, with a letter (G R W L P F D M N Y C; special Energy shows an outlined first letter)
  - stacked-edge effect for evolution depth
  - tooltip with the full detail
- **Focus states for the current step:**
  - `actor`: focus-colored outline
  - `hit`: red outline, a short shake, and a "−N" tag
  - `ko`: a dashed red ghost tile in the slot the Pokémon left ("Knocked out" with its name struck through)
  - Respect `prefers-reduced-motion`.
- **Center rail:** turn label and player; the current step's text as a caption, with player names colored; details underneath (2-line clamp); Stadium chip in the owner's color; winner banner.

### 7.3 Battle log
- One row per step: line number, indented text (by depth), folded details in muted text, and a tag for ATK / KO / PRIZE / EVO / STATUS / WIN.
- Sticky turn headers.
- Future rows dimmed, the current row highlighted, and the current row auto-scrolled into view (only when it's outside the viewport).
- Clicking a row seeks to that step.
- Virtualize the list if the log exceeds ~800 steps (`@tanstack/react-virtual`).

### 7.4 Timeline and transport
- **Timeline strip:** one segment per turn, width proportional to its step count, colored by player, labeled `T3` when wide enough. KO tick marks in red, and a playhead.
- Pointer drag and click seek (use pointer capture). The strip is a focusable `role="slider"` with `aria-valuenow` / `aria-valuetext`.
- **Controls:** previous turn, previous step, play/pause, next step, next turn, speed (0.5/1/2/4×), "Step i / N", flip board.
- **Playback timing at 1×:** 700 ms per step; 1200 ms at turn starts; 1500 ms on attack, KO or win. Divide by the speed.
- **Keyboard:** ←/→ step, Shift+←/→ turn, Home/End, Space play/pause, Esc closes sheets. Ignore keys while focus is in an input.

### 7.5 Sheets and dialogs
- **Paste dialog:** textarea, "Load sample", "Replay log", inline error text (e.g. "Couldn't find two players in that text. Paste the whole log, starting from the Setup section.").
- **Global paste:** pasting anywhere on the replay page with text that matches `Turn # \d+|opening hand` loads it directly.
- **Pile sheet:** cards grouped with ×count, most recent first. Unknown cards are labeled "Card not named in log". Updates live while seeking.
- **Parser report:** count badge in the header when > 0. Lists unknown lines with a "Copy report" button that copies the lines plus app version.

## 8. Card images

### 8.1 Source
Use **TCGdex** (free, open API). Image URLs follow `https://assets.tcgdex.net/{lang}/{serie}/{set}/{localId}/{quality}.{ext}`, where `quality` is `low` (245×337) or `high` (600×825); use `webp`. Load images straight from TCGdex at runtime. **Do not download, re-host or bundle card images.**

### 8.2 Resolution
1. Gather the unique card names from the replay (Pokémon on the board, plus Trainer/Energy names if images are ever shown in sheets).
2. `POST /api/card-images` with `{ names: string[], decks?: DeckCard[] }` returns `Record<name, { low: string; high: string } | null>`.
3. **With a deck list (F5):** TCG Live deck exports have lines like `4 Charmander PAF 7` (count, name, set code, number). Map the set code to a TCGdex set ID and fetch the exact card. *Assumption to verify: TCGdex set objects expose the official set abbreviation. If they don't, maintain a small static `setCode → tcgdexSetId` map in `lib/cards/set-map.ts`.*
4. **Without a deck list:** `GET https://api.tcgdex.net/v2/en/cards?name=eq:<name>` (*verify the exact-match filter syntax in the TCGdex docs*). Prefer the newest printing that has an image.
5. Cache results with `fetch(..., { next: { revalidate: 604800 } })` and memoize per name on the client for the session.
6. The client renders `next/image` with `remotePatterns: [{ protocol: "https", hostname: "assets.tcgdex.net" }]`, `low` in tiles and `high` in a hover/long-press preview.
7. **Fallback:** when there's no image or loading fails, show the text tile, with no broken-image icons.

### 8.3 Legal
- The footer carries a fan-project disclaimer: not affiliated with or endorsed by The Pokémon Company, Nintendo, Creatures or GAME FREAK; card images and names belong to their owners.
- Before shipping publicly, check TCGdex's terms and image licensing (their GitHub/Discord). The assets page doesn't state them.

## 9. Persistence
- On a successful parse, save `{ id, createdAt, players, winner, rawText }` to IndexedDB. Keep the latest 10. Re-parse from `rawText` on open, so parser fixes apply to old replays.
- The home page lists recent replays as "Alice vs Bob · Alice won · 2 Dec", each with a delete button.
- Nothing is sent to the server except card names and deck refs for image lookup.
- **Stretch (M6):** a share link that compresses `rawText` with `lz-string` into the URL `#fragment`, so the server never sees it. Show a warning if the URL is longer than ~8 KB.

## 10. Non-functional requirements
- **Performance:** parse plus snapshots for 600 lines in < 50 ms on a mid-range laptop. Seek render in < 16 ms. No layout shift while seeking (fixed tile aspect ratio 4:5, or the card ratio when images are on).
- **Accessibility:**
  - every control has a label; visible focus rings
  - the slider is keyboard operable
  - the caption region is `aria-live="polite"` while not playing
  - color is never the only signal (KO also has a text label, damage has a number)
- **Robustness:** the parser never throws on arbitrary input. Unknown lines degrade to `unknown` steps. Storage access is always wrapped in try/catch.
- **Responsive:** 360px and up. No horizontal page scroll; the bench scrolls horizontally inside its own row if needed.

## 11. Testing

### 11.1 Unit (Vitest)
- `lex`: bullets, nesting depth, CRLF, tabs, NBSP.
- `players`: go first/second, fallback to the first turn header, names with spaces and underscores, and a name that is a prefix of another (`Ash` vs `Ash_K`).
- One test per pattern row in §6.3: given a minimal state and a line, assert the action and the resulting state.
- Detail folding: a damage breakdown attaches to the attack step; `discarded 2 cards` followed by a list fills the placeholders.

### 11.2 Golden tests (fixtures)
- `tests/fixtures/sample-battle.txt` (provided; synthetic) must produce this **final** state:

  | | TidePool88 | Rowan_K |
  |---|---|---|
  | Turn order | first | second |
  | Prizes left | 4 | 0 |
  | Damage dealt | 300 | 750 |
  | Active | none (Mew ex KO'd) | Charizard ex, 180 damage, 3 × Basic Fire Energy, Defiance Band, evolvedFrom [Charmander] |
  | Bench | Raikou V (3 Energy), Iron Hands ex (0) | Charmander (2 Energy), Pidgeot ex |
  | Discard count | 18 | 9 |

  Also: winner Rowan_K, Stadium Levincia (owner TidePool88), logOwner Rowan_K, `unknownLines` empty, 9 turn starts (Setup + 8 turns).
- **Add your own exported logs** to `tests/fixtures/real-*.txt`. For those, assert that parsing doesn't throw, that prizes are within [0, 6], that no Pokémon has negative damage, and that bench length is ≤ 8. Snapshot `diagnostics.unknownLines` so new gaps show up in diffs.

### 11.3 E2E (Playwright)
Load the sample → board shows Turn 1 → press End → winner banner → Shift+← jumps to the previous turn → click a log row and the caption matches it → open Discard and its count matches the header → global paste of a fixture loads it → reload, and it's in recent replays.

## 12. Milestones

Each milestone ends with tests green and a short summary of what changed.

| M | Scope | Done when |
|---|---|---|
| **M1** | Scaffold: Next.js, TS strict, Tailwind v4 tokens (light/dark), Vitest, Playwright, ESLint/Prettier, `tests/fixtures/sample-battle.txt` | `pnpm dev`, `pnpm test`, `pnpm e2e` all run |
| **M2** | `lib/replay` parser: lex, players, patterns, classify, reduce, build, diagnostics | All unit and golden tests in §11.1–11.2 pass; no React imported in `lib/replay` |
| **M3** | Replay UI: Board, tiles, focus states, rail, log, timeline, transport, keyboard, flip, pile sheet, paste dialog, global paste, parser report | E2E flow in §11.3 passes at desktop and 390px widths |
| **M4** | Persistence: IndexedDB recent replays on the home page | Reload keeps replays; delete works; storage failures don't break the page |
| **M5** | Card images: API route, TCGdex name lookup, `next/image`, fallback, hover preview, deck list input + set mapping | Sample shows images for all resolvable Pokémon; a forced 404 falls back to text |
| **M6** (stretch) | Share link via `lz-string` hash; Web Worker parsing for very large logs; virtualized log | Shared link opens the same replay at the same step (`#step=N` optional) |

## 13. Open questions
1. Does TCGdex expose the official set abbreviation (e.g. `PAF`) on set objects, or do we need a static map?
2. Exact TCG Live deck export format for Energy lines (verify against a real export before writing the deck parser).
3. Should the bottom side always be the log owner, or should users pick a perspective at load? The default is the log owner, with a Flip button.
4. Deploy target (Vercel assumed) and whether `/api/card-images` needs rate limiting.

## 14. Reference files in this bundle
- `reference/prototype.html`: working single-file prototype. The parser is at `parseLog` (patterns in `const R = { … }`); the UI rendering starts at `/* ---------- UI ---------- */`. Use it as the behavioral reference and visual reference (design tokens are in its `:root` block). Don't copy its DOM-string rendering approach; rebuild it as React components.
- `fixtures/sample-battle.txt`: a synthetic sample match used by the golden test.
