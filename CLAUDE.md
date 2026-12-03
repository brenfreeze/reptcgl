# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

reptcgl (the app's official name, written lowercase): paste a Pokémon TCG Live battle log (plain text) and replay the match as a seekable board. The full spec is `docs/PRD.md`, the source of truth for scope, the parser pattern table (§6.3), UI behavior (§7) and milestones (§12). Read the relevant PRD section before working on a feature.

`reference/prototype.html` is a working single-file prototype. Its `parseLog` (patterns in `const R = { … }`) is the **behavioral reference** for the parser: port its logic and line patterns, but follow the PRD's module structure. Its `:root` block is the source of the design tokens. Don't copy its DOM-string rendering; build React components instead.

**Workflow:** build milestone by milestone (M1→M6, PRD §12). Run the tests at the end of each milestone, then stop for review.

## Commands

```bash
pnpm dev                 # Next.js dev server
pnpm build               # production build
pnpm typecheck           # next typegen && tsc --noEmit (typegen provides global LayoutProps/PageProps types)
pnpm lint                # ESLint (next + prettier configs)
pnpm format              # Prettier write (format:check to verify)
pnpm test                # Vitest, all unit/golden tests
pnpm test tests/replay/foo.test.ts   # single file
pnpm test -t "pattern name"          # single test by name
pnpm e2e                 # Playwright against a production build on :3100 (safe while `pnpm dev` runs)
pnpm e2e --project=mobile            # 390px viewport only (projects: desktop, mobile)
pnpm db:migrate          # apply db/migrations/*.sql to DATABASE_URL (skips when unset; runs before `next build`)
```

## Architecture

Next.js 16 (with `cacheComponents` on) has breaking changes compared with older versions. Check version-matched docs in `node_modules/next/dist/docs/` before using Next APIs (see `AGENTS.md`, which `next dev` regenerates).

Stack: Next.js 16 App Router, TypeScript (`strict` + `noUncheckedIndexedAccess`), Tailwind v4, Zustand (playback state), Immer (reducer), Zod, idb-keyval, Vitest, Playwright, pnpm.

Planned layout (PRD §5):

- `src/lib/replay/`: **pure, synchronous TS.** No React, DOM or fetch, so it stays unit-testable and Web-Worker-ready. ESLint enforces the no-React/Next rule for this folder. Pipeline: `lex` → `players` → `patterns` → `classify` (line → `Action` discriminated union) → `reduce` (Immer) → `build` → `parseReplay(text)`.
  - Every step stores a full `GameState` snapshot computed at parse time. Seeking is an array lookup, never a replay. Immer's structural sharing keeps this cheap.
  - The pattern table is **ordered, first match wins**. Patterns use an alternation group of escaped player names; never use `\w+` for names (they can contain spaces, underscores and digits).
  - Sub-bullet lines such as damage breakdowns, `N drawn cards.`, shuffles and revealed card lists are folded into the previous step's `details` and don't create a step.
  - The parser must never throw on arbitrary input. Unrecognized lines become `unknown` steps and are listed in `diagnostics.unknownLines`. A missing Pokémon is created in place rather than raising an error.
  - Pokémon `uid`s are stable across steps (React keys, CSS transitions between steps).
- `src/lib/cards/`: card images from TCGdex.
  - `tcgdex.ts` (server): resolves a card name plus the moves the log shows it using (`collectCardHints`). Several cards can share a name: there are four different Thundurus.
    - It identifies the printing whose attacks or Abilities match, then uses that printing's art, or the art of a reprint with identical moves. It never shows a different same-named card: no art beats wrong art.
    - Fallback art for sets TCGdex hasn't imaged yet comes from Limitless TCG, built from the official set code and number: `limitlessUrls`. It's on under `pnpm dev`, off in production unless `CARD_IMAGES_LIMITLESS=1` (see `.env.example`). Limitless publishes no reuse terms, so get their permission before enabling it on a public deployment. The preview credits it via `CardImage.source`.
    - It skips TCG Pocket printings and prefers regular prints from the newest set.
    - Logs exported with IDs on ("(sv9_56) Lillie's Clefairy ex") name the exact printing. `lex` strips the ids (`Line.refs`), `Replay.cardIds` maps each name to its ids, and the lookup maps the first to a TCGdex id with `tcgdexCardId`: `sv9_56` → `sv09-056`, `me2-5_216` → `me02.5-216`, `zsv10-5`/`rsv10-5` → `sv10.5b`/`sv10.5w`. If that 404s (`me5-5_126` is TCGdex `30th-126`), it takes the same-named printing with that number, then falls back to name + moves. Inside `"use cache"` a 404 must be a returned null, not a throw: production redacts thrown messages.
    - It caches with `"use cache"` + `cacheLife` (card details for weeks; searches and results for days, so new-set art shows up). That's how Next 16 caches with `cacheComponents` on; don't use `fetch` revalidate.
  - `POST /api/card-images` returns a `CardImageMap` that includes `category` and, for Pokémon, `attacks` (the identified printing's attacks that have effect text). A name that maps to null has no art. A name **missing** from the response means TCGdex didn't answer (it returns 503 under load). TCGdex requests are retried twice with backoff (`fetchRetry`), and `lookupCardImage` then returns `LOOKUP_FAILED`; the route leaves those names out and emits `card_images.*` metrics.
  - The client asks again for missing names after 2s, 6s and 15s (`RETRY_MS`) before it settles on null, so one busy moment doesn't blank a card for the whole visit.
  - `client.ts` keeps a session cache. Requests made during one React commit are coalesced into a single POST.
  - Images are rendered with `next/image` `unoptimized`, so the browser loads them straight from `assets.tcgdex.net`. They must never be proxied, downloaded, re-hosted or bundled. The one exception is the link-preview image (below), which draws two cards' art into a PNG on the server.
- Face-down cards (deck, Prize cards, the opponent's hand) use the card-back image set at the end of `Board.module.css`. It's a fan-made card back hotlinked from DeviantArt (atomicmonkeytcg) at 240px, with the original `public/card-back.svg` underneath as a fallback. Like the card art, it's never re-hosted.
- Energy icons on Pokémon come from one sprite, `public/energy-sprite.webp` (the owner-supplied 1280×1698 sheet of the 11 type orbs, saved at half size). `EnergyIcon.tsx` keeps each orb's measured centre on the full-size sheet and turns it into a % `background-size`/`background-position`, so any icon size works. If the sheet changes, re-measure the centres. Special Energy keeps a drawn diamond.
- The coin-flip overlay's faces are owner-supplied images too: `public/coin-heads.webp` (Pikachu coin) and `public/coin-tails.webp` (Poké Ball back), cropped to the disc at 256px.
- Retreat doesn't move anything at first. The Pokémon stays in `active` with `PlayerState.retreating` set while its retreat cost is paid. When the log names the new Active, `promote()` swaps it into that Pokémon's Bench slot. The UI shows it beside the Active Spot until then.
- Hands: `PlayerState.hand` is a list of card names, with `UNKNOWN_CARD` where the log doesn't name a card, and `handEstimate === hand.length` always holds.
  - The log owner's hand is mostly named, from their draws and revealed lists.
  - Revealed lists after a step fill or correct the hand through the `Effect`s in `build.ts`.
  - The UI never reveals the opponent's hand.
  - `deckCount` (`derived.ts`) is 60 minus every card accounted for elsewhere.
- Opponent read (`predict.ts`, `readPlayer`): what the log reveals about a player's hidden cards, from steps up to the cursor only (no spoilers).
  - Named cards in hand.
  - `seen`: the most copies visible at once, a lower bound on what they run.
  - `hiddenMin`/`hiddenMax`: hidden copies, from `seen` and the 4-copy rule (Basic Energy is unlimited).
  - Hypergeometric odds that a hidden copy is in the unnamed part of the hand.
  - Pure counting, no AI. An archetype or decklist guess would be a separate, opt-in step that sends card names only.
- `src/lib/storage/saved.ts`: saved replays are **links**. Each entry holds `{ id, players, winner, savedAt }`, where `id` is the stored replay's `/r/<id>`; no log text. They live in localStorage (`reptcgl:saved`, newest first, max 50). Entries saved before links existed carry `text` and open locally. The header's Save toggles an entry, and the home page lists them as links. Wrap all storage access in try/catch.
- Every pasted log is stored (`src/lib/share/`):
  - **Opening a log:** all loads go through `useOpenLog` (`hooks.ts`): the home page, the paste dialog and pasting anywhere. It shows the replay at once on `/replay` and calls `POST /api/share`. When the id comes back, `setShareId` records it on `source`. `useReplayAddress` then switches the address bar to `/r/<id>` with `history.replaceState` (no navigation, so the board doesn't reload). A reload of that address brings the same game back. The sample isn't stored until it's shared or saved.
  - **The API:** `POST /api/share` takes `{ payload }`, checks it parses as a battle log, and stores it in Neon Postgres (`store.ts`, table `shares` in `db/migrations/001_shares.sql`). It returns an 8-character id, and the same log always gets the same id (deduped on a SHA-256 of the text). It emits `share.created` and `share.duration_ms` metrics (`@vercel/functions`).
  - **`/r/[id]`:** reads the row in a `"use cache"` function (cached for good when found, minutes when missing; database errors throw so they're never cached) and renders `ReplayApp` with `shared`. If that log is already on screen it isn't reloaded.
  - **Share and Save:** Share copies `/r/<id>`, and Save keeps that link. For a log with no stored copy yet (the sample, or opened while offline), both create one first.
  - **Long links (fallback):** when the API can't be reached (offline, no database), the replay stays local on `/replay`. Share falls back to `/replay#log=v1.<base64url(deflate-raw(text))>`, with the whole log in the fragment (`link.ts`, about 2.5K characters for a real game). The fragment never reaches the server. `decodeLog` never throws and refuses anything that inflates past 512 KB. Stored rows use the same payload format.
  - **Opening links:** `useShareLink` (`hooks.ts`) opens a short-link log or a `#log=` link.
  - **Database access:** the Neon integration is connected to Development too, with its variables non-sensitive. So `vercel env pull .env.local --yes` gives local dev a working `DATABASE_URL`, and `pnpm db:migrate` applies migrations from it. On Vercel, `pnpm build` runs `db:migrate` first. e2e runs with `DATABASE_URL=""` and `SHARE_STORE=memory` (`playwright.config.ts`): shares live in the server's memory, so the real paste → `/r/<id>` flow is tested without touching Neon. Tests intercept `/api/share` to cover the offline fallback. Never set `SHARE_STORE=memory` in a deployment.
- Feedback (`src/lib/feedback/`, `src/components/feedback/FeedbackButton.tsx`): a `Feedback` button on the home page and in the replay header opens a form (message, optional reply email, a hidden honeypot field). `POST /api/feedback` emails it to `FEEDBACK_TO` through Resend's REST API (`RESEND_API_KEY`; sender `onboarding@resend.dev` until `FEEDBACK_FROM` is set for a verified domain) and stores it in the `feedback` table (`db/migrations/002_feedback.sql`) with an `emailed` flag, so a failed email isn't lost. It succeeds if either works, is 503 with neither configured, and allows 5 messages per IP per 10 minutes per instance (IPs aren't stored). It sends the page path only, never a `#log=` fragment. Metrics: `feedback.received`, `feedback.delivery`. The Neon client is shared in `src/lib/db.ts`.
- Next-turn attack effects (`src/components/replay/effects.ts`, `nextTurnEffects`): the log names an attack but never its effect, so the text comes from `CardImage.attacks`. A sentence with "during your opponent's next turn" lasts until that turn ends; "during your next turn" until the attacker's next turn ends. It's shown on the side it applies to: the opponent's, unless it's about the attacker ("this Pokémon" without "the Defending Pokémon"). One tied to "this Pokémon"/"the Defending Pokémon" ends when that Pokémon leaves the Active Spot, and an "If heads/tails" one needs the flip (a sub-step after the attack) to match.
- Whose turn it is shows on the table (`TurnLight.tsx`): a glow in the on-turn player's colour on their half, and at each turn start a swoosh toward that player.
- Best performing card (`gameStats(...).best`, `stats.ts`): per player, the Pokémon (by name) whose attacks did the most. Each Knock Out, and the Prize cards it gives, goes to the last attack that turn by the other side. Ranked by Prize cards, then Knock Outs, then damage, then attacks. A player who never attacked gets the Pokémon that used Abilities most, else their last Active. It's shown at the top of the stats sheet (`bestCardLine` in `view.ts` words it).
- Link previews:
  - The root layout sets `metadataBase` (`VERCEL_PROJECT_PRODUCTION_URL`, else localhost) and site Open Graph/Twitter tags with `/og.jpg`.
  - `/r/[id]` has `generateMetadata` ("A vs B", the result, both best cards) pointing at `/r/<id>/og.jpg` (`app/r/[id]/og.jpg/route.ts`). That image shows both best cards on a slanted blue/red split with "VS" (`src/lib/share/og-image.tsx`, drawn with next/og).
  - The images are JPEG route handlers, not `opengraph-image` files. Messenger (and WhatsApp) drop previews whose image is large or slow; Facebook posts don't. next/og's PNG (~750 KB) is re-encoded to JPEG (~170 KB) with `pngjs` + `jpeg-js` (pure JS).
  - Caching:
    - The bytes are cached with `"use cache"` in `preview.ts`: weeks, or hours while a card's art is missing or failed to load. Functions run only in fra1, so one cache serves every request.
    - Responses carry CDN `s-maxage`.
    - `POST /api/share` fetches the new replay's `og.jpg` in `waitUntil`, so the first share is already cached.
  - `htmlLimitedBots: /.*/` (`next.config.ts`) keeps metadata in `<head>` for every user agent. Fetchers Next doesn't know as bots (Messenger, opengraph.xyz) would otherwise get it streamed into `<body>` and miss it.
  - `shareSummary` (`summary.ts`) feeds both the metadata and the images.
  - The image fetches card art as TCGdex `.jpg` (Satori can't read WebP) and Saira Condensed from Google Fonts. A failed fetch gives a named placeholder card or the default font, never a failed image.
  - TCGdex's regional servers get new-set images at different times; the Asia one (where local dev resolves) can lag the EU one production uses.
- `src/stores/playback.ts`: Zustand for cursor, playing, speed and flipped only. Replay data is immutable and stays out of reactive state.
- Vercel Functions run in Frankfurt (`vercel.json` `regions: ["fra1"]`). This is temporary: on 2026-12-02 TCGdex's US server for `api.tcgdex.net` (142.44.242.175) served an expired certificate, and the default US East region resolves to it. Frankfurt resolves to TCGdex's EU server. The Neon database is in Singapore (`ap-southeast-1`); `sin1` would co-locate with it and also reaches a working TCGdex server. Revisit once TCGdex fixes the US certificate.
- Pasted battle logs are stored on the server (Neon) under a short link, so a replay has an address that can be reloaded and shared. The home page should keep saying so. Card names and deck refs also go to `/api/card-images`.

## Replay UI

- `docs/ui-contract.md` is the contract between the store, the components and the e2e tests. It covers component boundaries and the accessible selectors (`data-testid`, roles, names) that `tests/e2e/replay.spec.ts` relies on. Update it whenever those change.
- `src/stores/playback.ts` (Zustand) holds the cursor, playing, speed, flipped and open sheet. User seeks (`seek`/`stepBy`/`turnBy`) pause playback, while the timer calls `advance`; `advance` into the last step of a finished game opens the stats sheet (`gameStats`, `src/lib/replay/stats.ts`).
- `ReplayApp.tsx` is the page shell. It owns the grid layout and the page-level hooks in `hooks.ts` (keyboard, playback timer, global paste). Components must not add global listeners. Sheets handle their own Esc and focus.
- Pure view logic (colors, captions, timeline segments, pile grouping) lives in `src/components/replay/view.ts` and is unit tested in `tests/components/`.

## Styling

Design tokens live in `src/app/globals.css` as CSS variables, with light/dark handled by `prefers-color-scheme` plus a `[data-theme]` override. They're exposed to Tailwind via `@theme inline`, giving utilities like `bg-mat`, `text-muted`, `border-line`, `text-p1`, `bg-e-fire`, `font-display` and `font-mono`. Player colors: set `data-c="p1"` (goes first, blue) or `data-c="p2"` (goes second, red) on a container and use `var(--pc)` / `var(--pc-soft)` (`text-(--pc)` in Tailwind). Component styles are CSS Modules (`*.module.css`, ported from the prototype CSS). `next.config.ts` restricts the Tailwind Turbopack loader to non-module CSS. Running it on modules with `as: "*.css"` silently turns them into global CSS, and every `styles.x` comes out undefined. Fonts come from `next/font`: Saira Condensed (display), Instrument Sans (body), JetBrains Mono (data).

## Testing

- Golden fixture: `tests/fixtures/sample-battle.txt` (synthetic). Its expected final state is in PRD §11.2: prizes, damage dealt, board, discard counts, winner, Stadium, logOwner, empty `unknownLines`, 9 turn starts.
- **Real exports differ from the PRD's examples.** The PRD's pattern table was written against the synthetic sample, so check `tests/fixtures/real-*.txt` to see what actual exports look like. Known differences, covered in `tests/replay/real-format.test.ts`:
  - turn headers are bare `X's Turn` with no `Turn # N`
  - apostrophes mix curly `’` and straight (`lex` normalizes them)
  - the owner named in damage-counter lines is unreliable (`board.ts` `resolveLoose`)
  - KO discards and replaced Stadiums are restated on extra lines, which get folded
  - "X is now in the Active Spot" always means a Pokémon moved there. If the Active is already named X and there's another X on the Bench, they swap (two Mega Rayquaza ex). The same line right after "was switched with" is a restatement and gets folded
  - With IDs on, every card name has a `(set_number) ` prefix. Parsing must be identical with and without them (`tests/replay/card-ids.test.ts`)
  - Foil printings add a suffix to the id ("(me2-5_203_ph)", "(zsv10-5_84_sph)"). It's the same card number, so it gets the same art
  - "P's X took N damage." with no attacker is recoil (Zapdos's Thundering Lightning) and adds damage to X
  - "P played <the Stadium in play>." uses the Stadium's effect (`useStadium`), so no card leaves the hand. "- P discarded <the Stadium in play>." under an attack removes the Stadium (Gaia Crush)
  - "N cards were discarded from P's X." (retreat cost, some attacks) names nothing. The list on the next line names the cards, and the step is redone from the state before it with those names. After a KO, the same line is a restatement and gets folded
  - "P moved P's X to their hand." (or "P's N cards" plus a list) takes cards from the discard pile (Night Stretcher, Tarragon)
  - Two Pokémon with the same name (real-004: two Mega Rayquaza ex) are told apart by evidence, not just "first by name". A listed discard ("2 cards were discarded from X" + names) comes off the copy holding those cards (`holderOf`). A switch to a shared name that is Knocked Out before the turn ends brings up the more damaged copy (`switchTarget`: same card, same HP). Both pin a `uid` on the action. Otherwise the reducer still takes the first copy by name
  - "P played <Pokémon in play>." is that Pokémon's Ability. If its effect lines shuffle a list into the deck that is exactly its stack (Dudunsparce's Run Away Draw: "Dudunsparce, Dunsparce"), the Pokémon leaves play into the deck and the hand is untouched. This only happens inside an Ability, because Super Rod-style shuffles come from the discard pile
- Real exported logs go in `tests/fixtures/real-*.txt`. They get invariant checks plus snapshots of `diagnostics.unknownLines`.
