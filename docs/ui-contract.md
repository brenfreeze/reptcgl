# Replay UI contract (M3)

Shared agreement between the replay components, the page shell, and the e2e tests. Spec: `docs/PRD.md` §7. Visual reference: `reference/prototype.html` (CSS lines 37–191, UI JS lines 709–988).

## Data and state

- `usePlayback` (`src/stores/playback.ts`): Zustand store. Select narrowly, e.g. `usePlayback((s) => s.cursor)`.
  - `replay: Replay | null`, `cursor`, `playing`, `speed`, `flipped`, `sheet`, `source`.
  - User actions: `seek(i)`, `stepBy(±1)`, `turnBy(±1)`, `togglePlay()`, `setSpeed()`, `toggleFlip()`, `openSheet()`, `closeSheet()`, `load(text, {isSample})` (returns an error string or null).
  - `seek`/`stepBy`/`turnBy` pause playback. The timer uses `advance()`.
- The current step is `replay.steps[cursor]`, and its board is `step.state` (a full snapshot, so never recompute it).
- View helpers live in `src/components/replay/view.ts`: `colorOf`, `sides`, `splitName`, `energyPip`, `pokemonTooltip`, `stepTag`, `stepDelayMs`, `turnLabel`, `captionFor`, `turnSegments`, `koSteps`, `groupPile`, `cardCategory`, `splitPlayerNames`.
- `<PlayerName replay player/>` and `<PlayerText replay text/>` (`src/components/replay/PlayerText.tsx`) color player names.

## Styling

- Design tokens are CSS variables in `src/app/globals.css`, exposed as Tailwind utilities (`bg-mat`, `text-muted`, `border-line`, `font-display`, `font-mono`…).
- Player color: put `data-c={colorOf(replay, player)}` on an element, then use `var(--pc)` / `var(--pc-soft)`.
- Shared classes: `btn`, `btn btn-primary`, `ibtn`, `ibtn ibtn-play`, `pn`, `kbd`.
- Port the prototype's component CSS into a CSS Module per component group (e.g. `Board.module.css`), and keep values token-based. Respect `prefers-reduced-motion` (globals already disable animations under it).
- Breakpoint: mobile is `max-width: 860px`. Target width is 360px and up, with no horizontal page scroll. The bench scrolls inside its own row.

## Components (all client components, no props unless noted, reading `usePlayback`)

| Component | File(s) | Renders |
|---|---|---|
| `Board` | `Board.tsx`, `PlayerSide.tsx`, `PokemonCard.tsx`, `KoGhost.tsx`, `EmptySlot.tsx`, `PrizeCards.tsx`, `CenterRail.tsx` | the playmat: top side, centre line (Poké Ball, Stadium, winner banner), bottom side, caption bar |
| Card art (shared) | `CardArt.tsx`, `CardPreview.tsx` | `<CardArt name size="tile\|thumb\|preview" fallback fill onReady/>` (next/image `unoptimized`, TCGdex direct, text fallback, no broken icons); `CardPreviewProvider` (mounted in `ReplayApp`) + `usePreviewTrigger(name, detail)` give hover (250ms) / long-press (450ms) / keyboard-focus previews (named cards are tab stops with `data-preview`; Enter or Space re-opens), Esc / leave / blur / tap-elsewhere hides. Sheets don't give a card the initial focus |
| Hands, piles | `Hand.tsx`, `Piles.tsx` (inside `PlayerSide`) | hand row on the outer edge of each side (log owner face-up, opponent card backs only); deck / discard / Lost Zone pile column on the mat (hidden at ≤860px, where a `Deck ≈ n` stat appears in the header) |
| `BattleLog` | `BattleLog.tsx` | log column on the left (header + rows); collapsible to a thin strip (`MiniLog`) |
| `StatsSheet` | `StatsSheet.tsx` | match stats modal, from `gameStats(replay)` (`src/lib/replay/stats.ts`) |
| `Transport` | `Transport.tsx`, `Timeline.tsx` | timeline strip + controls |
| `PasteDialog`, `PileSheet`, `ParserReport` | `PasteDialog.tsx`, `PileSheet.tsx`, `ParserReport.tsx`, `Sheet.tsx` | modal sheets, each rendered only when `sheet.kind` matches |

In source order the transport comes before the battle log, so Tab reaches the controls without passing every log row; grid areas keep the visual layout (log on the left, board and transport on the right; stacked board → transport → log at ≤860px). The log's collapsed state is a per-browser preference (`localStorage` key `replay:log-collapsed`, read through `useSyncExternalStore` so hydration renders it expanded); `--log-w` on the app feeds the board's tile-size budget.

The shell (`ReplayApp.tsx`) owns the page grid, the header, and the keyboard, playback timer and global paste hooks. Components must not register their own global key or paste listeners. Each sheet handles Esc and backdrop click to close, and moves focus into itself on open.

## Accessible selectors (used by e2e, so keep them stable)

| Element | Selector |
|---|---|
| Header buttons | buttons named `Paste a log`, `Flip board`; `Parser report` (only when unknown lines > 0, name includes the count); with a replay loaded, `Save` (toggle, `aria-pressed`, reads `Saved` once saved; it saves the `/r/{id}` link, creating the stored copy first if needed; an `alert` if the server or the browser refuses) and `Share link` (copies the `/r/{id}` address, or the long `/replay#log=` link when the server can't store it; result in a `role="status"` note, or an input `data-testid="share-url"` named `Share link` when the clipboard is blocked) |
| Addresses | a pasted log shows at once on `/replay`, then the address becomes `/r/{id}` once it's stored (the sample stays on `/replay` until shared); `/r/{id}` and `/replay#log=v1.…` open that log with no paste dialog; an unknown `/r/{id}` opens the paste dialog with an alert containing `doesn't exist`, a damaged `#log=` link one containing `share link is damaged`; loading another log moves the address to that game |
| Feedback | a button named `Feedback` on the home page and in the replay header; opens `role="dialog"` named `Feedback` with textboxes `Message` and `Your email (optional…)` and a `Send` button (disabled while the message is empty). Sent: a `role="status"` `Thanks! Your feedback was sent.` and `Close`; failed: a `role="alert"`, the message kept. Replay shortcuts don't fire while it's open |
| Home page | `role="list"` named `How to get a battle log` with 3 steps (Hide IDs off, Export, paste); `data-testid="saved-list"` (only when something is saved) with one `<li>` per saved replay: a link named `{p1} vs {p2}…` to its `/r/{id}` (older entries: a button that opens the stored text) and a `Delete {p1} vs {p2}` button |
| Each player side | `<section aria-label="{player}">` |
| Side discard button | button named `Discard {n}` inside the side; `Lost Zone {n}` only when n > 0 |
| Hand row | `role="group"` named `{player}'s hand, {n} cards`; face-up cards have `title` = card name |
| Mat piles | text `Deck ≈ {n}`; buttons named `Open {player}'s discard pile, {n} cards` / `Open {player}'s Lost Zone pile, {n} cards` (distinct from the header `Discard {n}` button) |
| Side stats | prizes text `{n} prizes left` / `1 prize left`, `Hand ≈ {n}` |
| Pokémon tile | `data-testid="pokemon"`, `data-zone="active|bench"`, title = `pokemonTooltip` |
| Pokémon Tool (`ToolArt`: a crop of the Tool's illustration pinned to the tile's left edge; the small marker until the art loads) | `role="img"`, name = `Tool: {card}` |
| KO ghost | `data-testid="ko-ghost"`, contains text `Knocked out` |
| Turn counter (each side's header) | `data-testid="turn-count"`, `data-player`, text `Turn {n}` (`Turn —` before their first turn), from `turnCount` |
| Once-per-turn status (each side's header) | `data-testid="turn-status"` list; items `[data-status="supporter|energy|retreat|stadium"]`, `data-done` once used this turn (`turnStatus`; Supporter via `CardImage.trainerType`). Always rendered, dimmed off-turn |
| Caption bar (under the bottom side, fixed height: one line, two at ≤860px, cut with an ellipsis) | `data-testid="turn-label"` (`Turn N · player` or `Setup`) and `data-testid="caption"`, text from `captionFor(step)`, `aria-live="polite"` while not playing, `"off"` while playing |
| Winner banner | centred over the middle of the table (`role="status"`); `data-testid="winner"`, text `{player} wins`; button `Match stats` opens the stats sheet |
| Stats sheet | `role="dialog"` named `Match stats`; `data-testid="stats-sheet"`; first, two `data-testid="best-card"` (`data-player`): each player's best performing card (art, name, `bestCardLine`, most-used attack); one `data-testid="stats-row"` per stat with `data-stat` (`turns`, `prizesTaken`, `knockOuts`, `damageDealt`, `biggestHit`, `attacks`, `cardsDrawn`, `trainersPlayed`, `energyAttached`, `abilitiesUsed`, `retreats`, `pokemonPlayed`, `evolutions`); the higher value is bold. Opens by itself when playback (the timer, not a seek) reaches the last step of a game with a winner |
| Battle log toggle | button `Hide battle log` in the log header; collapsed, the strip is one button named `Show battle log (line {n} of {total})` (`data-testid="log-mini"`), with a track of the turns (reached turns solid) and a marker at the cursor |
| Energy icon | `role="img"` named with the Energy card's name. A Basic Energy (all 11 types) is its orb from `public/energy-sprite.webp` (`data-type` = the type; `orbStyle` in `EnergyIcon.tsx` holds each orb's measured centre on the 1280×1698 sheet). Special Energy: an outlined diamond |
| Stadium mat | while a Stadium is in play, `data-testid="stadium-mat"` (`data-stadium` = its name, `aria-hidden`) lies under the whole board: the card cropped to its illustration, shown whole (as large as fits) and faint with soft edges, and a neutral gold edge, not a player's colour, which is the turn glow's (`StadiumMat.tsx`) |
| Next-turn effects | in each side's turn row, after the once-per-turn chips: a list named `Effects from attacks` with one `data-testid="next-turn-effect"` (`data-player` = the affected player) per running effect: the attack name and the reworded sentence; full printed text in `title`. From `nextTurnEffects` (`effects.ts`), using `CardImage.attacks` |
| Pokémon preview | hovering (or long-pressing) a Pokémon with cards under or on it adds `data-testid="preview-attached"` under the art: groups `[data-group="Evolved from"|"Tool"|"Energy"]`, one thumb per distinct card (`title` = its name, `×N` for copies). The preview can then be hovered: an attached card shows in the big slot (`data-showing` on the preview = the card shown); touch: tap a thumb, tap again to go back |
| Stadium card | `data-testid="stadium"`, `role="group"` named `Stadium: {name}`; `CardArt` thumb in an owner-color frame, just left of the Active column, hover/long-press preview. `data-from="top|bottom"`: its player's side, where it slides in from. A replaced or removed Stadium fades out toward its side as `data-testid="stadium-leaving"` (`aria-hidden`, removed when its animation ends; not rendered with reduced motion) |
| Centre line | `data-testid="rail"`; constant height (see below) |
| Coin flip | `role="img"` named `Coin flip: heads` / `tails` / `Coin flip` (result unknown); overlay, `pointer-events: none` |
| Battle log | `role="region"` named `Battle log`; one `<button data-step={i}>` per step; the current one has `aria-current="step"` |
| Timeline | `role="slider"` named `Replay position`, with `aria-valuemin=0`, `aria-valuemax=N-1`, `aria-valuenow`, `aria-valuetext`; `user-select: none`, so dragging never selects its turn labels |
| Transport | buttons `Previous turn`, `Previous step`, `Play`/`Pause`, `Next step`, `Next turn`; select named `Playback speed`; `data-testid="position"` with text `Step {i} / {N-1}` |
| Paste dialog | `role="dialog"` named `Paste a battle log`; textarea named `Battle log text`; buttons `Load sample`, `Cancel`, `Replay log`; error in `role="alert"` |
| Pile sheet | `role="dialog"` named `{owner} · Discard pile` or `{owner} · Lost Zone`; ARIA tabs `Pokémon n` / `Trainer n` / `Energy n` (`role=tab`, `role=tabpanel`); only the selected panel's `<li>` are visible, one per group, count as `×{n}`; unnamed cards are a `{n} card(s) not named in log` note (not an `<li>`); sum of `×n` over all tabs + the note = pile size; button `Close` |
| Opponent read sheet | opened by the button `Hand ≈ N` on the player who is not `replay.logOwner` (the log owner's is a plain span); `role="dialog"` named `{player} — what we know`; `data-testid="read-hand"` lists the named hand cards (one `<li data-card="{name}">` per group, `×{n}`); `data-testid="read-hidden"` has one `[data-card="{name}"]` row per card that may still be hidden; button `Close`. Recomputed from `readPlayer(replay, cursor, player)` |
| Parser report | `role="dialog"` named `Parser report`; `<li>` per unknown line; button `Copy report` |


## Tiles and sizing

Pokémon tiles, empty slots and KO ghosts are always 63:88 (card ratio), with or without art, so image loading never shifts layout. `--A`/`--B` in `Board.module.css` budget for tile heights plus two hand rows.

## Centre line: constant height

The centre line (`data-testid="rail"`) is a fixed 24px at every breakpoint, printed like a playmat: a line across the mat with a Poké Ball in the middle. The Stadium (`data-testid="stadium"`) and the winner banner are larger than it and overhang both sides out of flow (absolutely positioned: the Stadium left of centre, clear of the played-Trainer spot and the Prize cards; the banner centred over both Actives), so neither changes its height. `tests/e2e/layout.spec.ts` steps through the sample and `real-001` and asserts the line's height and the bottom side's y never change. The `--A` budget in `Board.module.css` assumes about 550px of non-tile chrome, including each side's fixed 20px turn row (turn counter + once-per-turn status) and the caption bar. At ≤400px the turn row is a fixed 44px with the status chips on a second line, since one line clipped at 320–375px. Picked cards that were drawn (`data-kind="drew"`) fade in sliding right to left from the deck side, staggered by position in the fan; discarded and attached picks keep the drop-in.

## Coin flip overlay

`CoinFlip.tsx` (`Coin.module.css`) renders when `coinFlip(replay, cursor)` is non-null, absolutely placed at the board's vertical center, 84% across (the board is `position: relative`), never affecting layout. It is mounted with `key={cursor}`, so stepping onto a flip replays the animation.

- **The coin:** a 3D CSS coin with a smooth silver rim (32 flat slices, shaded by angle, no reeding). Its faces are owner-supplied images in `public/` (cropped to the disc, 256px WebP), set as CSS backgrounds:
  - heads is `coin-heads.webp` (the silver Pikachu coin)
  - tails is `coin-tails.webp` (the black Poké Ball back)
  - when the log doesn't give the result, both faces are greyed with a "?"
- **The toss (~1.1s):** an upward arc and several end-over-end flips, then it lands on the result with a bounce and a growing shadow.
- **Reduced motion:** no toss, the landed face is shown.

## Table effects

- Whose turn: `TurnLight.tsx`. Two `data-testid="turn-glow"` layers (`data-side="top|bottom"`, `data-c` = that player's colour) under the cards and over the Stadium mat. The on-turn player's has `data-on="true"`: a soft glow in their colour rising from their edge of the table, crossfading (0.5s) when the turn passes. Off during Setup and once there's a winner.
- Turn start: on a `turnStart` step, `data-testid="turn-swoosh"` (`data-to="top|bottom"`, mounted with `key={cursor}`) sweeps a soft band in the new player's colour across the table toward their side (650ms, keyframes `swooshDown`/`swooshUp`), over the cards but under the coin. Not rendered under reduced motion.
- Played Trainer: `PlayedCard.tsx` (inside the `PlayerSide` Active anchor), `data-testid="played-trainer"`, `aria-label="{player} played {card}"`. Absolutely positioned beside the Active (right on the bottom side, left on the top side), so it never shifts layout; shown while `playedTrainer(replay, cursor)` belongs to that side.
- Ability: every Pokémon in `abilitiesThisTurn(...)` stays tilted (transform only) with `data-testid="ability-badge"` (the ability name, or "Ability" when empty) until the turn ends. `current` (used on this step) adds the focus outline and the tilt animation; earlier uses are static and calmer (muted badge, no outline). Reduced motion: no animation. Pokémon tiles carry `data-uid`.
- Picked cards: `SelectedCards.tsx` (one per side, inside the `<section>`), from `selectedCards(...)`. `data-testid="selected-cards"`, `role="group"`, `aria-label="{n} cards picked"`; absent when there are none. Cards are absolutely positioned (never shift layout) in a section-level overlay (z-index above the anchor, so the cards sit over its lower half and the bench scroller can't clip them), smaller than the anchor (50% of the played Trainer's width, 70% of a Pokémon tile's) and hanging a third of their height below its bottom edge, fanned 30% sideways (newest in front), centred under the anchor (the played-Trainer card, or the Pokémon tile with the matching `data-uid`). Each card has `title` = name or `Face-down card` (+ ` (discarded)` or ` (attached to {Pokémon})`) and `data-kind="drew|discarded|attached"`. `attached` = searched straight onto a Pokémon (Crispin, X-Boot), with a `+` chip where discards have the trash chip; hover preview works. Entrance: slides down from the anchor's position with a slight scale (250ms), none under reduced motion.
