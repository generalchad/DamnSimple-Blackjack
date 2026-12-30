# ROADMAP

The next release, `v1.0`, is a small installable casino for desktop browsers and
landscape phones: Blackjack, slots and Baccarat on one walkable floor (`Q104`). Start with [current status](#4-where-we-are)
or the [feature index](#7-feature-index). [TASKS](TASKS.md) breaks the plan
into commits. [CONTEXT](CONTEXT.md) explains the implementation and
[ENGINEERING](ENGINEERING.md) sets the rules for changes.

How to read this file:

- Sections 1-3 are stable: the goal, the decisions already made, and the
  principles.
- Section 4 says where the project is and what comes next.
- Section 5 lists the milestones in dependency order. Each gives its goal,
  what is done, what remains, and how to tell it is finished.
- Section 7 is the single index of features. Feature ids (`F-xx`), milestone
  ids (`Mx`), and decision ids (`Dx`) are stable and are cited from code and
  other docs, so never renumber them.
- See the [progress log](archive/ROADMAP-progress-log.md) for early history.
  Find task IDs in the [open queue](TASKS.md) or the
  [completed task archive](archive/TASKS-done.md).

## 1. Vision

A small, dependable Blackjack game that:

- runs in the browser or as an installable desktop/mobile app with no server,
  account, or network dependency,
- renders a readable 3D table and a responsive 2D interface,
- starts every game with one clear set of standard rules, enforced by the same code
  that is tested, and lets players change them to the version they grew up with
  (`D27`),
- keeps a player's funds and round across a refresh,
- separates general-purpose "Damn Simple" table/card building blocks (cards,
  shoes, bankroll/funds, storage primitives, 3D card visualizer, table
  environment, UI dialogs, animation sink, logger) from Blackjack-specific
  rules and flow so the repository can evolve in-place into **Damn Simple
  Casino**: a walkable 3D Googie casino floor with
  a free-chip Concierge/Cashier Register, real-time shared online floor
  presence, and domestic and international table, cabinet, dice, wheel, and
  poker games, and The Alley for social games (`M13`–`M22`, `D20`–`D29`),
- and stays easy for a contributor or a model to change: pure rules, a small
  model, a thin controller, and a view that only draws.

The documentation exists so a change does not require reverse-engineering a
tangle of callbacks first.

## 2. Decisions locked

- **D1. Pure rules live in `src/game/rules/`.** Rule math (hand value,
  blackjack, bust, split legality, dealer play, payouts) is a set of pure
  functions with no Babylon.js, DOM, storage, or scene imports. `Constants.ts`
  is allowed; it now holds no Babylon import (`LayoutConstants.ts` owns the
  `Vector3`). Decided 2026-08-18 when the Jest harness landed.
- **D2. One implementation per rule.** The tested code must be the code that
  runs. A "reference" copy next to a live copy is not a migration; it is
  duplication that hides bugs. `ScoreCalculator` is retired by M1.
- **D3. House rules are data, not branches.** Toggles such as
  `DEALER_HITS_SOFT_17`, `ALLOW_DOUBLE_AFTER_SPLIT`, and
  `ALLOW_RESPLIT_ACES` are read by the rule modules through an injected
  `RulesConfig` whose default is `Constants`. A toggle that no running path
  reads is a documentation bug, not a feature.
- **D4. Insurance has three independent facts.** An offer is open, the offer
  has been resolved, and a stake was placed. One boolean cannot express those
  three states; the model is `insuranceOfferOpen`, `insuranceOfferResolved`,
  and `insuranceBetAmount`, owned by `GameActions`. Decided 2026-08-18.
- **D5. Await each visual step.** A global callback could advance a split
  after the first card landed. The model now waits for a `Promise<void>`
  from its `AnimationSink`. Decided 2026-08-18.
- **D6. Saved games survive.** localStorage keys and serialized shapes are
  part of the user's state. Add fields with safe defaults, keep reading the
  legacy `damnSimpleBlackjack_playerHand` key, and never clear a valid save
  merely because a new field is missing. The only reset is an explicit user
  action (Leave Table / Reset Funds / debug reset).
- **D7. The view reads; the model decides.** `src/scenes` and `src/ui` may
  call `BlackjackGame` methods and render its state. They do not own rule
  decisions, payout math, or card ordering. `GameActions` owns round flow and
  `GameStorage` owns persistence.
- **D8. The repository has two roots.** The Git root holds `readme.md`,
  `docs/`, and `AGENTS.md`; the npm project is nested in
  `DamnSimple-Blackjack/`. Every npm command runs in the nested folder. Docs
  cite symbols, never line numbers: the original plan's line numbers were
  stale within ten days.
- **D9. Use TypeScript 5, Prettier, Jest coverage and ESLint.** The
  toolchain decision dates to 2026-10-31. The ESLint flat config is
  recorded in section 8, question 6. See the [gates](ENGINEERING.md#1-setup-and-commands).
- **D10. Production output is a deliberate artifact.** Keep inline source
  maps and debug output out of production. Inspect size and console output
  in a [served build](TOOLS.md#5-checking-the-production-bundle). Babylon
  includes its own console calls, so a text search alone cannot verify
  runtime behavior. Decided 2026-10-31.
- **D11. Verification is layered.** Pure logic gets a Jest test. A behavior
  that needs WebGL, timing, or eyes gets a **[needs human]** manual check row
  in `TASKS.md` section V. A check that can be scripted gets a script, not a
  paragraph. Decided 2026-10-31.
- **D12. General-purpose "Damn Simple" modules stay game-agnostic.** Shared
  primitives (`Card`, `Deck`, `HandManager`, `PlayerFunds`, key-value storage,
  `AnimationSink`, `CardVisualizer`, `TableEnvironment`, `BaseUI`,
  `DialogFactory`, `Logger`) must not depend on Blackjack-specific rule math or
  state. Blackjack valuation (such as Aces worth 11 and face cards worth 10)
  lives in `src/game/rules/HandEvaluator.ts`, not on `Card`. Decided
  2026-10-31.
- **D13. Multi-platform delivery starts with PWA, then native wrappers.** The
  game ships first as an offline-capable Progressive Web App (Web App Manifest
  + Service Worker) installable on desktop and mobile browsers, with asset
  paths kept relative and self-contained in `dist/` so Tauri (desktop) and
  Capacitor (mobile) wrappers can package the build without code changes.
  Decided 2026-10-31.
- **D14. Multiplayer is optional and self-hosted per site.** Solo play remains
  static and offline with zero network requests when no service address is
  configured in `index.html` (`<meta name="dsb-multiplayer-url" content="">`).
  The site-operated service lives in a sibling `server/` npm package at the
  Git root using Node 24 (`node:http`, `ws`, `better-sqlite3`), sharing pure
  rules, protocol, and headless table logic from
  `DamnSimple-Blackjack/src/multiplayer/` without leaking server dependencies
  into the browser bundle. Decided 2026-12-18.
- **D15. The server is authoritative; hidden state never leaves it.** Each
  online table has one serialized writer, a private capacity-checked shoe,
  opaque hidden card IDs until reveal, integer-cent balances (`Q58`) with
  whole-chip bets, and atomic save-before-ack SQLite transactions. Decided
  2026-12-18.
- **D16. Online seats have fixed positions and individual cameras.**
  The server assigns each seat. Every browser places its cards at the same
  numbered spot. A raised camera looks in from the viewer's seat. Solo keeps
  its overhead view. This replaces the rotating seat layout from 2026-12-18.
  Decided 2026-12-21. See Q21, Q23 and Q34.
- **D17. Online guests stay anonymous with cookie sessions and hashed recovery codes.**
  Returning guests use host-only `Secure`, `HttpOnly`, `SameSite=Strict`
  cookies and optional one-time high-entropy recovery codes stored only as
  hashes. Broke guests below `MIN_BET` with no live wager can trigger an
  instant server chip reset back to `DEFAULT_FUNDS`, rate-limited to once per
  5 minutes, completely separate from solo saves and solo Reset Funds. Decided
  2026-12-18.
- **D18. Unified workbench shell in dev; lazy-loaded Admin-only UI in production.**
  A shared collapsible Googie workbench shell (`src/ui/workbench/`) hosts the
  tabs in both environments. Client/solo Debug (`src/debug/`) remains dev-only
  (`NODE_ENV !== "production"`, preserving `D10`). Multiplayer Admin
  (`src/admin/`) loads lazily only when triggered (`Ctrl+Shift+A`, `?admin=1`,
  or `#admin`), with zero HUD clutter or network traffic for normal players.
  Decided 2026-12-20.
- **D19. Multiplayer admin is opt-in, token-authenticated, audited, and forgiving.**
  All `/api/admin/*` routes return `404` when `ADMIN_TOKEN` is unset. A
  rate-limited `POST /api/admin/login` validates the token in constant time and
  issues a host-only `HttpOnly; SameSite=Strict; Secure` cookie
  (`dsb_admin_session`). Live state refreshes by short-interval REST polling
  (2–3s) while open. Mutations persist to SQLite `admin_audit_log` (migration
  v4) and `RedactedLogger`. Drain and Kick stay graceful per Directive 3;
  Emergency Force-Close voids the round with atomic ledger stake refunds after
  explicit confirmation. `ALLOW_MP_DEBUG_CHEATS` refuses to boot when
  `NODE_ENV === "production"`. Decided 2026-12-20.
- **D20. Ship Blackjack `v1.0` and `M11` first, then evolve in-place into Damn Simple Casino.**
  Tag a dependable standalone Blackjack `v1.0.0` (`M6`) and stabilize online
  open tables (`M11`) before expanding this repository in-place into *Damn
  Simple Casino* (`M13`–`M16`). Keep existing CI, Docker/hosting workflows, git
  history, and `D6` `localStorage` saves intact (`Q50`). Upgrade shared currency
  math from half-chips to exact integer cents (`100` minor units per chip) so
  3:2 naturals, 5% Baccarat commissions, and odd-chip poker pot splits stay
  exact (`Q58`). Decided 2026-12-21. On 2026-12-22 the maintainer let casino
  work start before the `v1.0.0` tag, hidden from players until it is ready (`Q60`).
  On 2026-12-24 the maintainer moved the casino floor, slots and Baccarat into
  `v1.0` itself (`Q104`), so Blackjack is no longer released alone.
- **D21. Walk-and-dock 3D Googie floor with zero physics engine and one persistent scene.**
  Players spawn at the 3D Casino Entrance facing a central Concierge Rotunda
  flanked by modular procedural Googie wings (`Card Pit`, `Slots Alley`,
  `Dice & Wheel Lounge`, `Poker Room`), paired with a persistent top-bar
  `Floor Map / Quick Play` jump menu and `?game=<id>` deep links (`Q51`–`Q53`).
  Local navigation uses a first-person eye-level `UniversalCamera` (click/tap to
  walk, `WASD`, drag to look, no local body mesh) over pure Node-tested 2D
  analytical collision and trigger zones, with no WASM physics engine. Sitting
  down smoothly docks the camera into the station's local `TransformNode` rig
  and lazy-loads only that game's chunk and active visualizers; Settings runs as
  a non-destructive modal overlay (`X12`). Decided 2026-12-21.
- **D22. Shared online floor lobby uses sharded rooms, procedural Googie avatars, and zero free-text.**
  When multiplayer is configured (`D14`), connected players share sharded floor
  rooms (~24–32 players per instance) using ~4–5 Hz quantized waypoint updates
  and client interpolation (`Q54`, `Q55`). Other players appear as non-blocking
  pass-through procedural Googie pawn/silhouette avatars carrying deterministic
  color and motif emblems plus preset emote bubbles (wave, cheers, lucky star),
  with no player-entered names or chat (preserving `Q23` moderation safety).
  Tables and cabinets on the floor display live seat occupancy and activity
  indicators; sitting down binds the player to that station's authoritative
  `TableActor`. Decided 2026-12-21.
- **D23. Diegetic Concierge / Cashier Register grants free top-ups while protecting online seats.**
  The central 3D Concierge / Cashier Register restores a player's bankroll to
  `DEFAULT_FUNDS` (`1,000` chips) for free whenever total equity (wallet plus
  live table stakes or buy-in stacks) falls below `100` chips, or anytime below
  `1,000` chips in Solo (`Q57`). Solo grants have no cooldown. Online grants
  enforce a 2-minute anti-spam cooldown, record an audited `concierge_grant`
  row in `ledger_entries`, and preserve a seated player's table spot via an
  in-seat Chip Runner action or a 60-second `reserved` Cashier hold per
  Directive 3. Decided 2026-12-21.
- **D24. Multi-game station contract, deterministic 3D outcomes, and asymmetric PvP privacy.**
  Replace Blackjack-only session coupling with a data-driven
  `CasinoStationSession` exposing declarative `BetZoneDescriptor` and
  `StationActionDescriptor` tables over pure rules in `src/games/<id>/rules/`.
  3D dice and wheel games compute outcomes first in pure rules (or on the
  server) and animate pre-solved keyframe trajectories with no physics RNG.
  PvP Texas Hold'em runs 6-Max No-Limit cash tables (`$5`/`$10` blinds, table
  stakes, multi-way side pots, Solo AI bot personas offline, Check-else-Fold
  timeout forgiveness) and delivers hole cards only in the owning seat's
  `PrivatePlayerState`, keeping unrevealed opponent cards opaque in
  `PublicTableSnapshot` (`D15`, `Q56`, `Q58`, `Q59`). Decided 2026-12-21.
- **D25. Balls and discs move in our own flat simulator, not a physics engine.**
  Pool, snooker, carrom, crokinole and pachinko are all round pieces on a flat
  surface, so one small pure module serves them all and `D21` stands. It moves
  in fixed time steps, so the same shot gives the same result every run. Online,
  the server works out each shot and browsers replay it. Spin starts simple
  (`Q73`, `CS43`). Decided 2026-12-22. Since 2026-12-29 a ball can also hop, fly over
  another and leave the table (`Q186`, `CS104`). Everything else still lies flat.
- **D26. The casino is one map file, and we edit it inside the game.**
  Rooms, doorways, stations, looks, props and sounds live in one versioned file
  that the client, the server and the editor all read. The editor runs only on
  the local dev server, shows a plan beside the real 3D casino, and saves that
  file to the project, so a changed map reaches players with a game update.
  Blender makes single models; the editor places them. An installed map program
  was turned down: the casino is drawn from the plan by our own code, so no other
  program can show the result or check that a player can reach a table.
  Everything a map can hold is one entry in a catalogue that names its settings,
  and the editor builds its panels from that. A new kind of thing needs no new
  editor code (`Q80`–`Q88`, `M21`). Decided 2026-12-22.
- **D27. Players can change the rules of every game.** People should be able to play
  the version they know from home. Each game lists the rules that differ between
  places as data: every option with its choices, a standard one, and named versions
  that are sets of choices. One picker, the words on the sign and the felt, the solo
  table, the server and the map editor all read that list, so a new option needs no new
  screen. Only choices that real casinos or players use are listed, so that no table
  can print chips. A round finishes under the rules it started with. Decided 2026-12-27
  (`Q136`–`Q141`). It extends `D3`.
- **D28. Every game can be played with others, and seen by others.** Solo and online are
  one game: one engine, one scene and one set of controls, over a session that is either
  local or on the server. Connecting, reconnecting, repeated requests, saving, seats and
  what passers-by see are shared code that no game writes for itself. A game adds its
  rules, its public view and its table. What everyone may see is one public view, so
  the player beside you and the one walking past see the same. Hidden cards and balances
  are never in it. Decided 2026-12-28 (`Q143`, `Q144`). It extends `D15`, `D22` and `D24`.
- **D29. The building has two floors, and games stand together by type.** The casino floor has
  the games played for chips, and **The Alley** has the free matches and games of skill. Each
  is a few large halls and rooms, one for each type of game. Cultures are not kept apart on
  floors of their own: a hall holds small themed nooks side by side, such as a Macau one beside
  a European one. This replaces the wings named in `D21` and the regional floors of `Q116`
  and `Q118`. Decided 2026-12-29 (`Q166`–`Q175`, `M22`).

## 3. Guiding principles

These follow from `ENGINEERING.md` section 2; read that section before
changing behavior.

1. **Data structures first.** `HandScore` instead of a bare number that
   silently drops softness; `RulesConfig` instead of reading a mutable global;
   three insurance facts instead of one overloaded boolean.
2. **No special cases.** If a branch exists for "the other kind of hand",
   the abstraction is missing. Split-aces behavior, dealer blackjack, and
   payout math each get one home.
3. **Never break players.** A save that loaded yesterday loads today. A
   rule that was documented yesterday is either enforced today or marked
   unenforced in the same commit.
4. **The compiler and tests enforce; docs explain.** If a rule can be a type,
   a private field, an enum, or a test, make it one and delete the prose.
   Docs keep the why, the Windows/browser quirks, the decisions, and the plan.

## 4. Where we are

As of 2026-12-21, on `main`:

- The game supports full rounds including double, split and insurance.
  The M5 tooling is in place. Bundle size and large modules remain open.
- The tests, type-check, lint (no errors), Prettier, coverage, and production
  build pass in CI on every pull request and on `main`, which only takes changes
  through pull requests.
- It is not shippable yet. The remaining launch work is in `TASKS.md` sections
  L and G. Deployed builds can now update themselves (`L12`) and leave out the
  debug tooling (`L11`); both await a browser check in section V.
- On-screen checks ran on headless software GL only. No real GPU or phone pass
  is recorded (`TASKS.md` section V).

**Next:** Optional multiplayer open tables (M11, `TASKS.md` section MP) is
prioritized immediately alongside or ahead of remaining v1.0 polish.
The browser adapters now live outside the shared engine (`MP43`).
Restarts preserve table numbering from saved tables and the ledger (`MP45`),
and CI checks server test types, coverage and the Docker build (`MP44`).
New guest creation is rate-limited (`MP46`), and a load test measures the
service (`MP33`). CI publishes an image of the page and the service, and the
[hosting guide](HOSTING.md) installs it (`MP34`). The private
playtest has run at `blackjack.damnsimple.app` since 2026-12-21 (`Q33`, `Q49`).
Next, people play it on phones and from separate networks. Opening it to
everyone waits on that and the other manual checks.
The human layout and two-browser checks (`MP23`, `MP27`–`MP29`) remain open.
Remaining v1.0 release items live in `TASKS.md` sections L, G, U, T, K, and W
(everything tagged **[1.0]**, including keyboard-only playability with
`aria-live` status announcements in `U15`). Better 3D graphics (M9) and accounts
(M10) remain after them. The unified Debug Workbench and Multiplayer Admin panel
(M12, `TASKS.md` section AD) is queued alongside or after M11 stabilization
(`MP43`–`MP46`) without blocking v1.0 solo launch.

Since 2026-12-24, `v1.0` also holds the casino floor, slots and Baccarat (`Q104`).
Every visit now starts at the casino entrance, and the game is called **Damn Simple
Casino** (`CS67`). Blackjack, both slot machines and Baccarat can be played there, also
without a connection. The rest of **Damn Simple Casino** (`M13`–`M22`, `TASKS.md`
section CS) follows `v1.0`. The Concierge (`CS10`), the shared online floor (`CS11`) and
Craps, solo and online (`CS26`), are built. The casual games are next. Their simulator
(`CS43`), the elevator (`CS70`), matches and the casual floor (`CS45`), pool (`CS46`),
darts (`CS78`) and crokinole (`CS47`) are ready. **The overhaul of both floors (`M22`) comes
next** (`Q173`), The Alley first. Then come snooker (`CS79`) and carrom (`CS93`), and online slots
(`CS65`) after the casual games (`Q145`).

### Progress and recommended order (2026-12-17)

The CI run for main at `fe69fd5`
passed on 2026-11-16 with chip betting, a visible deck and the new deal
animation. A [production round](TASKS.md#v-awaiting-manual-check) also
finished after an offline reload.

1. Protect the round during scene changes, deals and reloads. Start with
   the [launch blockers](TASKS.md#l-launch-blockers-roadmap-m6).
2. Point players who run out of chips to Reset Funds. Recheck that flow
   and the four-hand layout against the manual matrix.
3. Remove production debug tooling, verify browser automation and complete
   the [release pipeline](TASKS.md#g-go-live-pipeline-roadmap-m6). G9
   covers real hardware before the tag.

## 5. Milestones

### M0. Pure rule modules and a test harness — complete

Jest runs rule tests in Node. Moving Babylon vectors to `LayoutConstants`
kept the test path free of browser dependencies. The first harness tested
standalone modules. M1 connected them to the game and M2 made the toggles
testable. The original audit is in [Appendix A](#appendix-a-progress-log).

### M1. Make the tested rules the running rules — complete

The game calls the [pure rules](../DamnSimple-Blackjack/src/game/rules/)
for evaluation, splitting, dealer play and payouts. `HandScore` carries
softness through to the dealer decision. The separate `ScoreCalculator`
was retired. See the R tasks in the [archive](archive/TASKS-done.md).

### M2. Make the house rules real (complete)

The dealer stands on soft 17. Double after split is allowed. Split Aces
cannot be split again and receive one card each. A natural pays 3:2 and
a win with 21 from split Aces pays 1:1. The
[house rules matrix](../DamnSimple-Blackjack/src/game/rules/__tests__/HouseRulesMatrix.test.ts)
uses configuration overrides so a branch still gets tested when two
default payouts happen to match. See H tasks in the archive.

### M3. Model insurance explicitly (complete)

Taking insurance, declining it and playing on without an explicit choice
now close the offer. A declined offer stays closed on reload. The stake
and outcome are separate, so the UI can show a forfeit. See
[insurance flow](CONTEXT.md#insurance) and the archived I tasks.

### M4. Replace the animation callback with awaited promises (complete)

The [animation contract](CONTEXT.md#6-animation-flow) lets a test pause
one step and check that the model waits. The archived A tasks cover
sequencing; L3 adds tested recovery when a reload interrupts an animation.
Timing and frame rate still need human verification.

### M5. Structural cleanup and tooling

`GameActions` coordinates the modules in `src/game/actions/`. The S tasks
delivered the toolchain, logger, coverage thresholds and separate webpack
configs. The production config omits inline source maps.

**Remaining work** includes splitting the large view modules. The production
bundle went from 11.9 MB on 2026-11-01 to 2.1 MB with `K5` on 2026-12-22, and
`CS5` split that into a 1.1 MB main bundle and separate game files.
X1 split `CardVisualizer` for multiplayer. The original finish
line also calls for no 1,000-line catch-all modules.

### M6. Release readiness

**Goal:** a build a stranger can run and a project a stranger can contribute
to.

- CI runs the [required checks](ENGINEERING.md#1-setup-and-commands) on
  pull requests and pushes to main.
- The production bundle is deployed and the live-demo link in `readme.md` is
  real.
- The manual matrix in `TASKS.md` section V has a recorded pass for the
  current release.
- `package.json` version, `readme.md`, and `CHANGELOG.md` agree.
- A reload at any moment neither loses money nor leaves a round stuck, and a
  corrupt round snapshot clears only the round without blocking startup.
- A player can always get back to a playable table, including when broke.
- A full round can be started, bet, played, and left with the keyboard alone,
  with polite screen-reader status announcements.
- A deployed build can update itself.

**Finished when:** a tagged release installs, plays a full round, survives a
refresh, and exposes no debug-only console noise.

The release also has solo slots and Baccarat on the casino floor (`Q104`), from
`M13` and `M14`.

Work items: `TASKS.md` sections L and G, plus every task tagged **[1.0]**.

### M7. Reusable "Damn Simple" core boundary (complete)

The [core entry point](../DamnSimple-Blackjack/src/core/index.ts) exports
reusable primitives. Blackjack card valuation stays in `HandEvaluator`.
`PlayerFunds` accepts a storage port, and `GameStorage` delegates raw
operations to `KeyValueStorage`. The
[boundary test](../DamnSimple-Blackjack/src/core/__tests__/CoreBoundary.test.ts)
checks the separation. See the archived C tasks.

### M8. Installable app and multi-platform packaging

The archived P tasks added relative assets, the standalone viewport, the
manifest and the service worker. Offline reload passed on software WebGL
on 2026-11-01. The service worker now uses a build-stamped cache name and
network-first HTML (`L12`), awaiting browser verification in section V.
Icon checks (U11) and installed-device checks (G9) remain open. Native
wrappers are outside v1.0.

### M9. Presentation upgrade (planned, after v1.0)

**Goal:** a table that looks good, without touching the rules or the model.

- This is view-only work in `src/scenes/` and `src/ui/`. A visual that needs a
  model change stops for a design discussion.
- Every costly effect is a field on a `QualitySettings` row, so a weak device
  keeps today's look.
- The look is stylized, with a fixed overhead camera in Solo (Q16). `X1`
  splits `CardVisualizer` so the work has somewhere to land.

**Finished when:** the stylized look is in place at High quality, Low quality
holds its frame rate on the weakest device we support, and every asset has a
recorded license.

Work items: `TASKS.md` section X, `X1` to `X6`.

### M10. Profiles and accounts (planned; stages 2 and 3 need a decision)

**Goal:** a player's progress can outlive one browser.

Section 1 says the game has no server or account. Stage 1 keeps that and is
decided. Stages 2 and 3 change the vision, so they wait for a decision from real
use (open question 15). Each stage ships on its own:

1. **Local profile.** Stats and save export/import. No server and no change to
   the vision.
2. **Storage port.** `GameStorage` writes through an injected backend. A remote
   backend is asynchronous, and today's API is not, so this needs a design.
3. **Optional sign-in and cloud save.** The game must still play offline with
   no account.

Funds live on the client and can be edited there. Nothing of value, such as a
leaderboard, can depend on them until a server settles rounds.

Work items: `TASKS.md` section X, `X8` to `X11`.

### M11. Optional multiplayer open tables (in progress)

**Goal:** a website owner can run one self-hosted TypeScript/Node container
serving open multi-seat Blackjack tables alongside the untouched offline solo
game. See the [local multiplayer checks](LOCAL-MULTIPLAYER-TESTING.md).

- **Pure shared core (`MP1`–`MP12`):** extract insurance eligibility and hand
  outcomes into `src/game/rules/`, add integer half-chip money math, a
  capacity-checked serializable `ServerShoe`, strict wire protocol types, a
  headless simulated-clock `TableEngine` / `TableRoundFlow`, `SeatRegistry`,
  and the zero-leak correctness suite.
- **Node 24 service (`MP13`–`MP19`):** sibling `server/` package using
  `node:http`, `ws`, and `better-sqlite3` with atomic save-before-ack SQLite
  transactions, host-only `HttpOnly; SameSite=Strict; Secure` session cookies,
  hashed recovery codes, rate-limited broke-player chip resets, single-writer
  table actors, crash/restart recovery, and OWASP WebSocket checks.
- **3D layout prototype & First Decision Point (`X1`, `MP20`–`MP23`):** split
  `CardVisualizer`, add back-only hidden card meshes, build fixed
  7-seat/6-seat arc math and `MultiSeatCardVisualizer`, and validate a scripted
  7-seat round (with splits and betting panel) on a landscape phone before
  finalizing seat count (`Q25`).
- **Browser client & UI integration (`MP24`–`MP29`):** zero-request config
  discovery (`<meta name="dsb-multiplayer-url">`), service-worker bypass for
  live endpoints, mode-agnostic `TableSession` adapter, persistent `OnlineClient`
  owned above `GameScene` across Settings switches, seat HUD/countdowns, and
  online recovery UI separate from solo Reset Funds.
- **Packaging, CI & hosting (`MP30`–`MP34`, `MP44`):** `server/` CI job,
  coverage and Docker build checks, bundle isolation check, multi-stage Docker
  container + volume mount, safe SQLite online backup/restore, load-test
  harness, and `docs/HOSTING.md`.
- **Post-review stabilization (`MP35`–`MP43`, `MP45`–`MP47`):** serializer and
  grace-window invariants, per-guest `processed_requests` scoping and pruning,
  live WebSocket revocation on recovery redemption, `TRUST_PROXY` configuration,
  6-seat felt spot alignment, client-paced mid-round and dealer animations,
  non-turn HUD readouts, Solo-accessible recovery redemption, pure shared/client
  module separation, monotonic table IDs across retirements and restarts,
  rate-limited new-guest session creation, and chip resets in the ledger.

**Finished when:** two or more browsers play full rounds (including splits,
doubles, naturals, insurance, timeouts, reconnects, recovery codes, and server
restarts) against one self-hosted container with exact chip balances, zero
pre-reveal hole-card leakage, a passing landscape-phone layout check, and an
untouched offline solo experience when unconfigured or disconnected.

Work items: `X1` and `TASKS.md` section MP (`MP1`–`MP47`).

### M12. Unified debug workbench & multiplayer admin panel (planned)

**Goal:** replace the legacy hover-submenu debug windows with a standardized
Googie tabbed workbench for Solo and Online development, and add an opt-in,
authenticated, audited self-hosted Multiplayer Admin panel over the same shell
(`D18`, `D19`, `Q35`–`Q43`).

- **Shared workbench shell & client debug (`AD1`–`AD5`, `AD18`, `AD20`):** keep
  debug code and styles out of the production bundle, build the
  collapsible tabbed Googie side-drawer shell (`src/ui/workbench/`), make
  `DebugManager` mode-aware across Solo and Online dev sessions with
  `` ` `` / `Ctrl+Shift+D` triggers, replace hover submenus with a visual card
  builder and scenario presets, inject `RulesConfig` into the solo round flow,
  add live `RulesConfig`, visuals/perf, and save inspectors, and add an Online
  client debug tab over `OnlineClient`.
- **Server admin auth, audit trail & operational API (`AD6`–`AD12`, `AD19`):** add
  opt-in `ADMIN_TOKEN`, `ADMIN_SESSION_TTL_HOURS`, and non-production
  `ALLOW_MP_DEBUG_CHEATS` config, SQLite migration v4 (`admin_sessions`,
  `admin_audit_log`), rate-limited `HttpOnly` cookie auth, pure shared
  `TableAdmin` mutations (graceful Drain/Kick per Directive 3 and atomic-refund
  Emergency Force-Close) run through each table's actor with the audit row in
  the same transaction, overview/table/seat/guest/ops/audit endpoints, and
  non-production MP debug cheat routes.
- **Production-safe lazy MP Admin UI (`AD13`–`AD15`):** lazy-load
  `src/admin/` on `Ctrl+Shift+A`, `?admin=1`, or `#admin` (and mount inside the
  dev workbench) with 2–3s REST polling, login flow, `server_notice` banner
  rendering, KPI overview, table/seat moderation, guest ledger management, ops
  controls, audit/log viewer, and conditional non-production cheats.
- **Hardening, bundle isolation, E2E & docs (`AD16`–`AD17`):** verify
  production `dist/bundle.js` excludes all debug code and keeps `admin-panel`
  lazy, run Playwright E2E covering dev workbench and live Admin operations, and
  update `CONTEXT.md`, `TOOLS.md`, `HOSTING.md`, `ENGINEERING.md`, and manual
  checks.

**Finished when:** developers inspect and drive both Solo and Online games from
one Googie workbench without DevTools commands, operators authenticate and
manage live self-hosted tables with graceful kicks, atomic emergency refunds,
and a durable SQLite audit trail, production builds isolate debug code and keep
`admin-panel` lazy, and unconfigured servers return `404` on `/api/admin/*`.

Work items: `TASKS.md` section AD (`AD1`–`AD20`).

### M13. Damn Simple Casino foundation, 3D Googie floor, Concierge & shared lobby (in progress)

**Goal:** turn the single-table application into a persistent, walkable 3D
1960s Googie casino concourse with a unified integer-cent wallet, a free-chip
Concierge / Cashier Register, and a real-time shared online floor lobby (`D20`–`D23`,
`Q50`–`Q55`, `Q57`, `Q58`).

- **Multi-game core & station rig (`CS1`–`CS6`):** upgrade shared money math and
  SQLite balances/ledger deltas from half-chips to exact integer cents (`100`
  cents per chip) while migrating legacy `damnSimpleBlackjack_funds` seamlessly
  (`D6`); replace `SettingsScene` teardown with a non-destructive modal overlay
  (`X12`) over one shared root GUI host (`U17`); parent `TableEnvironment` and
  visualizers under a local-space `stationRoot: TransformNode` with 3D pedestals
  and eye-level-safe mesh normals; extract `CasinoStationSession`,
  `BetZoneDescriptor`, and `StationActionDescriptor`; and split per-game code
  into lazy webpack chunks cached by `sw.js`.
- **Walkable 3D Googie floor & quick navigation (`CS7`–`CS9`):** build pure
  Node-tested 2D analytical floor collision and trigger zones across a central
  Concierge Rotunda and four modular wings (`Card Pit`, `Slots Alley`,
  `Dice & Wheel Lounge`, `Poker Room`); add first-person eye-level walking
  (click/tap-to-walk, `WASD`, drag-to-look) that smoothly docks into each
  station's camera on Sit Down; and wire the top-bar `Floor Map / Quick Play`
  drawer plus `?game=<id>` URL deep links.
- **3D Concierge / Cashier Register (`CS10`):** central marquee-lit Cashier
  booth offering free top-ups back to `1,000` chips (`< 100` chips total equity
  online with a 2-minute cooldown, audited `concierge_grant` ledger row, and
  60-second `reserved` seat hold / in-seat Chip Runner per Directive 3; `< 1,000`
  chips anytime with zero cooldown in Solo), alongside the multi-game Rules
  Compendium and Online Recovery Ticket desk.
- **Shared online floor lobby (`CS11`–`CS12`):** sharded `LobbyActor` rooms
  (~24–32 players) with ~4–5 Hz quantized waypoint sync, client interpolation,
  non-blocking procedural Googie pawn/silhouette avatars with deterministic
  color/motif badges and preset emote bubbles, and live station seat-occupancy
  and table-activity indicators.

**Finished when:** a player spawns in the 3D entrance, wanders (or quick-jumps)
between the Concierge Rotunda and Blackjack pit on desktop, landscape phone, and
keyboard alone, sees other online players' Googie avatars moving and sitting in
real time without doorway blocking or free-text names, claims free chips at the
Concierge without losing an active online seat, and reloads offline as a PWA
with legacy Blackjack saves intact.

Work items: prerequisites `K5`, `K7`, `L13`, `T6`, `U14`, `U15`, `U17`, `X12`,
plus `TASKS.md` section CS (`CS1`–`CS12`).

### M14. Initial Casino Floor game roster: Googie Slots, Baccarat & Dice (in progress)

**Goal:** prove all four core physical casino archetypes—shoe card table,
multi-zone felt table, reel cabinet, and deterministic 3D dice—in the initial
*Damn Simple Casino* launch alongside Blackjack (`D24`, `Q56`).

- **Googie Slots (`CS13`, `CS14`, online `CS65`):** pure 3-reel classic and 5-reel video slot
  reel-strip, payline, and RTP rule modules (`src/games/slots/rules/`),
  procedural chrome/walnut/neon 3D cabinets with `DynamicTexture` rotating reel
  cylinders in `Slots Alley`, and server-authoritative online spins writing
  atomic `ledger_entries`.
- **Multi-zone felt betting & Punto Banco / Baccarat (`CS15`, `CS16`, online `CS66`):** 3D felt
  zone picking and multi-spot `BetVisualizer` chip stacks; pure deterministic
  Baccarat third-card tableau and exact integer-cent 5% Banker commission
  (`19:20`), `Player` (`1:1`), `Tie` (`8:1`), and pair rules, wired for both
  Solo and multi-seat Online `TableActor` play.
- **Deterministic 3D dice: Sic Bo & Cho-Han (`CS17`–`CS18`):** pure rule and
  payout modules for Macau 3-dice Sic Bo and Japanese 2-dice cup Cho-Han,
  pre-solved deterministic keyframe dice-tumble trajectories (no physics engine),
  and procedural lighted betting boards in the `Dice & Wheel Lounge`.

**Finished when:** players walk the floor and play full Solo and Online rounds
of Blackjack, 3-reel and 5-reel Googie Slots, Punto Banco / Baccarat, and
Sic Bo / Cho-Han against one shared integer-cent bankroll with lazy-loaded
game chunks and passing Node rule suites.

Solo slots and Baccarat ship in `v1.0`. Dice and all online play of these games come
later (`Q104`, `Q105`). Craps from M16 comes before Sic Bo and Cho-Han (`Q121`).

Work items: `TASKS.md` section CS (`CS13`–`CS18`, `CS64`–`CS66`).

### M15. Texas Hold'em 6-Max No-Limit cash tables (planned)

**Goal:** open the `Poker Room` wing with 6-Max No-Limit Texas Hold'em cash
tables playable offline against AI personas and online against live players
(`D24`, `Q58`, `Q59`).

- **Pure Hold'em rules, side pots & Solo AI (`CS19`–`CS21`):** fast 7-card hand
  evaluator (`SevenCardEvaluator`), multi-way `PotManager` (main pot, side pots,
  odd-cent chip remainder distribution), 6-Max No-Limit cash state machine
  (`$5`/`$10` blinds, variable wallet buy-in, table stakes, rotating button,
  Check-else-Fold turn timeout forgiveness), and seeded/injectable Solo AI bot
  personas paced through `AnimationSink`.
- **3D poker oval, raise UI & asymmetric PvP protocol (`CS22`–`CS23`):** oblong
  6-seat poker table geometry, community board and pot chip stacks, bet/raise
  slider UI, and per-seat private hole-card projection in `TableViewBuilder` /
  `PrivatePlayerState` guaranteeing zero wire leakage of unrevealed or folded
  opponent hole cards (`D15`).

**Finished when:** offline players play multi-hand cash sessions with all-in
side pots against 5 AI personas, and 2–6 online browsers play full No-Limit
hands with variable buy-ins, reconnects, Check-else-Fold timeouts, and zero
hole-card leakage before Showdown.

Work items: `TASKS.md` section CS (`CS19`–`CS23`).

### M16. Vegas & Macau flagship expansion wave: Video Poker, Roulette & Craps (planned)

**Goal:** expand `Slots Alley` and the `Dice & Wheel Lounge` with the remaining
flagship casino games over the shared station, dice, and multi-zone primitives
(`Q56`).

- **Jacks or Better Video Poker (`CS24`):** single-player cabinet in
  `Slots Alley` reusing `CardTextureCache`, 5-card draw/hold rules, full-pay
  9/6 payout math, and authoritative online hand settlement.
- **European & American Roulette (`CS25`):** pure inside/outside bet layout and
  payout engine (single-zero and double-zero `RulesConfig`), procedural swept
  lathe wheel, and deterministic decelerating ball spline landing in the
  pre-selected pocket (Solo and multi-seat Online).
- **Craps (`CS26`):** the first playable dice game (`Q121`). One engine tracks
  the point and outstanding bets across rolls for solo and online tables.
  It settles one-roll bets such as Field on each throw. Players pick up, shake and
  toss the dice themselves (`Q130`). It comes in four steps (`Q132`).

**Finished when:** Video Poker, Roulette, and Craps are playable off the floor
in Solo and Online modes with pure rule coverage, exact integer-cent ledger
accounting, and responsive desktop and landscape-phone layouts.

Work items: `TASKS.md` section CS (`CS24`–`CS26`, `CS71`–`CS73`).

### M17. World games, first wave (planned)

**Goal:** a casino for everyone. Once the games in M14–M16 are in, add games from
Macau, Europe, America, India, Britain and Australia that reuse the cards, dice
and wheels the floor already has (`Q69`–`Q71`).

- **Where they stand:** in the hall for their type of game, in the nook of their region, once
  the casino floor is rebuilt (`D29`, `M22`).
- **Macau:** Dragon Tiger (`CS30`), Fish-Prawn-Crab (`CS31`) and Fan-Tan (`CS39`).
- **Europe:** French Roulette and Boule (`CS32`), and Trente et Quarante (`CS33`).
- **America:** a three-card poker game (`CS35`), Pai Gow Poker (`CS36`) and the
  Big Six wheel (`CS37`).
- **India:** Andar Bahar (`CS34`) and Teen Patti (`CS35`).
- **Britain and Australia:** Crown and Anchor (`CS31`) and Two-up (`CS38`).

**Finished when:** every game listed here is playable solo and online, with the house edge
of each bet proven by a test.

Work items: `TASKS.md` section CS (`CS30`–`CS39`).

### M18. World games, second wave (planned)

**Goal:** add the games that need something new (`Q69`, `Q71`).

- **Pai Gow tiles (`CS40`):** 32 Chinese dominoes set as a high and a low hand.
- **Chemin de Fer (`CS41`):** the baccarat in which players take turns as the bank.
- **Keno lounge (`CS42`):** one draw shared by everyone in the room.
- **Pachinko (`CS43`–`CS44`):** the flat simulator (`D25`), then a wall of falling
  steel balls in a Japanese parlour.

**Finished when:** all four are playable solo and online, and the simulator gives
the same result in every supported browser and in Node.

Work items: `TASKS.md` section CS (`CS40`–`CS44`).

### M19. The Alley: social games (in progress)

**Goal:** somewhere to play with friends that is not gambling: darts, pool, snooker,
carrom and crokinole, against another player or the computer (`Q69`, `Q72`). It is a
floor of its own, The Alley (`D29`). It goes ahead of the casino games that are still
missing (`Q145`).

- **The way there (`CS43`, `CS70`):** the flat simulator (`D25`) and the elevator are ready.
- **Floor and matches (`CS45`):** ready. Matches wait for a player whose connection drops. The
  first six rooms, one for each region, give way to the layout in `M22`.
- **Darts (`CS78`):** ready.
- **Cue games (`CS46`, `CS94`, `CS79`):** pool is ready with three sets of rules, played from the
  ground by players who can be seen (`Q158`–`Q165`). Snooker comes next.
- **Flicked discs (`CS47`, `CS93`):** crokinole is ready. Carrom follows.
- **More games (`CS80`–`CS92`, `CS100`):** pub, card, board and throwing games, air hockey
  (`Q150`), and bowling (`Q171`).
- **Friendly stakes (`CS48`):** matches are free. Two players may agree to play
  for chips once `Q74` is settled.

**Finished when:** two browsers finish a match of darts, pool, snooker, carrom and
crokinole, each including one reconnect, and a solo player can play each against the
computer. The other games follow one by one.

Work items: `TASKS.md` section CS (`CS43`, `CS45`–`CS48`, `CS70`, `CS78`–`CS94`, `CS100`).

### M20. Mahjong (planned, last of all)

**Goal:** four-player mahjong with friends online or computer players. It is the
largest single game here, so it comes after everything else (`Q69`).

**Finished when:** four seats, any mix of people and computer players, play a full
game under the rule set chosen in `Q76`, with every hand hidden from the others.

Work items: `CS49` in `TASKS.md` section CS.

### M21. Casino map editor (planned; its basics come right after `CS8`)

**Goal:** let the maintainer change the casino by eye: its rooms, tables, looks,
decorations and sounds, without writing code (`D26`, `Q80`–`Q88`).

- **One map file (`CS50`–`CS52`):** the floor plan and room colours move out of
  code into a checked file, rooms can take any shape, and a checker lists what is
  wrong with a map in plain words.
- **The basics (`CS53`–`CS55`):** the editor itself, then rooms, doors and tables,
  then colours and lights. These come before the floor opens to players, so later
  rooms can be laid out by hand.
- **More to place (`CS56`–`CS63`):** signs, props, table settings, licensed files,
  sounds, 3D models, things that move or react, and seasons. None of these holds
  up opening the floor. They fit between other casino tasks.

**Finished when:** the maintainer can add a round room with its own look, tables,
sign, props and music, walk through it, and see it in the next game update, and
no file in the game lacks a recorded licence. `CS63` can follow later.

Work items: `CS50`–`CS63` in `TASKS.md` section CS.

### M22. Overhaul of both floors (planned, next)

**Goal:** two large floors whose layout makes sense at a glance, with plenty of room round
every game, and a finer look throughout (`D29`, `Q166`–`Q175`).

**The casino floor.** The elevator opens into the Concierge hall. Every other hall is one wide
archway away, and each holds one type of game:

| Hall | Games | Nooks |
|------|-------|-------|
| Concierge hall | The Cashier, seats, and signs to every hall | None |
| Cards | Blackjack, Baccarat, Dragon Tiger, Chemin de Fer, Trente et Quarante, Andar Bahar, Teen Patti, three-card poker, Pai Gow Poker, Pai Gow tiles | Las Vegas, Macau, Europe, India |
| Dice and coins | Craps, Sic Bo, Cho-Han, Fish-Prawn-Crab, Crown and Anchor, Two-up | Las Vegas, Macau, Japan, Britain and Australia |
| Wheels and draws | Roulette, French Roulette, Boule, Big Six, Fan-Tan, Keno | Las Vegas, Europe, Macau |
| Machines | Slots, Video Poker, pachinko | Las Vegas, Japan |
| Poker | Texas Hold'em | One quiet room |

**The Alley.** The elevator opens into a 1960s bowling alley. Four rooms open off it:

| Place | Games | Nooks |
|-------|-------|-------|
| Main hall | Bowling, skee-ball, pool, three-cushion billiards, table shuffleboard, air hockey | American |
| Pub | Darts, snooker, bar billiards, shove ha'penny, ring the bull | British |
| Board game room | Chess, draughts, backgammon, mancala, nine men's morris, pachisi, Go, xiangqi, shogi, mahjong | Tea house, café, India |
| Discs, cards and dice | Crokinole, carrom, cribbage, gin rummy, hearts, spades, dominoes, liar's dice, shut the box | Log cabin, carrom lounge |
| Garden | Mini golf, cornhole | Outdoors |

- **Large halls (`CS95`, done):** maps have high ceilings, wide archways and nooks, and a
  check tells where a game has less space than it needs (`Q175`).
- **Finer look (`CS96`, `CS99`):** better light, shadows, reflections and materials, and finer
  tables and furniture, all made in code for now (`Q170`). Each costly effect belongs to a
  graphics quality level, so a weak phone keeps a smooth picture. Only halls in view are drawn.
- **The Alley (`CS97`, `CS98`), then the casino floor (`CS28`, `CS29`):** first a plan that the
  maintainer walks through and approves, then the finished rooms.
- **Furniture, decorations and bars (`CS57`, `CS98`, `CS99`, `CS29`):** each floor gets them as
  it is rebuilt, so that nothing is placed twice. There is a cocktail bar in the Concierge hall, a
  bar in the pub and a snack bar beside the lanes, and the tea house serves tea (`Q193`).
- **A place with people in it (`CS115`–`CS118`):** once The Alley is finished, players get names
  over their heads, staff stand at their posts, bars serve drinks, and guests walk about and play
  (`Q89`, `Q190`–`Q195`). Guests are for atmosphere only: they never take a seat, a turn or a chip
  from a player, and nothing counts them as players.
- **Our own models (`CS101`):** later, made in Blender, one at a time in place of those in code.

**Finished when:** both floors have the halls above, every game stands in its place with the
space it needs, no saved seat or link is lost, and the picture is smooth on the weakest phone
we support.

Work items: `CS28`, `CS29`, `CS57`, `CS95`–`CS99`, `CS101` and `CS115`–`CS118` in `TASKS.md`
section CS.

## 6. Release mapping

Proposed; confirm at release planning. No `v0.2` or `v0.3` was tagged, so those
rows are history and the next tag is `v1.0.0`.

| Release | Milestones | What a player gets |
|---------|-----------|--------------------|
| `v0.1.x` | M0 | The original playable prototype |
| `v0.2.0` | M1, M2, M3 | Never tagged; landed on the way to `v1.0.0` |
| `v0.3.0` | M4 | Never tagged; landed on the way to `v1.0.0` |
| `v1.0.0` | M5, M6 (with M7, M8 already landed), first parts of M13 and M14 | A small casino at a public URL, installable and offline: walk the floor and play Blackjack, slots and Baccarat solo, with CI behind it |
| `v1.1.0` | M9, first slice | Better table materials, shadows, and sound |
| `v1.2.0` | M10, stage 1 | Local stats and save export/import |
| `v1.3.0` | M11 | Optional self-hosted multiplayer open tables alongside offline solo play |
| `v1.4.0` | M12 | Unified dev debug workbench (Solo + Online) and optional authenticated self-hosted multiplayer admin panel (can ship alongside or after M11) |
| `v2.0.0` | M13, M14 | Concierge free-chip register, shared online avatar lobby, online slots and Baccarat |
| `v2.1.0` | M15 | Poker Room wing: 6-Max No-Limit Texas Hold'em cash tables (Solo AI personas and Online PvP) |
| `v2.2.0` | M16 | Jacks or Better Video Poker and Roulette |
| `v2.3.0` | M17 | The first world games: Dragon Tiger, Fan-Tan, Fish-Prawn-Crab, French Roulette, Boule, Trente et Quarante, Pai Gow Poker, a three-card poker game, Big Six, Andar Bahar, Teen Patti, Crown and Anchor, and Two-up |
| `v2.4.0` | M18 | Pai Gow tiles, Chemin de Fer, the Keno lounge, and pachinko |
| `v2.6.0` | M20 | Mahjong |
| After `v1.0.0`, versions open | M16, M14 | Craps solo and online together, then Sic Bo and Cho-Han (`Q121`) |
| After `v1.0.0`, version open | M19 | The elevator and the social games floor: darts, pool, snooker, carrom and crokinole, ahead of the casino games still missing (`Q145`) |
| After `v1.0.0`, version open | M22 | The Alley and the casino floor, laid out anew by type of game, with more space and a finer look (`Q173`) |
| none of its own | M21 | The editor never ships. Rooms, looks, props and sounds made with it arrive in whichever release is next |
| later | M10, stages 2 and 3 | Optional sign-in and cloud save, if decided |

## 7. Feature index

Status values: **done**, **partial**, **planned**, **stub**. Feature ids are
stable; add new ones at the end.

| Id | Feature | Status | Milestone | Notes |
|----|---------|--------|-----------|-------|
| F-01 | Betting and the core round loop | done | M0 | [Chip controls](../readme.md#play-a-hand) and `GameActions.startNewGame` |
| F-02 | Hit and Stand | done | M0 | `playerHit`, `playerStand` |
| F-03 | Double down | done | M0/M2 | `doubleDown`; double-after-split enforced via `SplitRules.canDoubleDown` (`H5`) |
| F-04 | Split, including split Aces | done | M1/M4 | All four hands draw in headless Edge (L6). Hardware checks remain in [section V](TASKS.md#v-awaiting-manual-check). |
| F-05 | Insurance | done | M3 | Explicit offer, decline and forfeit message (`I1`–`I7`). After all hands bust, insurance settles at the reveal, including on reload (`L14`). |
| F-06 | 3:2 natural blackjack | done | M1 | Routed through `Payouts.calculatePayout` (`R4`) |
| F-07 | Funds and round persistence | done | M0/M6 | `GameStorage` reads legacy saves and clears only round keys on a corrupt active save (`U13`) |
| F-08 | Graphics quality and UI scale settings | done | M0 | `SettingsUI`, over the table since `X12` |
| F-09 | Debug console and dialogs | done | M0 | `window.debug.help()`. Upgraded into unified workbench in M12 (F-40) |
| F-10 | Pure rule modules | done | M0/M1 | Integrated into production code (`R1`–`R10`) |
| F-11 | Enforced house rules | done | M2 | `RulesConfig` injected and tested across all 5 toggles (`H1`–`H10`), and reaching solo play (`AD20`) |
| F-12 | Explicit insurance offer and decline | done | M3 | Three-field model in `GameActions` (`I1`–`I7`) |
| F-13 | Promise-based animation contract | done | M4 | `AnimationSink` replaces `LastAnimatedAction` (`A1`–`A9`) |
| F-14 | Lint and format gates | done | M5 | ESLint 9 (`eslint.config.js`) + Prettier (`.prettierrc.json`) (`S8`, `S9`) |
| F-15 | Production webpack split | done | M5 | `webpack.common.js` / `webpack.dev.js` / `webpack.prod.js` (`S4`) |
| F-16 | Coverage gate | done | M5 | [Jest coverage](../DamnSimple-Blackjack/jest.config.js) includes solo round flow and pure layout helpers, with separate minimums for multiplayer (`T5`, `T9`). |
| F-17 | Language switching | planned | — | English only. `U2` removed the buttons, which did nothing |
| F-18 | Level-gated logger | done | M5 | `src/utils/Logger.ts` replaces direct `console.*` (`S3`) |
| F-19 | CI | done | M6 | `.github/workflows/ci.yml` (`S11`), first green on `main` 2026-11-01 (`G1`) |
| F-20 | Live demo | planned | M6 | Deploy the production bundle |
| F-21 | Rules-driven settings (deck count, rules toggles) | planned | — | Not designed; see section 8 |
| F-22 | Reusable "Damn Simple" core boundary | done | M7 | Game-agnostic cards, shoe, funds, storage, animation, logger (`src/core/`, `C1`–`C4`) |
| F-23 | Installable PWA with offline caching | partial | M8/M6 | Manifest + Service Worker (`P1`, `P2`, `L12`): versioned cache and network-first HTML; awaits browser update check in [section V](TASKS.md#v-awaiting-manual-check) and icons (`U11`) |
| F-24 | Desktop/mobile native wrapper readiness | done | M8 | Relative paths & standalone viewport for Tauri/Capacitor (`P3`, `P4`) |
| F-25 | Rules and how-to-play panel | done | M6 | A Rules tab in Settings, written from `RulesConfig` (`U7`), and a Rules button at every game on the casino floor (`CS68`) |
| F-26 | Upgraded table, cards, and shadows | planned | M9 | `X2`, `X3`, `X5`; chips on the table are F-38 |
| F-27 | Sound | planned | M9 | `X6` |
| F-28 | Local stats and save export/import | planned | M10 | `X8`, `X9` |
| F-29 | Accounts and cloud save | planned | M10 | Needs open question 15 (`X10`, `X11`) |
| F-30 | Deck stack and arcing deal | done | M4 | The [deal](CONTEXT.md#6-animation-flow) starts at the current shoe height. Timing still needs eyes |
| F-31 | Shared panel and dialog theme | done | M5 | [Settings and betting](../readme.md#play-a-hand) use the same palette as the HTML dialogs |
| F-32 | Shared multiplayer protocol and headless table engine | done | M11 | Core landed (`MP1`–`MP12`), hardened in `MP35`, and separated from browser adapters in `MP43` |
| F-33 | Self-hosted Node/WebSocket/SQLite game service | done | M11 | Core landed (`MP13`–`MP19`) with session and proxy fixes (`MP36`–`MP38`). Restart numbering accounts for retired tables in the ledger (`MP45`). New guest limits spare returning players with valid cookies (`MP46`). |
| F-34 | Anonymous guest sessions, recovery codes, and online chip reset | partial | M11 | Core landed (`MP15`, `MP17`, `MP29`); live WebSocket revocation on redeem and Solo-accessible redemption in `MP37`, `MP42`; awaits human check (`MP29`) |
| F-35 | Multi-seat 3D table with seat-specific views | partial | M11 | Fixed spots, raised cameras and personal readouts (D16, Q21). Landscape-phone check pending (Q25). |
| F-36 | Mode-agnostic UI and persistent online client | partial | M11 | Core landed (`MP24`–`MP28`); non-turn HUD readouts, WS handshake retry cap, and subpath SW bypass in `MP41`, `MP42`; awaits human check (`MP28`) |
| F-37 | Multiplayer container, backups, load tests, and hosting guide | partial | M11 | Container, CI, SQLite online backup, the load test, the published image and the hosting guide landed (`MP30`–`MP34`, `MP44`). The first real deployment runs as a private playtest; phone and two-network checks remain (`TASKS.md` section V). |
| F-38 | Chips on the table | done | M9 | Stakes, winnings and insurance as chip stacks (`X4`, open question 26). Look and feel await [a person](TASKS.md#v-awaiting-manual-check) |
| F-39 | Commit hooks and secret-scanning gates | done | M6 | Landed (`G12`, `G13`): local git hooks, `.gitignore` secret patterns, and a secret scan before each commit and in CI |
| F-40 | Standardized Debug Workbench (dev-only) | planned | M12 | Collapsible tabbed Googie workbench replacing hover submenus; works in Solo and Online modes (`AD1`–`AD5`, `AD18`, `AD20`) |
| F-41 | Multiplayer Admin API, auth, and audit trail | planned | M12 | Opt-in `ADMIN_TOKEN` + `HttpOnly` admin cookie, SQLite `admin_audit_log`, health/tables/seats/guests/ops endpoints, and non-prod MP debug cheats (`AD6`–`AD12`, `AD19`) |
| F-42 | Multiplayer Admin Panel UI (lazy-loaded) | planned | M12 | Production-safe lazy chunk (`Ctrl+Shift+A` / `?admin=1` / `#admin`) with 2–3s REST polling, live table/guest/ops/audit views, and confirmation guards (`AD13`–`AD17`) |
| F-43 | Keyboard-only play and accessible status announcements | done | M6 | Landed (`U15`): keyboard controls across Welcome and Betting plus an off-screen `aria-live` status region (`U15`, `Q46`) |
| F-44 | Unified integer-cent casino wallet & multi-game station contract | done | M13 | Done: `100`-cent chip precision (`D20`, `Q58`), a shared solo wallet on the existing `damnSimpleBlackjack_funds` balance (`CS1`), one scene and HUD that every table shares (`CS2`), tables that can stand anywhere and look solid at eye level (`CS3`), a shared contract that describes each game's buttons and bets as data (`CS4`), a file per game that loads on its own and is saved for offline play (`CS5`), and boundary tests for game rules (`CS6`) |
| F-45 | Walkable 3D Googie casino floor & Quick-Jump Floor Map | partial | M13 | Done: floor plan, collision, station triggers and route finding (`CS7`, `CS27`), the rooms and stations drawn at eye height, walking by key, tap and drag, sitting down at Blackjack and standing up again (`CS8`), and the floor map and `?game=<id>` links (`D21`, `CS9`). Every visit starts there (`CS67`). The map counts the players at each online table (`CS11`). Left: the smallest bet on the map (`CS58`) |
| F-46 | 3D Concierge / Cashier Register | done | M13 | Free chips, the rules of every game and recovery codes at the desk in the Rotunda, a one-minute seat hold online, and a Chip Runner at the table (`D23`, `CS10`). Look and touch await [a person](TASKS.md#v-awaiting-manual-check) |
| F-47 | Shared real-time online floor lobby & Googie avatars | partial | M13 | Done: rooms of 24–32 players, steps and preset emotes sent about four times a second, one server table for each online table on the floor, and live seat counts (`D22`, `CS11`). Left: drawing the other players, with color and motif badges, and showing emotes (`CS12`) |
| F-48 | Googie 3-reel & 5-reel Slots | partial | M14 | Done: reels, pay tables and spin rules at 95.1% and 95.6% return (`CS13`), and 3D cabinets to play solo in `Slots Alley` (`CS14`), now mechanical (`CS110`), with a touch screen machine beside them (`CS111`). Left: online spins (`CS65`) |
| F-49 | Punto Banco / Baccarat & multi-zone felt betting | partial | M14 | Done: betting on several spots of the felt (`CS15`), and the rules, exact 5% commission, pair bets and 3D table to play solo in the `Card Pit` (`CS16`). Left: online tables (`CS66`) |
| F-50 | Deterministic 3D dice tables: Sic Bo & Cho-Han | partial | M14 | Done: rules and pre-solved dice tumbles, with no physics engine (`CS17`). Left: the 3D Sic Bo and Cho-Han tables, solo and online (`CS18`) |
| F-51 | 6-Max No-Limit Texas Hold'em cash tables (Solo AI & Online PvP) | partial | M15 | Done: 7-card evaluator and multi-way side pots (`CS19`). Left: the hand engine, Solo AI personas, oblong poker table, raise slider, and zero-leak per-seat private hole cards (`D24`, `CS20`–`CS23`) |
| F-52 | Jacks or Better Video Poker | planned | M16 | 5-card draw cabinet in `Slots Alley` reusing `CardTextureCache` and authoritative online settlement (`CS24`) |
| F-53 | European/American Roulette & Craps | partial | M16 | Done: Craps, solo and online, with dice that players toss themselves (`CS71`–`CS73`, `CS26`). Left: Roulette with a swept wheel and deterministic ball spline (`CS25`) |
| F-54 | Regional nooks | planned | M22 | Small themed corners in the halls of both floors, in place of regional rooms (`D29`, `CS28`–`CS29`, `CS97`–`CS98`) |
| F-55 | Macau games | planned | M17, M18 | Dragon Tiger, Fish-Prawn-Crab, Fan-Tan, and Pai Gow tiles (`CS30`, `CS31`, `CS39`, `CS40`) |
| F-56 | European games | planned | M17, M18 | French Roulette, Boule, Trente et Quarante, and Chemin de Fer (`CS32`, `CS33`, `CS41`) |
| F-57 | More American games | planned | M17, M18 | Three-card poker under our own name, Pai Gow Poker, Big Six, and Keno (`CS35`–`CS37`, `CS42`) |
| F-58 | Indian, British, Australian and Japanese games | planned | M17, M18 | Andar Bahar, Teen Patti, Crown and Anchor, Two-up, and pachinko (`CS31`, `CS34`, `CS35`, `CS38`, `CS44`) |
| F-59 | Social games floor | partial | M19 | Done: the simulator (`CS43`), the elevator (`CS70`), matches and the floor (`CS45`), pool (`CS46`, `CS94`), darts (`CS78`) and crokinole (`CS47`). Left: snooker (`CS79`), carrom (`CS93`), agreed stakes (`CS48`), then more casual games (`D25`, `Q150`, `CS80`–`CS92`) |
| F-60 | Mahjong | planned | M20 | Four seats, people or computer players (`CS49`) |
| F-61 | Casino map editor | partial | M21 | Done: one checked map file, a catalogue of station kinds (`CS50`), rooms of any shape, round and outdoor ones too (`CS51`), a checker that lists what is wrong with a map (`CS52`), and a dev-only editor with a plan beside the 3D casino, where rooms, doorways and tables can be added, shaped, moved and saved (`CS53`, `CS54`), and each room's wallpaper, colours and light can be chosen (`CS55`). Left: editing signs and table settings (`D26`, `CS56`, `CS58`) |
| F-62 | Decorations and imported models | planned | M21, M22 | A catalogue of props, and models from Blender with a recorded licence and a size limit (`CS57`, `CS59`, `CS61`) |
| F-63 | Room music and sounds from a place | planned | M21 | Music for each room, and sounds that fade with distance, on top of `F-27` (`CS60`) |
| F-64 | Things that move or react | planned | M21 | Turning signs, fountains, opening doors and small surprises, set up in the editor (`CS62`) |
| F-65 | Seasons and events | planned | M21 | A season swaps looks, props and music over the same map (`CS63`) |
| F-66 | A sign and rules for every game | done | M13 | A Googie historic marker at each station that says what the game is, with Sit Down and Rules, or Coming Soon (`CS68`) |
| F-68 | Seeing others play | planned | M13 | Passers-by see the reels, cards and dice of every game on the floor (`D28`, `CS77`) |
| F-69 | Two large floors by type of game | planned | M22 | Halls with themed nooks, plenty of space, better light and materials, and finer tables (`D29`, `CS28`, `CS29`, `CS95`–`CS99`), then our own models (`CS101`) |
| F-70 | Names over players | planned | M22 | Players choose from offered names, shown in colour over their heads. Usernames can take their place once there are accounts (`Q191`, `CS115`) |
| F-71 | Staff and guests | planned | M22 | Dealers, bartenders and a cashier at work, and guests with grey names who walk about and play at free tables (`Q89`, `Q190`, `Q192`, `CS116`, `CS118`) |
| F-72 | Bars | planned | M22 | Take a stool and order a free drink, which your mannequin holds and sips (`Q193`, `CS117`) |
| F-67 | Rules players can change | partial | M11, M14, M16 | Named regional versions and single rules for each game (`D27`). Done: the picker, and four versions of Craps (`CS71`, `CS73`). Left: Blackjack and Baccarat (`CS74`, `CS75`), and online tables a player starts (`CS76`) |

## 8. Open questions

Record the answer here when it is decided; do not leave a question in two
places.

1. **Score accessors.** **Decided (2026-10-31):** Add parallel `get*HandScore()`
   accessors returning `HandScore`, keeping the existing numeric accessors as
   `.score` wrappers so callers migrate cleanly. (M1, R1.)
2. **Split layering.** **Decided (2026-10-31):** `SplitRules.canSplit` owns the
   pure rule (pair, funds, hand count, re-split Aces); `BlackjackGame.canSplit`
   owns the turn/resolution context gate and delegates. (M1, R8.)
3. **Dealer blackjack and the face-up Ace.** **Decided (2026-10-31):** Any
   two-card 21 (`HandEvaluator.isBlackjack(dealerHand)`) is a dealer natural
   blackjack regardless of card order. The face-up Ace requirement belongs only
   to the insurance offer availability gate (`isInsuranceOfferOpen`). (M1, R7.)
4. **Split-aces 21 payout.** **Decided (2026-10-31):** Keep 1:1 as the
   confirmed rule (`SPLIT_ACES_BLACKJACK_PAYOUT_RATIO = 1.0`), derive natural
   blackjack in `Payouts.calculatePayout` via `!hand.isSplitAces && HandEvaluator.isBlackjack(hand.cards)`,
   and discriminate the split-aces 21 branch in tests by overriding
   `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO` in `RulesConfig`. (M2, H4/H7/H8.)
5. **Insurance ownership.** **Decided (2026-10-31):** `GameActions` owns the
   three insurance fields and exposes accessors; remove the duplicate public
   fields from `BlackjackGame`. (M3, I1.)
6. **ESLint format.** **Decided (2026-10-31):** ESLint 9 flat config
   (`eslint.config.js`). (M5, S8.)
7. **Build mode.** **Decided (2026-11-01):** `webpack.dev.js` and
   `webpack.prod.js` each own their mode, and every script names its config. (M5,
   S4, `G3`.)
8. **Default deck count.** **Decided (2026-10-31):** `6` decks
   (`Constants.DEFAULT_NUM_DECKS = 6`). `GameStorage.loadNumDecks()` falls
   back to `Constants.DEFAULT_NUM_DECKS` when nothing is stored. (M1, B3.)
9. **Settings surface.** Should deck count and the house-rule toggles be
   player-facing settings, or debug-only? Not needed for v1.0. (M6.)
10. **Half-dollars.** **Decided (2026-11-01):** Keep them. 3:2 is the rule, and
    old whole-number saves load the same. (M6, `L7`.)
11. **Dealer peek.** **Decided (2026-11-01):** Ship v1.0 without a peek, so a
    player can double into a dealer blackjack and lose both stakes. The rules
    panel states this (`U7`). A peek comes later as a house-rule toggle (`X7`).
    (M6.)
12. **Out of chips.** **Decided (2026-11-01):** No rebuy button. The betting
    panel tells a player below `MIN_BET` to use Reset Funds in Settings. (M6,
    `L4`, `L5`.)
13. **Platform scope for v1.0.** **Decided (2026-11-01):** Desktop browsers and
    landscape phones as a PWA, with a rotate prompt in portrait (`U9`). Native
    store builds come later, and a store listing needs its own review of
    simulated gambling rules. (M6.)
14. **Hosting.** **Decided (2026-11-01):** Make the repository public and use
    GitHub Pages. (M6, `G7`, `G11`.) The site with online tables is hosted
    elsewhere; see question 33.
15. **Accounts.** **Decided in part (2026-11-01):** Ship M10 stage 1, then decide
    from real use. Still open: whether to go further, for what (cloud save only,
    or anything competitive), which backend, and who owns the privacy duties
    that personal data brings. (M10, `X10`, `X11`.)
16. **Art direction.** **Decided (2026-11-01):** Stylized, with the fixed top-down
    camera for Solo. Online uses Q21. This keeps the existing Solo layout and
    runs well on weak devices. (M9, `X2`.) **Decided (2026-12-17):** the
    table is a 1960s Las Vegas Strip blackjack table in Googie style. Signs and
    titles use the Yellowtail neon script, captions and buttons use Righteous,
    because Atomic Age read as "Youn Tunn" and "JUNDS" on screen. Cards have a
    casino-red back, after the house decks of the period.
17. **Multiplayer task queue and priority.** **Decided (2026-12-18):** Add a
    new `MP` section (and parallel lanes) directly in `TASKS.md`, prioritized
    immediately alongside or ahead of remaining v1.0 polish, and track it as
    Milestone M11. (M11.)
18. **Multiplayer server repository layout.** **Decided (2026-12-18):** Create
    a sibling `server/` npm package at the Git root and place pure shared
    multiplayer protocol, chip math, shoe, and headless table-engine modules in
    `DamnSimple-Blackjack/src/multiplayer/`. Keeps existing solo build, webpack,
    Jest, and `AGENTS.md` paths untouched while isolating server/DB dependencies
    from the browser bundle. (M11, D14.)
19. **Server runtime stack.** **Decided (2026-12-18):** Use Node 24's built-in
    `node:http`, `ws`, and `better-sqlite3` for minimal footprint and
    battle-tested synchronous SQLite transactions. (M11, D14, `MP13`–`MP18`.)
20. **Client service-address discovery.** **Decided (2026-12-18):** Read
    `<meta name="dsb-multiplayer-url" content="">` from `index.html` with a
    webpack `DefinePlugin` `DSB_MULTIPLAYER_URL` build-time fallback. Empty
    means solo-only with zero network requests, and site owners can edit
    `index.html` at deploy time without rebuilding JS. (M11, D14, `MP24`.)
21. **Local seat perspective on the multi-seat arc.** **Revised (2026-12-21):**
    Keep automatic assignment and return a reconnecting player to their
    retained seat. Frame every spot and the dealer from a raised position
    behind that seat. Keep card positions and sizes consistent across browsers.
    Show an upright, enlarged personal readout with split totals for small
    screens. Use numbered badges for the other players (Q23, Q31). This
    supersedes the old bottom-centre layout. (M11, D16.)
22. **3D card renderer architecture for multiplayer.** **Decided (2026-12-18):**
    Split `CardVisualizer` (`X1`) first into reusable mesh/texture/motion
    modules, then build a dedicated `MultiSeatCardVisualizer` on top of those
    primitives so every module stays under 800 lines and solo rendering stays
    untouched. (M11, D16, `X1`, `MP20`–`MP22`.)
23. **Online seat labels.** **Decided (2026-12-18):** Display seat numbers only
    ("Seat 1"–"Seat 7", with a "You" badge on the local seat) to avoid
    moderation/profanity risk and keep the no-chat scope simple. (M11, D16,
    `MP23`, `MP28`.)
24. **Online broke-player chip reset policy.** **Decided (2026-12-18):**
    Server-controlled instant reset back to `DEFAULT_FUNDS` (1000 chips) when
    balance is below `MIN_BET` with no live wager, rate-limited to once per 5
    minutes. Kept completely separate from solo saves and solo Reset Funds.
    (M11, D17, `MP15`, `MP17`, `MP28`.)
25. **Final seat count (7 vs 6).** Open — defaults to 7 seats with 6-seat
    configuration supported in `TableConfig`, `SeatArcLayout`, and `FeltTexture`.
    Confirm or switch to 6 after testing the scripted landscape-phone prototype
    in the [manual matrix](TASKS.md#v-awaiting-manual-check). (M11, `MP23`.)
    **Revised (2026-12-21):** Keep the existing six-seat felt spacing,
    omitting the leftmost spot as seen from the centre. Each seat gets
    the same split layout (Q21).
26. **Chips on the table.** **Decided (2026-12-17):** Each hand's stake is a
    chip stack on the felt just above its cards, on the insurance line, and the
    small waiting split hands get theirs too. The spot must stay easy to move,
    because multiplayer seats may need another one, so the placement lives in
    one layout module. The table shows the bet while the player builds it on
    the panel. A bust or a loss takes the chips, a push leaves the stake, and a
    win adds a stack of winnings beside it. An insurance stake sits beside the
    hand's stake until insurance settles. Nothing animates yet. (`X4`.)
27. **Commit-hook tooling and check cadence.** **Decided (2026-12-19):** Versioned
    `.githooks/` wired through `core.hooksPath`, with no new dependency.
    `pre-commit` runs the zero-dependency secret scan, lint, format and type
    checks. `pre-push` runs the full Jest suite, which takes about 45 seconds on
    Windows. `gitleaks` runs as well when it is installed. (M6, `G12`.)
28. **Online betting window with no bets.** **Decided (2026-12-18):** When a
    betting window closes with no bets and any seated player is still
    connected, a fresh window opens at once. The table goes `Idle` only when
    every seated player is disconnected or leaving, and a reconnect or a new
    guest reopens betting. An explicit Pass counts as taking part, so only
    two unanswered windows in a row release a seat. (M11, `MP8`.)
29. **Online mid-round and dealer animation pacing.** **Decided (2026-12-18):**
    Keep server settlement immediate in `TableRoundFlow.runDealerAndSettle` and
    pace animations locally on the client. Stop snapping active deals and flips
    on routine mid-round `phase_changed` events, and stagger hole-card reveal
    and dealer draws in the browser before surfacing the `Settlement` banner,
    skipping when behind or hidden. (M11, `MP40`.)
30. **Online guest recovery entry point.** **Decided (2026-12-18):** Expose
    Redeem Recovery Code in `SettingsScene` whenever a multiplayer URL is
    configured, even in Solo mode before joining a table, and expose Get
    Recovery Code once an online session exists. This avoids creating throwaway
    guests and 30-second disconnected ghost seats when restoring a balance in a
    fresh browser. (M11, D17, `MP29`, `MP42`.)
31. **3D chips on the felt in online mode.** **Decided (2026-12-18):** Keep
    online stakes, payouts, and insurance in `SeatHudUI` badges and `StatusUI`
    for M11 so 6–7 seats stay uncluttered. Defer 3D felt chip stacks via
    `BetVisualizer` until after the `MP23` landscape-phone layout check. (M11,
    `Q25`, `Q26`.)
32. **Subpath deployment prefix ownership.** **Decided (2026-12-18):** Require
    reverse-proxy prefix stripping (such as Caddy `handle_path` or Nginx
    trailing-slash `proxy_pass`) when `<meta name="dsb-multiplayer-url">` uses
    a subpath, keeping `HttpServer` and `WsServer` routes unprefixed. Document
    prefix stripping and same-site static + API routing in `docs/HOSTING.md`,
    and bypass subpath `/api/` and `/ws` routes in `sw.js`. (M11, `MP34`,
    `MP38`, `MP42`.)
33. **Hosting the online tables.** **Decided (2026-12-18):** Serve the game and
    its service together at `blackjack.damnsimple.app`, on the maintainer's
    existing Debian server behind Apache. GitHub Pages cannot run the service,
    and the service sends no cross-origin headers, so the page, `/api/` and
    `/ws` share that one origin. Start with a private, password-protected
    playtest once `MP36`–`MP38`, `L11` and `L12` land. Open it to the public
    after the remaining fixes, `G4` and the manual checks. The proxy examples in
    `MP38` and `MP34` need an Apache version. (M11, `MP34`, `MP38`.)
34. **Status display.** **Revised (2026-12-21):** Online prompts, countdowns
    and results stay upright in a screen-facing strip so players at either
    end can read them. Connection messages take priority in that space.
    Solo keeps the 2026-12-20 design with an
    animated curved ribbon nested in the open felt band between
    `PAYOUT_ARC_RADIUS` and `INSURANCE_BAND_INNER_RADIUS`, leaving existing felt
    print untouched. Use luminous `Righteous` lettering with flanking Googie
    starbursts, seven semantic tones (`neutral`, `turn`, `insurance`, `win`,
    `blackjack`, `loss`, `bust`), 2D felt-surface Googie sparkles/sweeps/embers,
    and 3D rising pop-out bursts on `win` and `blackjack`. Scale particles via
    `QualitySettings.tableStatusParticles` (`Low` off, `Medium` reduced,
    `High`/`Ultra` full) and honor `prefers-reduced-motion` on all levels.
35. **Debug vs. MP Admin production boundary & packaging.** **Decided (2026-12-20):**
    Use a unified workbench shell (`src/ui/workbench/`) in dev and a separate
    lazy-loaded Admin-only UI chunk (`src/admin/`) in production. Client/solo
    Debug (`src/debug/`) stays strictly dev-only (`NODE_ENV !== "production"`),
    preserving `D10`, `L11`, and `G5`. (M12, `D18`, `AD1`, `AD2`, `AD13`, `AD16`.)
36. **Admin & Debug workbench UI/UX form factor and triggers.** **Decided (2026-12-20):**
    Build one collapsible tabbed Googie side-drawer / workbench replacing the
    fragile hover submenus in `DebugMenuDialog`, with inline forms, search and
    filter bars, toast feedback, destructive confirmation dialogs, and optional
    pop-out Hand Display / Deck Inspector windows. Open Debug in dev with `` ` ``
    or `Ctrl+Shift+D`, a subtle dev corner pill, or `window.debug.toggleDebugMenu()`.
    Open MP Admin with `Ctrl+Shift+A`, `?admin=1`, or `#admin` so the normal
    player HUD stays uncluttered. (M12, `AD1`–`AD3`, `AD13`.)
37. **MP Admin authentication, audit log persistence, and live refresh.** **Decided (2026-12-20):**
    Gate `/api/admin/*` behind an optional `ADMIN_TOKEN` env var (returning
    `404` when unset). Rate-limited `POST /api/admin/login` validates the token
    with constant-time compare and sets a host-only `HttpOnly; SameSite=Strict;
    Secure` admin session cookie (`dsb_admin_session`). Persist admin mutations
    in SQLite `admin_audit_log` (migration v4) alongside `RedactedLogger`
    stdout. Refresh live state via 2–3s REST polling while authenticated, open,
    and visible, with manual Refresh and Pause Polling controls. (M12, `D19`,
    `AD6`, `AD7`, `AD13`.)
38. **MP Admin operational scope and Directive 3 forgiveness.** **Decided (2026-12-20):**
    Include health/metrics, live table inspector and lifecycle, seat/session
    moderation, guest/economy management (audited ledger adjustments), ops
    controls (`maxTables`, maintenance banner broadcast, WAL backup, session
    prune, runtime `logLevel`), and audit/redacted log viewing. Keep destructive
    actions graceful by default: Drain stops new joins and rounds and closes
    after settlement; Kick releases uncommitted seats immediately or marks
    active-wager seats to finish via auto-stand; Emergency Force-Close voids the
    round, atomically refunds active stakes via ledger deltas, and requires
    explicit typed destructive confirmation. (M12, `D19`, `AD8`–`AD11`, `AD14`,
    `AD15`.)
39. **Server-side MP debug cheats.** **Decided (2026-12-20):** Allow shoe
    rigging, unmasked hole-card peek, and phase timer skip strictly in
    non-production (`NODE_ENV !== "production"` with `ALLOW_MP_DEBUG_CHEATS=true`).
    Refuse to boot if `ALLOW_MP_DEBUG_CHEATS=true` is set with
    `NODE_ENV=production`. (M12, `D19`, `AD6`, `AD12`, `AD15`.)
40. **Unified Client Debug workbench upgrades.** **Decided (2026-12-20):** Make
    `DebugManager` mode-aware in Online mode (live `OnlineClient` snapshot, WS
    state/RTT/`seq`, protocol event log, Babylon Inspector, `animationTimeScale`).
    Include a visual Card & Hand Builder with quick presets (Natural BJ, Split
    Aces, Split 8s, Soft 17, Dealer BJ, Four-Hand Split), a Visuals/Perf tab
    (`animationTimeScale` slider, Inspector, `TableStatusDisplay` 7-tone/burst
    tester, 6/7-seat preview auto-hiding the welcome sign, FPS/material count),
    live `RulesConfig` and deck-count (1–8) overrides, and a Persistence & Save
    Inspector. (M12, `AD2`–`AD5`.)
41. **What an operator Kick does to the guest's client.** **Decided (2026-12-20):**
    The browser client reconnects after any close, and the server seats whoever
    arrives, so a released guest would be back within seconds. Kick therefore
    sends `seat_released`. Once the seat is released, the client stops
    reconnecting, says an operator removed the player, and returns to solo. The
    guest may rejoin at once, and the server keeps no ban state. Drain and
    Emergency Force-Close send no such message, so their players reconnect to
    another table. (M12, `AD8`, `AD19`, `AD13`, `AD14`.)
42. **Solo `RulesConfig` injection for the workbench.** **Decided (2026-12-20):**
    The solo game passes no `RulesConfig` today; every rule call uses its
    default. A prerequisite task injects one through `BlackjackGame`,
    `GameActions`, `SoloTableSession`, and `src/game/actions/` (`AD20`). The
    workbench applies an override by rebuilding the table, never writes it to
    the player's save, and draws the felt legend from the same config. (M12,
    `D3`, `Q40`, `AD20`, `AD4`.)
43. **Revoke Sessions for an anonymous guest.** **Decided (2026-12-20):** Keep it
    as "sign this guest out everywhere", for a leaked cookie or recovery code.
    The revoked browser's next connection creates a new guest with starting
    chips, and the old balance returns only through a recovery code. The
    confirmation says so. (M12, `Q38`, `AD10`, `AD15`.)
44. **Solo dealer play when every insured hand busts.** **Decided (2026-12-21):**
    Align solo play with online tables (`TableRoundFlow.dealerMustDraw`): when
    every player hand has busted and insurance is staked, reveal the hole card,
    settle insurance, and stop at two cards without drawing to 17+. Insurance
    depends only on the opening two-card hand. Update `SplitRound.test.ts` and
    `CONTEXT.md` in the same commit. (M6, `L14`.)
45. **New-guest session rate limiting and guest retention.** **Decided (2026-12-21):**
    Rate-limit new guest creation on `POST /api/session` per IP and globally
    while letting valid `dsb_session` cookies validate and renew without
    consuming the creation budget (`MP46`). Do not auto-delete `guests` rows in
    the background cleanup job, so a slow-returning guest or unredeemed recovery
    code never loses a record silently; operator inspection and pruning live in
    M12 Admin. (M11, `MP46`.)
46. **Keyboard-only playability and screen-reader status scope.** **Decided (2026-12-21):**
    Ship full keyboard playability across the welcome sign, betting panel, and
    round actions (including `Q` to leave during `Betting`) together with an
    off-screen `aria-live="polite"` status region mirroring table status and
    outcomes as part of v1.0 (`F-43`, `U15`). (M6, `U3`, `U15`.)
47. **How a new version reaches the server.** **Decided (2026-12-21):** GitHub
    builds and the operator pulls. After each merge to `main`, CI publishes one
    image holding the page and the service, so the two always speak the same
    protocol. The operator runs `update.sh` when ready. GitHub holds no key to
    the server, and nothing is compiled there. (M11, `Q33`, `MP34`.)
48. **Who merges pull requests from outside.** **Decided (2026-12-21):** Only the
    maintainer. Once the repository is public, anyone can open a pull request,
    and each merge to `main` publishes the image that servers install (`Q47`).
    Agents may still review those, and still merge the owner's own.
    (M6, `G11`.)
49. **Cloudflare in front of the playtest.** **Decided (2026-12-21):** Keep the
    proxy on, so the server's address stays out of DNS, with SSL/TLS on Full
    (strict). Apache restores each player's address and marks page files
    private, as [HOSTING](HOSTING.md#behind-cloudflare) describes. (M11, `Q33`,
    `MP34`.)
50. **Damn Simple Casino sequencing and repository strategy.** **Decided (2026-12-21):**
    Finish and tag standalone *Damn Simple Blackjack* `v1.0.0` (`M6`) and
    stabilize open multiplayer tables (`M11`) first, then evolve this repository
    in-place into *Damn Simple Casino* (`M13`–`M16`). Preserves CI, Docker/hosting
    infrastructure, git history, and `D6` `localStorage` compatibility (`D20`,
    `CS1`–`CS6`). `Q104` changed the order on 2026-12-24. Resolve `X12` in favor of a non-destructive modal Settings
    overlay so opening Settings never tears down the persistent 3D casino floor.
51. **Casino boot entry and Quick-Jump Floor Map.** **Decided (2026-12-21):**
    Spawn players inside the 3D Casino Entrance facing the Concierge Rotunda and
    main concourse, paired with a persistent top-bar `Floor Map / Quick Play`
    jump drawer and `?game=<id>` URL deep links so 3D exploration is the
    signature experience while one-click table access and keyboard accessibility
    stay effortless (`D21`, `CS8`, `CS9`).
52. **3D floor camera perspective and navigation.** **Decided (2026-12-21):**
    Use a first-person eye-level `UniversalCamera` walk (click/tap-to-walk on the
    carpet, `WASD`/Arrows, drag-to-look, no local body mesh) backed by pure
    Node-tested 2D analytical collision and trigger zones (no WASM physics
    engine). Sitting down smoothly glides the camera into that station's optimal
    table or cabinet camera, respecting `prefers-reduced-motion` (`D21`, `CS7`,
    `CS8`).
53. **Casino floor spatial layout.** **Decided (2026-12-21):**
    Organize the 3D floor as a central **Concierge Rotunda** surrounded by
    modular procedural Googie wings (**Card Pit**, **Slots Alley**,
    **Dice & Wheel Lounge**, **Poker Room**) inside one seamless Babylon scene,
    keeping walking distances short and bounding mobile draw calls via inactive
    station LOD shells (`D21`, `CS4`, `CS7`, `CS8`).
54. **Online multiplayer presence on the 3D floor.** **Decided (2026-12-21):**
    Provide a real-time shared floor lobby showing other online players walking
    the concourse and sitting at stations alongside live table/machine occupancy
    and activity indicators, connecting to a station's authoritative `TableActor`
    upon Sit Down (`D22`, `CS11`, `CS12`).
55. **Online floor avatar representation, moderation safety, and sharding.** **Decided (2026-12-21):**
    Render remote players on the floor as non-blocking pass-through procedural
    Googie pawn/silhouette avatars with deterministic color and motif emblems
    and optional preset emote bubbles (wave, cheers, lucky star), with zero
    free-text names or chat (preserving `Q23` moderation safety). Shard floor
    presence into capped rooms (~24–32 players) synced via ~4–5 Hz quantized
    waypoints and client interpolation (`D22`, `CS11`, `CS12`).
56. **Initial Casino Floor game roster and flagship expansion waves.** **Decided (2026-12-21):**
    Launch the initial playable 3D Casino Floor (`M13` + `M14`) with **Blackjack**,
    **Googie Slots** (3-reel classic and 5-reel video), **Punto Banco / Baccarat**,
    and **Sic Bo / Cho-Han Dice** alongside the Concierge Register and shared
    online lobby—validating shoe cards, multi-zone felt, reel cabinets, and
    deterministic 3D dice first. Follow with **6-Max No-Limit Texas Hold'em**
    (`M15`), then **Jacks or Better Video Poker**, **European & American Roulette**,
    and **Craps** (`M16`), keeping `CasinoStationSession` extensible for future
    international card and tile games (`D24`, `CS13`–`CS26`). See `Q104` for the
    revised launch roster and `Q121` for the dice order.
57. **Concierge / Cashier Register free-chip rules and seat protection.** **Decided (2026-12-21):**
    Grant a free top-up back to `1,000` chips (`DEFAULT_FUNDS`) whenever total
    equity (wallet plus live table stakes/stacks) is below `100` chips (or
    anytime below `1,000` chips in Solo). Keep Solo grants instant with zero
    cooldown. Enforce a 2-minute anti-spam cooldown online, write an audited
    `concierge_grant` row in `ledger_entries`, and protect seated online players
    via an in-seat table Chip Runner action or a 60-second `reserved` seat hold
    while visiting the Cashier (`Directive 3`, `D23`, `CS10`).
58. **Cross-casino currency precision.** **Decided (2026-12-21):**
    Upgrade shared chip/wallet arithmetic and SQLite balances/ledger entries
    from half-chips (`2` minor units per chip) to exact **integer cents** (`100`
    minor units per chip) in `M13` so 3:2 Blackjack payouts, 5% Baccarat Banker
    commissions (`19:20`), and multi-way poker pot splits never truncate or lose
    precision (`D20`, `CS1`). Bets stay whole chips. The solo balance keeps its
    old key, written in chips, so there is never a second copy to disagree with
    it and an older version still reads it (`D6`).
59. **Texas Hold'em format and timeout forgiveness.** **Decided (2026-12-21):**
    Run 6-Max No-Limit Cash Tables (`$5`/`$10` blinds, variable buy-in from the
    shared casino wallet, table stakes, multi-way side pots) with seeded Solo AI
    bot personas offline and drop-in/drop-out online seats. Deliver hole cards
    strictly inside each owner's `PrivatePlayerState` (`D15`). On turn timeout or
    disconnect, auto-Check when `toCall === 0` and auto-Fold when facing a bet
    while holding the player's seat and remaining stack across the reconnect
    grace window (`Directive 3`, `D24`, `CS19`–`CS23`).
60. **Casino work before the v1.0 tag.** **Decided (2026-12-22):** Casino work
    starts now and lands on `main` in small pull requests. Players keep getting
    today's Blackjack until the floor is ready to switch on, so `v1.0.0` can still
    be tagged from `main` at any time. This relaxes the order in `Q50`; the rest of
    `Q50` stands. (M13, `D20`.)
61. **Order of the first casino tasks.** **Decided (2026-12-22):** Foundation
    first: `T6`, `T8`, `L13`, `K7`, then `CS1`. `CS6` then moves ahead of `CS4`,
    because its boundary tests can scan folders before a station session exists.
    That opens `CS7`, `CS13`, `CS17` and `CS19`, which tests can prove without a
    screen. (M13, M14, M15.)
62. **Slots return to player.** **Decided (2026-12-22):** Each slot machine pays
    back 94–96% of all bets over time. Tests enforce the band. (M14, `CS13`.)
63. **Cho-Han house commission.** **Decided (2026-12-22):** The house keeps 5% of
    winnings by default, so a win pays `19:20`, the same as a Baccarat Banker win.
    (M14, `CS17`.)
64. **Poker buy-in.** **Decided (2026-12-22):** A player brings `$200` to `$1,000`
    to a `$5`/`$10` table, which is 20 to 100 big blinds. A new player can buy in
    for their whole starting balance. (M15, `CS20`.)
65. **Walking round obstacles.** **Decided (2026-12-22):** A click beyond a table or
    wall walks the player round it and through doorways, instead of stopping at it.
    (M13, `CS27`, before `CS8`.)
66. **Next work after the first casino rules.** **Decided (2026-12-22):** Do the
    interface tasks the 3D floor waits on: `U14`, `U15`, `U17` (with the tasks they
    depend on), `X12` and `K5`. They also improve today's Blackjack, so players may
    notice them. `CS20` and `CS21` come later. (M13, `D21`.)
67. **Room for more settings.** **Decided (2026-12-22):** Settings has tabs:
    Display, Game and, when a multiplayer service is configured, Online. Each tab
    must fit a landscape phone at X-Large, which the single page did not. Sound
    (`X6`) and the house rules (`U7`) become tabs. (`X12`.)
68. **An online turn while Settings is open.** **Decided (2026-12-22):** Settings
    shows the table's message and countdown above its panel and stays open until
    the player closes it. (`X12`.)
69. **Games for everyone.** **Decided (2026-12-22):** The floor grows past the
    `Q56` roster with Dragon Tiger, Fan-Tan, Fish-Prawn-Crab, Pai Gow tiles, French
    Roulette, Boule, Trente et Quarante, Chemin de Fer, Pai Gow Poker, a
    three-card poker game, Big Six, Keno, Andar Bahar, Teen Patti, Crown and
    Anchor, Two-up and pachinko. A social games room adds pool, snooker, carrom
    and crokinole. Mahjong comes last of all. We confirmed that Macau licenses
    [Fan-Tan and mahjong](https://chambers.com/practice-guides/guides/gaming-law-2026/macau-sar-china/law-and-practice),
    but could not read its full list. The other Macau picks come from general
    knowledge, so check each one's rules in its task. (M17–M20.)
70. **Rooms for the new games.** **Decided (2026-12-22):** New games stand in
    regional rooms with their own character. The rooms in `Q53` keep the classics.
    (M17.) `Q169` changed this.
71. **Order of the new games.** **Decided (2026-12-22):** They follow the games
    in M14–M16. First come those that reuse cards, dice and wheels, from every
    region, then the ones that need something new. (M17, M18.)
72. **Chips in the social games room.** **Decided (2026-12-22):** Matches are free,
    and two players may agree on a friendly stake. (M19, `CS48`.)
73. **How balls and discs move.** **Decided (2026-12-22):** Our own small
    simulator, not a physics engine. (`D25`, `CS43`.)
74. **Rules for friendly stakes.** **Open, needed before `CS48`:** What happens to
    the stake when a player leaves or never reconnects? Is there a limit, so that
    losing on purpose cannot move a whole balance to someone else, or multiply
    free Concierge chips? Can a solo player bet against the computer?
75. **Odds on the poor-value games.** **Open, needed before `CS32`, `CS37` and
    `CS42`:** Real Boule keeps about 11% of bets, Big Six about 11–24% and Keno
    about 25–29%. Keep them true to life, or make them kinder and say so?
76. **Mahjong rule set.** **Open, needed before `CS49`:** Hong Kong, Japanese
    Riichi, or another?
77. **Dropping during your own turn.** **Decided (2026-12-22):** An online player
    whose connection drops or who reloads during their turn gets up to 30 seconds
    to come back, once a turn. The others wait, but nobody can stall by dropping
    again. (Directive 3.)
78. **Seeing the floor before it opens.** **Decided (2026-12-22):** `?floor=1`
    opens it on the local dev server only, and no floor code goes into a
    production build until the maintainer opens the floor. `CS67` opened it, so the
    link is gone. (`CS8`.)
79. **Size of `CS8`.** **Decided (2026-12-22):** Three pull requests: the room,
    then walking, then docking into Blackjack and standing up. (`CS8`.)
80. **Which map editor.** **Decided (2026-12-22):** One built into the game, on the
    local dev server only, instead of Tiled, Blender or the Babylon.js Editor.
    Blender is for making single models. (`D26`, M21.)
81. **What the editor changes.** **Decided (2026-12-22):** Rooms, doors and tables;
    colours and lights; decorations; imported 3D models; sounds and music; signs
    and words; table settings; and things that move or react. The maintainer wants
    it as easy to extend as possible. (`D26`, `CS54`–`CS62`.)
82. **Shape of the world.** **Decided (2026-12-22):** Rooms of any shape, round and
    outdoor ones too, all on one level. No stairs or balconies for now. (`CS51`.)
83. **Who edits.** **Decided (2026-12-22):** Only the maintainer. Maps are still
    checked strictly when read, so opening the editor to others later would not
    mean starting again. (`CS50`, `CS52`.)
84. **How a changed map reaches players.** **Decided (2026-12-22):** With a game
    update, through the usual tests and review. No live publishing. (`CS53`.)
85. **When to build the editor.** **Decided (2026-12-22):** Its basics come right
    after sitting down works, and before `CS9`. The rest follows in separate
    steps. (`CS50`–`CS55`, then `CS56`–`CS63`.)
86. **How the editor looks.** **Decided (2026-12-22):** A plan from above beside the
    real 3D casino. Things can be dragged in either. (`CS53`.)
87. **Imported models, music and sounds.** **Decided (2026-12-22):** Each file needs
    a recorded source and licence, and must be small enough for phones. (`CS59`.)
88. **Seasons and events.** **Decided (2026-12-22):** One casino for now. The map
    file leaves room for a season to change looks, props and music without copying
    the map. (`CS50`, `CS63`.)
89. **People who work in the casino.** **Decided (2026-12-29):** Dealers, bartenders and a
    cashier stand at their posts, as mannequins in a waistcoat. Dealers move the cards and
    chips at the table that somebody plays at. For guests, see `Q190`–`Q192`. (`CS116`.)
90. **When a season shows.** **Open, needed before `CS63`:** By date for everyone,
    by a switch the maintainer sets, or by the player's choice?
91. **Tapping a table on the floor.** **Decided (2026-12-22):** The player walks
    over, and a card with a **Sit Down** button appears at the table. Enter presses
    it too, and the same card shows to a player who walks up by keyboard. (`CS8`.)
92. **What sitting down opens.** **Decided (2026-12-22):** Betting, with no welcome
    sign. When online play is set up, the card has a second button, **Join Open
    Table**. Leaving stands the player up beside the table. (`CS8`.)
93. **Wallpaper designs.** **Decided (2026-12-23):** Each room picks one of four:
    starbursts, diamonds, stripes or plain. (`CS55`.)
94. **Ceiling colours.** **Decided (2026-12-23):** Two for each room, the ceiling and
    its starbursts. The casino's six rooms get a ceiling to match their own theme
    instead of the one they shared. (`CS55`.)
95. **Colour schemes.** **Decided (2026-12-23):** The editor offers ready-made ones,
    one from each room's theme, instead of working colours out by rule. A scheme sets
    every colour of a room, and each can still be changed. (`CS55`.)
96. **Warning about signs.** **Decided (2026-12-23):** Warn when a room's neon has less
    than 3:1 contrast with the board behind it, because the sign then looks unlit. The
    words stay readable, so it is only worth a look. (`CS55`.)
97. **Where the floor map takes a player.** **Decided (2026-12-23):** Straight into
    the seat of a table that can be played, ready to bet. With online play set up, a
    second button joins the open table there. Anywhere else, such as the Concierge,
    they stand in front of it. (`CS9`.)
98. **Floor map while seated.** **Decided (2026-12-23):** It opens between hands too.
    During a hand it waits, so that a wrong click never costs a bet. Online, the player's
    own hand covers the button's place until betting opens again, so only `M` opens the
    map then. (`CS9`.)
99. **Games that are not ready.** **Decided (2026-12-23):** The floor map lists them as
    "Opening soon", and takes the player in front of them. (`CS9`.)
100. **Badges on the floor map.** **Decided (2026-12-23):** Add each once it is real:
    the number of players seated with `CS11`, and the smallest bet with `CS58`.
    `CS9` ships without them.
101. **Splitting Aces again.** **Decided (2026-12-24):** `ALLOW_RESPLIT_ACES` changed no
    round, because split Aces stood before the player could split them. When it is on,
    a split Ace that draws another Ace now waits, and the player may split it or stand,
    but not hit or double. Solo only; online tables still stand. It stays off by
    default. (`D3`, `AD20`.)
102. **An unmatched poker bet from a player who folds.** **Decided (2026-12-24):** It
    goes back to that player. If one player is all-in for `$3` and another bets `$9`
    and leaves, the extra `$6` was never at stake, because nobody could match it.
    `PotManager` already works this way. (M15, `T12`, `CS20`.)
103. **When to share the online table code.** **Decided (2026-12-24):** Just before the
    first new game with several seats, Baccarat or Craps (`Q121`), so that a second real game
    shapes the split. Slots do not need it. (M14, `CS64`.)
104. **Games in v1.0.** **Decided (2026-12-24):** Slots and Baccarat join Blackjack.
    Dice, Texas Hold'em and the Concierge's free chips come later, and show "Coming
    Soon". Until then, Reset Funds in Settings refills a solo wallet. This replaces the
    order in `D20` and `Q50`. (M6, `CS14`–`CS16`.)
105. **Solo and online in one game.** **Decided (2026-12-24, the maintainer took the
    recommendation as open):** Each new game has one engine with no browser or server
    code. Solo runs it in the page, and an online table runs the same one on the
    server, so rules and payouts are written once. `v1.0` has the new games solo, and
    online play follows without changing the engine. Blackjack keeps its two engines
    until `X13` has an answer, because joining them could break saved games. On
    2026-12-26 the maintainer added that a new game should get both without much extra
    work. So `CS26` builds what every game with shared bets needs once, for Baccarat,
    Sic Bo and Cho-Han to use. (M14, `CS14`, `CS16`, `CS18`, `CS26`, `CS64`–`CS66`.)
106. **The first thing a v1.0 player sees.** **Decided (2026-12-24):** The casino
    entrance, as in `Q51`. The floor opens once slots and Baccarat can be played.
    (`CS67`.)
107. **A sign for every game.** **Decided (2026-12-24):** The card a player sees at
    each station looks like a national historic marker in our Googie style, and says
    in a few lines what the game is. A game that can be played has **Sit Down** and
    **Rules**. For one that cannot, Sit Down is replaced by **Coming Soon**, drawn like
    a construction barrier, and Rules stays. "Coming Soon" also replaces the "Opening
    soon" of `Q99`.
    (`CS68`, `U7`.)
108. **What the slot machines are called.** **Decided (2026-12-24):** The three-reel
    machine is **Lucky Atom** and the five-reel one is **Starlight**. No reel has a 7,
    and the atom and the starburst are already on them. (`CS14`.)
109. **How a slot machine spins.** **Decided (2026-12-24):** One press is one spin.
    Pressing again while the reels turn stops them early. There is no autoplay.
    (`CS14`.)
110. **What a slots player sees.** **Decided (2026-12-24):** The camera moves in on the
    real cabinet, so the reels are large, but a good part of its frame stays in view.
    The whole machine need not be. The frame is there for its looks, and might one day
    carry art of its own, such as for games that players make, so the marquee and the
    side panels are drawn apart from the reels. Stake, Spin and Rules are ordinary
    buttons, big enough for a phone. (`CS14`.)
111. **How a Baccarat player sees the table.** **Decided (2026-12-25):** Straight down,
    as in solo Blackjack, so the betting spots and cards are as large as they can be.
    (`CS16`.)
112. **How chips get onto a table with many betting spots.** **Decided (2026-12-25):**
    Pick a chip from a row under the table, then tap a spot for each chip to add. Hold
    or right-click a spot to take one back. Blackjack, with its one spot, keeps its
    panel. (`CS15`, `CS16`, `CS18`.)
113. **Who turns the cards in Baccarat.** **Decided (2026-12-25):** The dealer, one at a
    time, with a short wait before a third card. A press speeds it up, as on the slot
    machines. (`CS16`.)
114. **Which record of past rounds Baccarat shows.** **Decided (2026-12-25):** The bead
    plate: one coloured dot for each round, marked P, B or T, filled down each column.
    (`CS16`.)
115. **What v1.0 is called.** **Decided (2026-12-25):** "Damn Simple Casino" in the
    browser tab, the installed app and the readme, with a new icon: a starburst sign in
    the floor's style. Saved games, the web address and the repository keep their names,
    so nobody loses a hand or a link. (`CS67`.)
116. **How players reach the regional rooms.** **Decided (2026-12-25):** By elevator. The
    small room at the entrance becomes one, and each culture has a floor of the building.
    This replaces the doorways from today's rooms in `Q70`. It comes after the dice games,
    which `Q145` changed. (M17, `CS70`.) `Q166` replaced the floors for each culture.
117. **Where the casual games go.** **Decided (2026-12-25):** On a floor of their own, not
    split by culture. Pool, snooker, darts, carrom, crokinole and similar games are free
    matches against a person or the computer, and share their controls. Culture shows in
    corners of that floor, such as a British pub, a carrom lounge and a crokinole cabin.
    Each game has the same sign as the casino games, with a short description (`Q107`).
    (M19, `CS45`.) `Q171` changed the rooms.
118. **Which floors the building has.** **Decided (2026-12-28):** Six: the main casino, Casual
    Games, Macau, Europe, India, and Britain and Australia. The pachinko parlour stays on
    the main floor. The elevator shows all six from the start, with Coming Soon on those
    that have nothing to play yet. (M17, M19, `CS70`.) `Q166` replaced this with two.
119. **Private tables.** **Decided (2026-12-25):** One **Play Online** button opens a card
    to join an open table, start a new one, or enter a code. A new table can be made
    private, which is off by default. A private table is joined only with its code, which
    players pass on outside the game. Whoever starts it also chooses whether the other
    players at the table see the code. It is planned for later, not next. (M11, `MP48`.)
120. **Sharing a private table's code.** **Decided (2026-12-25):** "Share code with other
    players at table" is off by default, so only the player who started the table sees the
    code. If that player leaves, everyone at the table sees it. (M11, `MP48`.)
121. **First playable dice game.** **Decided (2026-12-25):** Craps ships after
    `v1.0` and before Sic Bo and Cho-Han. Its first release includes solo and multi-seat
    online play together, with the shared server work and reconnect support. This
    changes the dice order in `Q56` and keeps the launch roster in `Q104`. The exact
    release number is open. (M16, M14, `CS26`, `CS18`, `CS64`.)
122. **What comes after the Concierge.** **Decided (2026-12-26):** The road to Craps:
    `CS11`, `CS64`, then `CS26`. It goes ahead of the remaining `v1.0` tasks. The
    Concierge goes up as a draft pull request on top of `CS67`, which is not live yet.
    (M13, M16, `Q121`.)
123. **When the floor goes online.** **Decided (2026-12-26):** On arrival. Where the site
    has a multiplayer service, the floor connects by itself as soon as it opens, so seat
    counts and other players are there from the start. If the service is full or out of
    reach, the floor works alone and says nothing. A site without a service still makes
    no requests. (M13, `CS11`, `D14`.)
124. **What an online table on the floor stands for.** **Decided (2026-12-26):** One real
    table. Each table in a player's lobby room is one server table, so the seat count is
    true and players sit with the people they see there. When it is full, the game
    offers another table. (M13, `CS11`, `CS64`, `CS26`.)
125. **A slow or dropped shooter in Craps.** **Decided (2026-12-26):** The dice are thrown
    for them after about 10 seconds. A throw is pure chance, so they lose nothing: their
    bets stay, and they are still the shooter when they return. The others do not wait.
    (Directive 3, M16, `CS72`.)
126. **Dropping for longer with bets in play.** **Decided (2026-12-26):** The bets play on,
    wins are paid, and the seat stays theirs until the last bet is decided. On a full
    table a new player may wait longer for that seat. (Directive 3, M16, `CS72`.)
127. **Leaving Craps with bets in play.** **Decided (2026-12-26):** After a warning, bets
    that may be taken down come back, and the rest play on with wins paid. At a solo
    table all bets are saved and wait for the player. (M16, `CS72`, `CS73`, `CS26`.)
128. **Bets and Odds in Craps.** **Decided (2026-12-26):** All the planned bets: Pass,
    Don't Pass, Come, Don't Come, Odds, Place, Field, Any Craps and Any Seven. No
    Hardways. Odds go up to 3, 4 or 5 times the bet, depending on the number. The
    planner chose three details the maintainer may change: a 12 pays 3:1 in the Field, the
    smallest bet is 5 chips, and winnings are rounded down to the cent. The Field and the
    limit on Odds are standard rules that players can change (`D27`). (M16, `CS71`.)
129. **How a Craps player sees the table.** **Decided (2026-12-26):** From above while
    betting, as in Baccarat. The camera leans in to follow the throw, then goes back.
    (`CS73`.) **Changed (2026-12-29) by `Q180`:** with their own eyes, or from above if they choose.
130. **Tossing the dice.** **Decided (2026-12-26):** Players throw the dice themselves in
    every dice game: press and hold them, move to shake, then flick and let go. It is the
    same with a mouse and a finger. Letting go without a flick puts them back. The hand
    decides how the dice fly and never what they show, so nobody can learn a winning
    throw (`D24`). (`CS73`, `CS18`.)
131. **Rolling without the gesture.** **Decided (2026-12-26):** A small Roll button and a
    key also throw the dice, for anyone who cannot or does not want to toss. (`CS73`.)
132. **Size of `CS26`.** **Decided (2026-12-26):** Four steps: the rules and the base for
    shared bets, the server, the 3D table, then online play and opening it. The casino
    (`CS67`) stays on hold meanwhile, so these are branches without pull requests, as with
    `CS64`. The maintainer ended the hold on 2026-12-28. (`CS71`–`CS73`, `CS26`.)
133. **What others see of a toss.** **Decided (2026-12-26):** The dice rattle while the
    shooter holds them, and then fly with the shooter's own direction and strength.
    (`CS72`, `CS26`.)
134. **Who shakes in online Sic Bo and Cho-Han.** **Decided (2026-12-26):** The players, in
    turns. It is done for a slow or dropped player, as in Craps. (`CS18`.)
135. **Time to bet between rolls.** **Decided (2026-12-26, by the planner; change it once
    people have played):** 15 seconds, as in Blackjack, and less once everyone connected
    presses Ready. (`CS72`.)
136. **How freely players can change rules.** **Decided (2026-12-27):** They pick a named
    version, or change single rules among choices that real casinos or players use. No
    free numbers. (`D27`, `CS71`, `CS73`.)
137. **Who sets the rules online.** **Decided (2026-12-27):** Whoever starts a new table,
    and everyone sees the rules before sitting down. The tables on the casino floor keep
    the standard rules. (`CS76`, `MP48`.)
138. **When players can choose rules.** **Decided (2026-12-27):** Craps has changeable
    rules from its first step and gets the first picker. Blackjack and Baccarat follow
    right after. (`CS71`, `CS73`, `CS74`.)
139. **Whose versions come first.** **Decided (2026-12-27):** The United States, Europe and
    Britain, Macau and Asia, Australia, India and Pakistan, each for the games played
    there. (`CS75`, `CS18`, `CS35`.)
140. **Private tables move up.** **Decided (2026-12-27):** `MP48` comes after the rules
    pickers and before Sic Bo and Cho-Han, because choosing rules online needs it. The
    elevator follows the dice games. This replaces "planned for later" in `Q119`. (M11,
    `MP48`, `CS76`, `CS18`, `CS70`.)
141. **More games from India and Pakistan.** **Decided (2026-12-27):** House versions of Teen
    Patti, such as Muflis, AK47 and Joker. No other new games for now. (M17, `CS35`.)
142. **The missing games come first.** **Decided (2026-12-28):** After online Craps, Sic Bo
    and Cho-Han (`CS18`), then Texas Hold'em (`CS20`–`CS23`), so that every table on the
    floor can be played sooner. The rules of Blackjack and Baccarat (`CS74`, `CS75`),
    private tables (`MP48`) and choosing rules online (`CS76`) follow. This replaces the
    order in `Q140`. New games still list their rules from the start (`D27`). Solo Craps
    stays closed until it opens together with online play, as in `Q121`. (M15, M16, `CS26`.)
143. **Whose games others can see.** **Decided (2026-12-28):** Every game's. People on the
    casino floor see real play as they walk past: reels spinning and what they win, cards
    on the tables, dice in flight. Hidden cards stay hidden and balances private. It is a
    standard part of every game. (`D28`, M13, `CS77`.)
144. **When slots and Baccarat go online.** **Decided (2026-12-28):** Right after Craps and
    ahead of the missing games in `Q142`, together with watching others play. It proves the
    standard way of adding online play on games that already work. (`D28`, `CS65`, `CS66`,
    `CS77`.)
145. **The casual games go first.** **Decided (2026-12-28):** Ahead of the casino games in
    `Q142` and `Q144`, which keep their order and follow. First the simulator, the elevator
    and matches, then darts, pool, snooker, carrom and crokinole. This also changes `Q71`
    and `Q116`. (M19, `CS43`, `CS70`, `CS45`–`CS47`, `CS78`, `CS79`.)
146. **First casual game.** **Decided (2026-12-28):** Darts, then pool. Darts needs no ball
    physics, so it proves matches, turns and the computer player first. (M19, `CS78`, `CS46`.)
147. **Throwing a dart.** **Decided (2026-12-28):** Hold it, aim, flick and let go. A button or
    a key throws at a sight that drifts, so that timing is the skill. The throw decides
    where the dart lands, unlike the dice in `Q130`. (M19, `CS78`.)
148. **Taking a shot with a cue.** **Decided (2026-12-28):** Drag to aim, with a short guide
    line, then pull the cue back on a power bar and let go. Buttons and keys do the same.
    (M19, `CS46`.)
149. **Which pool rules come first.** **Decided (2026-12-28):** Three at once: American
    eight-ball under world rules, which is the standard, British blackball and nine-ball.
    (`D27`, M19, `CS46`.)
150. **More casual games.** **Decided (2026-12-28):** Table shuffleboard, shove ha'penny,
    backgammon, dominoes, chess, draughts, air hockey, shut the box, liar's dice, cribbage,
    gin rummy, hearts, spades, bar billiards, three-cushion billiards, skee-ball, cornhole,
    ring the bull, mini golf, mancala, nine men's morris, Go, xiangqi, shogi and pachisi.
    They come after carrom and crokinole. The maintainer turned down foosball, table tennis,
    pinball and bowling. (M19, `CS80`–`CS92`.) Bowling is back since `Q171`.
151. **Air hockey online.** **Open, needed before `CS92`:** Both players move together, so a
    slow connection is felt right away. Is it played online with some delay, or only against
    the computer?

152. **A player who drops out of a match.** **Decided (2026-12-28):** The match waits two
    minutes and the others see the time. Then they choose: keep waiting, let the computer
    play on, or end the match with no loser. Whoever dropped out can take over again as long
    as the match runs. A match that everyone has left ends after ten minutes. (M19, `CS45`.)
153. **Slow turns in a match.** **Decided (2026-12-28):** Each game gives a generous time for a
    turn. When it runs out the computer takes that one turn, and after three in a row the
    others get the same choices as in `Q152`. (M19, `CS45`.)
154. **Nobody to play with online.** **Decided (2026-12-28):** Wait for a person, or give the
    seat to the computer, easy or hard. It can also fill seats that are left over in a game
    for more than two. Someone who leaves a match of three or four hands their seat to the
    computer. (M19, `CS45`.)
155. **Who chooses the rules of an online match.** **Decided (2026-12-28):** The first player to
    sit down, while the match waits to begin. Everyone sees them, and it begins once all have
    pressed Ready. (`D27`, M19, `CS45`.)
156. **The rooms of the casual floor.** **Decided (2026-12-28):** A British pub (darts, snooker,
    bar billiards), an American pool hall (pool, shuffleboard, skee-ball), a carrom lounge
    (carrom, pachisi), a crokinole cabin (crokinole, cribbage), a tea house (Go, xiangqi,
    shogi) and a garden (mini golf, cornhole). Each room, here and in the casino, takes the
    look of its region: American rooms are Googie and mid-century, and the others have their
    own carpets, panelling, ceilings and signs. (M19, `CS45`.) `Q171` changed the rooms.
157. **Details of the first three games.** **Planner's choice (2026-12-28), to change on
    request:** In pool only the last ball is called, nine-ball has no push-out, and an illegal
    break in eight-ball has the other player break. In darts the hand sways, and a dart lands
    about 4 mm off. Crokinole follows the National Crokinole Association's singles, for two
    players, and the finger sways too, because a steady one would sink every disc. (M19,
    `CS46`, `CS47`, `CS78`.)
158. **Playing pool from the ground.** **Decided (2026-12-29):** Players walk round the table and
    shoot from where they stand, in first person, with a switch to third person. The view from
    above stays for studying the balls, but nobody shoots from it. This changes the "fixed
    overhead" view of `Q16` for games with a cue. (M19, `CS94`.)
159. **Aiming from where you stand.** **Decided (2026-12-29):** Near the table and looking at the
    cue ball, a player lays the cue on the table. Leaning in allows about 20 degrees to either
    side, and anything more means standing up and walking. A rest comes out by itself when the
    cue ball is too far away. (M19, `CS94`.)
160. **The stroke.** **Decided (2026-12-29):** Hold, pull back and push through. The speed of the
    push is the power, and the aim stays locked. Keys and buttons still shoot with a set power.
    This replaces letting go of the power bar in `Q148`, for games with a cue. (M19, `CS94`.)
161. **Aiming help.** **Decided (2026-12-29):** A table rule that is the same for both players:
    full, short or none. Short is the standard. (`D27`, M19, `CS94`.)
162. **Seeing the other player.** **Decided (2026-12-29):** Online, everyone at the table sees the
    others walk, lean in, aim and pull back as it happens. A slow connection spoils only the
    picture, never the shot. (M19, `CS94`.)
163. **What players look like.** **Decided (2026-12-29):** Smooth, faceless, jointed mannequins in
    one colour each. They replace the pawns of `D22` and `Q55`, which cannot lean over a table,
    and later stand for the other players on the floor. (M13, M19, `CS94`, `CS12`.)
164. **Which games are played from the ground.** **Decided (2026-12-29):** Games with a cue: pool
    now, then snooker and billiards. Darts and crokinole stay as they are. (M19, `CS94`, `CS79`,
    `CS86`.)
165. **Walking on a phone.** **Decided (2026-12-29):** Tap a place to walk there, drag to look, and
    hold one of two buttons to circle the table while facing the cue ball. (M19, `CS94`.)
166. **How many floors.** **Decided (2026-12-29):** Two: one large casino floor where the cultures
    mix, and The Alley for casual games. The floors for Macau, Europe, India, and Britain and
    Australia go. (`D29`, M22, `CS97`.)
167. **How games are grouped.** **Planner's choice (2026-12-29), to change on request:** The
    maintainer asked for groups by type and left the types open. In the casino: cards, dice and
    coins, wheels and draws, machines, and poker. Each game's hall is listed in `M22`.
    (`D29`, `CS28`.)
168. **Shape of the casino floor.** **Decided (2026-12-29):** Large halls joined by wide archways
    round the Concierge, not one open hall. Less is drawn at once, which leaves room for
    detail. (M22, `CS28`.)
169. **How cultures mix.** **Decided (2026-12-29):** Each hall has small themed nooks side by side,
    each with the look of its region. (`D29`, M22, `CS95`.)
170. **How the finer look is made.** **Decided (2026-12-29):** In code for now. Later we make our
    own models in Blender, perhaps through its connection to AI tools (MCP). Bought or ready-made
    models are not planned. (M22, `CS96`, `CS99`, `CS101`.)
171. **The Alley.** **Decided (2026-12-29):** A main hall with lanes, skee-ball and pool, and rooms
    by type off it: a pub, a board game room, a room for discs and cards, and the garden. The tea
    house, the cabin and the carrom lounge become nooks. Bowling comes later, which changes
    `Q150`. (M19, M22, `CS97`, `CS100`.)
172. **Games that are not built yet.** **Decided (2026-12-29):** Every planned game has its table on
    the floor from the start, with a Coming Soon sign. (M22, `CS97`, `CS28`.)
173. **When the overhaul happens.** **Decided (2026-12-29):** Next, once the maintainer has played
    the new pool. The Alley first, then the casino floor, then games again in the order of
    `Q145`, so that each new game is placed only once. (M22.)
174. **Where mahjong goes.** **Decided (2026-12-29):** In The Alley's board game room, as a free
    match. Pachinko stays in the casino, among the machines. (M20, M22, `CS49`.)
175. **How much space a game gets.** **Planner's choice (2026-12-29), to change on request:** At
    least 3 m for the main ways through a hall, 2 m free behind the seats of a table, 1.6 m round a
    table played with a cue, and 4.5 m to run up to a bowling lane. A hall also keeps a clear view
    from its archway to its middle. (M22, `CS95`.)
176. **How bowling pins fall.** **Open, needed before `CS100`:** The simulator (`D25`) moves things
    on a flat surface, and pins tip over and fly. Do we work out which pins fall on the flat
    lane and show each fall as a prepared movement, or add a small 3D simulator? The first
    keeps the same result on every device and is far less work.
179. **Your own body.** **Decided (2026-12-29):** The player is always their mannequin, on the
    floor and at every game, as in pool: they look down and see their body and feet, and their own
    hands do what is done. (`CS105`, `CS106`.)
180. **What players see at tables that were shown from above.** **Decided (2026-12-29):** Their own
    eyes, seated or standing, with a From Above button for today's view. Phones may start with that
    one. It goes for Blackjack, Baccarat and Craps. (`CS106`, `CS109`.)
181. **The order of the work from the first playtest.** **Decided (2026-12-29):** Pool, the body on
    the floor, darts, the elevator, craps, then slots. It goes ahead of the overhaul's next step,
    which waits for the walk through The Alley anyway. (`CS103`–`CS111`.)
182. **The two slot machines.** **Decided (2026-12-29):** Both are analog: real wheels that spin with
    momentum, push buttons on the frame to change the bet, and a handle that the mannequin pulls.
    The rules are always readable on the frame, and lamps sparkle. A left click on a chip button
    adds to the bet and a right click takes from it, as in Blackjack. (`CS110`.)
183. **A third slot machine.** **Decided (2026-12-29):** All touch screen, with one real button that
    says Spin. It plays a five-reel game with wild symbols, free spins and big animated wins.
    (`CS111`.)
184. **Whether a harder pull changes the odds.** **Planner's choice (2026-12-29), to change on
    request:** No. The draw decides where the wheels stop, as before, and the pull only decides how
    fast and how long they turn. Otherwise the pay table would be untrue. (`CS110`.)
185. **Calling shots in pool.** **Decided (2026-12-29)** that players can choose it. **Planner's
    choice** for how, after the world rules: name the ball and the pocket of every shot but the
    break. A ball that goes down without being called stays down, and the turn passes. The usual
    game still calls only the last ball. (`CS103`.)
186. **Balls in the air.** **Decided (2026-12-29):** A player can raise the back of the cue and make
    the cue ball jump over another ball. **Planner's choice** for the rest, after the published
    rules: a ball that leaves the table is a foul, and in blackball so is a jump over a ball. The
    simulator (`D25`) stays ours and gains height; it does not become a physics engine. (`CS104`.)
187. **One pool table for every game.** **Decided (2026-12-29):** A table that nobody plays at is a
    plain one, and becomes the table of the game that its players choose. Tables of other lengths,
    and of other shapes, come later. (`CS103`, `CS112`.)
188. **How bodies move.** **Decided (2026-12-29):** Everybody has weight, everywhere: they gather
    speed and brake, lean into it, keep a foot where it stands until they take a step, and turn
    their hips after their eyes. Rockstar's games (the RAGE engine) are the model for how that
    looks. **Planner's choice** for how: only what is publicly known about them guides us, never
    their code, and all of it is ours (`src/scenes/figures/LivingBody.ts`). The way that a player
    looks round stays immediate. (`CS113`.)
189. **How a player on their feet is steered.** **Decided (2026-12-29):** As in the same games: moving
    the mouse looks round without a button held, and holding Shift runs. **Planner's choice** for the
    rest: a browser gives the mouse to a page only after a click or a key, and Escape takes it back, so
    the first step or click in the game starts it. A list of keys then stands in for the buttons on the screen. Dialogs and card tables free the cursor by themselves. A
    click acts on what is in the middle of the view. Seen from behind, the camera goes round the
    figure, which turns to where it walks. Touch and the keys work as before. (`CS114`.)
190. **How guests differ from players.** **Decided (2026-12-29):** Everybody has a name over their
    head. Guests that the computer runs have ordinary names in grey, and players have theirs in
    colour, so that nobody takes a guest for somebody online. Which colour is **open, needed before
    `CS115`**. (`CS115`, `CS118`.)
191. **Where a player's name comes from.** **Decided (2026-12-29):** The game offers names such as
    "Lucky Comet", and the player draws again until they like one. Nobody types a name, so none has
    to be checked. Usernames and logins come much later, and must be able to take the place of these
    names without a change to tables, saved seats or messages. (`CS115`.)
192. **What guests do.** **Decided (2026-12-29):** They walk about, sit at the bar, and play at any
    table or machine that nobody uses, also at those that are Coming Soon. When a player walks up,
    they finish and go. They never hold a seat, change odds or touch chips. **Planner's choice:** the
    floor map, seat counts and screen reader text leave them out, and they step out of a
    player's way. (`CS118`.)
193. **Bars.** **Decided (2026-12-29):** A player takes a stool and orders from a short menu, with
    and without alcohol. The mannequin holds the drink and sips it. It costs no chips and changes
    nothing in any game. **Planner's choice** for the places: a cocktail bar in the Concierge hall,
    the pub, a snack bar at the lanes, and tea in the tea house. (`CS98`, `CS29`, `CS117`.)
194. **When the floors come to life.** **Decided (2026-12-29):** With the overhaul (`M22`).
    Furniture, decorations and bars go into each floor as it is rebuilt. Names, staff and guests
    follow once The Alley is finished, before the casino floor. (`CS57`, `CS98`, `CS115`–`CS118`.)
195. **How busy it feels.** **Decided (2026-12-29):** Lively: about 10 to 15 guests in the hall that
    the player is in on a good computer, and fewer on a phone. A setting offers Empty, Quiet and
    Lively. Real players always count first toward what a device can draw. (`CS118`.)
196. **Keys at a station.** **Decided (2026-12-30):** `E` sits down, `Q` joins an open table and `F`
    shows the rules, and the buttons show their keys. `R` stays free on the floor until it starts a
    table with rules that the player sets. At a table `R` still shows the rules. (`MP48`, `CS76`.)
197. **More games before the overhaul.** **Decided (2026-12-30):** The missing casino games come
    first, alone and online: Sic Bo and Cho-Han, Video Poker, Roulette, then Texas Hold'em. The
    overhaul of both floors (`Q173`) follows them. This replaces the order in `Q144` and `Q145`.
    (`CS18`, `CS24`, `CS25`, `CS20`–`CS23`.)
198. **Signs over the doors.** **Decided (2026-12-30):** Each room's sign has two oversized cut-outs
    of its own, such as two playing cards for the Card Pit, which stick out past its edges. A ring
    of light bulbs runs all round it, and its words flash. After a first look, the maintainer asked for
    signs that also differ in size, shape, letters and colours, and in the size and colour of their
    bulbs. **Planner's choice:** the words stay lit for players who ask for less motion. (`CS119`.)
199. **How large are tables and boards?** **Decided (2026-12-30):** As large as the rules of the
    game allow and as is common in its tournaments, for every game. A crokinole board keeps its
    playing circle of 26 inches, which the rules fix, so the camera and the table around it have to
    make it look important. (`CS121`.)
200. **Who are the players?** **Decided (2026-12-30):** Characters, in the look of late nineties horror
    and crime games: few corners, painted faces and cloth with visible pixels, but more corners than
    the first consoles could draw. They differ in height and weight. This replaces the look of `Q163`,
    and `Q179` still holds: the player is always their character. A new player gets one by chance and
    can pick another in Settings. The mannequin stays as a choice. Every model and picture is made by
    our own code, and nothing is copied from another game. (`CS122`, `CS123`.)
201. **How far can a pool player lean?** **Decided (2026-12-30):** As real rules allow: one leg may be
    up on the table while the other foot stays on the floor. **Planner's choice:** the figure does so by
    itself for a ball that is a little out of reach, with its thigh along the rail so that no leg touches
    a ball, and still takes the rest for one that is farther away. (`CS125`.)

## 9. Risks

- **Multiplayer hosting and playtesting.**
  The post-`MP32` review fixes for animations, felt spots, HUD readouts,
  recovery redemption, `TRUST_PROXY`, and handshake failures have landed
  (`MP37`–`MP42`). The load test passed on the playtest server with 35 clients
  (2026-12-21), but it bypassed Apache, whose worker limit is shared with other
  sites. The playtest therefore allows 3 tables. The human checks
  (`MP23`, `MP27`–`MP29`) remain open.
- **The playtest has no scheduled backup.** The database is copied only when
  `update.sh` runs, and the copy stays on the same server. The maintainer chose
  not to add a daily one on 2026-12-21. Losing the disk loses every online
  balance. [HOSTING](HOSTING.md#7-back-up-and-restore) has the steps to add one.

- **Secret scanning knows only common formats.** The commit hooks and CI look for
  them (`scripts/secret-scan.js`), and GitHub's push protection has been on since
  the repository went public (`G11`). An unusual secret passes all three. CI finds
  a secret only after it is pushed, so treat that secret as public and replace it.
- **Reloads during animations.** Coverage alone cannot tell whether a reload
  resumes a hand correctly. When round flow changes, test reloads at each
  new wait for an animation, as in `ReloadMidAnimation.test.ts`.
- **Save incompatibility.** The load path drops a round when any part of it is
  corrupt and keeps funds and settings. A migration mistake can still erase a
  player's round. Add fields with defaults, and extend `OldSaves.test.ts` and
  `CorruptSaves.test.ts` with the new shape.
- **Babylon creep.** One `Vector3` import in `Constants.ts` once broke the
  Node test environment. Keep layout types in `LayoutConstants.ts` and rules
  free of Babylon.
- **Admin API exposure & bundle isolation.** `/api/admin/*` must stay disabled
  (`404`) when `ADMIN_TOKEN` is unset, redact tokens/cookies/recovery codes in
  logs and audit rows, and refuse to boot if `ALLOW_MP_DEBUG_CHEATS=true` in
  production. The production bundle already carried `src/debug/MultiSeatPreview`
  on 2026-12-20 (`AD18`); `AD16` checks that `dist/bundle.js` stays free of debug
  code and keeps `admin-panel` lazy-loaded.
- **Casino floor WebSocket fan-out and proxy capacity (`M13`).** Real-time shared
  floor avatars (`D22`) add continuous room broadcasts on top of per-table play.
  Floor presence must stay sharded (~24–32 players per room), low-rate (~4–5 Hz
  waypoints), and bounded against reverse-proxy worker limits (`HOSTING.md`
  Apache `event` vs `prefork`). Since `CS11` everyone with the page open holds a
  connection, up to `MAX_FLOOR_PLAYERS`. The load test covers 35 players and 20
  walkers, but not yet through a proxy or on the playtest server.
- **3D floor draw calls, lazy chunking, and PvP hole-card privacy (`M13`–`M15`).**
  Eye-level floor rendering exposes table undersides and distant wings.
  `check-bundle.js` caps the size of the main bundle and of each game's file. Inactive
  stations must stay lightweight prop shells without live `CardTextureCache` or
  GUI instances (`U14`, `U17`, `CS4`–`CS6`), and PvP Hold'em must enforce
  per-seat hole-card masking in `TableViewBuilder` with dedicated zero-leak suites
  (`D15`, `D24`, `CS23`).

- **Names other companies own (`M17`).** "Three Card Poker" and "Let It Ride" are
  registered trademarks. Before naming a game or its side bets, search
  [the US register](https://tmsearch.uspto.gov/), and pick our own name if the
  usual one is taken.
- **Regional games shown wrongly (`M17`–`M20`).** Players who grew up with a game
  will notice a wrong rule or a careless decoration. Take rules from a casino or
  a regulator where one publishes them, link the source in the task, and avoid
  stereotypes in the rooms.
- **One map file holds the whole casino (`M21`).** A bad edit could close a room or
  strand a table for everyone. The checker (`CS52`) runs in the tests, the editor
  and the server, and Git keeps every earlier map. Station ids must not be reused
  or renamed, because saved online tables refer to them.
- **Large, detailed halls on a phone (`M22`).** Bigger halls, a table for every planned game and
  finer light all cost drawing time, and nobody has timed today's floor on a phone yet. Measure
  one before `CS96` settles its limits, and let the quality levels carry every costly effect.
- **The editor could swallow the schedule (`M21`).** Only the basics come before
  the floor opens. Everything after `CS55` is a separate task that can wait.
- **Imported files (`M21`).** The repository is public, so a file without the right
  licence is published the moment it is pushed. `CS59` comes before any import.
- **Manual verification is the bottleneck.** WebGL rendering, timing, and
  dialog layout need a human. Keep section V current so the gap is visible.
- **Stale documentation.** The original plan's line numbers were wrong
  within ten days. Cite symbols, update the owning doc in the same commit,
  and delete a sentence when in doubt.

## Appendix A. Progress log

- **2026-08-08.** Refactoring plan started after a code review identified
  untestable payout/scoring math, an incomplete insurance flow, an animation
  race, production build issues, and missing linting.
- **2026-08-18.** Phase 0a landed the pure rule modules and the Jest harness.
  The same day's review found the modules were not integrated, two house-rule
  constants were unreferenced, the soft-17 test was missing, and the
  split-aces payout branch was a no-op. The plan was corrected.
- **2026-10-31.** Documentation restructured into `docs/` (`CONTEXT`,
  `ENGINEERING`, `ROADMAP`, `TASKS`, `TOOLS`). Status re-verified against the
  tree: 28 tests pass, no production file imports `rules/`, the build is
  ~70 MiB, and the animation callback is still global. Details of the earlier
  corrections are in `archive/ROADMAP-progress-log.md`.
- **2026-11-01.** The audit after M1–M5, M7 and M8 found that reloading
  during a double could lose a stake and reloading during a split could
  leave a round stuck. Sections L and G of TASKS cover the release work.
  CI first passed on main
  later that day.
- **2026-11-14 to 2026-11-16.** Shared panel styling, the visible stack,
  the arcing deal and chip betting landed.
- **2026-12-17.** The [browser checks](TASKS.md#v-awaiting-manual-check)
  cover the new screenshots, forced pairs and an offline production round.
- **2026-12-18.** Testing policy and test suite review: all 33 suites (386
  tests), `tsc --noEmit`, and Prettier passed; ESLint reported 17
  `no-explicit-any` warnings (`K6`). Identified missing local git hooks and
  secret/API-key scanning (`G12`, `G13`, `Q27`), unmeasured `src/multiplayer/`
  and pure layout modules in Jest coverage (`T9`), missing `src/game/` boundary
  tests (`T8`), and minor test-hygiene/console-noise issues (`T10`).
- **2026-12-18.** Multiplayer architecture and test review across `MP1`–`MP32`:
  19 client MP/layout suites (404 tests, 91.6% statements / 78.9% branches) and
  11 `server/` suites (127 tests, 89.9% statements / 78.9% branches) passed.
  Recorded decisions `Q29`–`Q32` and tasked fixes and test hardening in
  `MP35`–`MP44` covering `phase_changed` animation cancellation, non-turn HUD
  readouts, 6-seat felt spot mirroring, live WebSocket revocation on recovery
  redemption, per-guest `processed_requests` scoping, `TRUST_PROXY` config,
  Solo-accessible recovery redemption, WS handshake failure capping, module
  boundary separation, and `server/` CI coverage and Docker build gates.
- **2026-12-20.** Specified Milestone M12 (`D18`, `D19`, `F-40`–`F-42`,
  `Q35`–`Q40`) and queued tasks `AD1`–`AD17` covering the unified Googie tabbed
  Debug Workbench (Solo + Online, dev-only), opt-in token-authenticated MP Admin
  API with SQLite `admin_audit_log` and Directive 3 graceful controls,
  non-production MP debug cheats, and the lazy-loaded production-safe Admin UI.
- **2026-12-20.** Checked the M12 tasks against the code. Recorded `Q41`–`Q43`
  and added `AD18` (debug code and styles found in the production bundle),
  `AD19` (admin changes through each table's actor, audit row in the same
  transaction) and `AD20` (solo `RulesConfig` injection). Corrected the admin
  cookie for subpath hosting, the force-close refund scope, stale paths, and
  the overlap between the debug and workbench lanes. Specified how Kick and
  Drain treat a guest who reconnects, and added the order of work.
- **2026-12-21.** Full-stack codebase review and independent verification against
  `main` at `d550b3b`. Reproduced post-restart `ledger_entries` primary-key
  collisions after table retirement (`MP45`) and startup crashes from malformed
  saved cards (`L13`). Recorded decisions `Q44`–`Q46` and queued tasks covering
  `POST /api/session` new-guest rate limiting (`MP46`), insured-bust solo dealer
  alignment (`L14`), `CardVisualizer` `alphaIndex` draw ordering (`K6`) and full
  texture/DOM/async disposal (`U14`), service-worker deduplication and JS
  linting (`G14`), v1.0 keyboard-only playability and `aria-live` announcements
  (`F-43`, `U15`), transitive `src/core/` dependency isolation (`K7`), per-frame
  HUD/chip render guards and measured GUI layer evaluation (`U16`, `U17`), peer
  dependency audit (`K8`), and post-1.0 architectural evaluations (`X12`, `X13`).
- **2026-12-21.** Installed the private playtest at `blackjack.damnsimple.app`
  from the published image of `fd8c0c5`. The load test passed on the server, and
  two automated browsers played through Cloudflare and kept their seats and bets
  through an update during a round. The install exposed gaps in the hosting guide:
  Cloudflare's Flexible mode, shared player addresses, edge caching, and a
  server-wide content policy that blocked the page's styles. The remaining checks
  are in [section V](TASKS.md#v-awaiting-manual-check).
- **2026-12-21.** Completed feasibility study and design review for evolving the
  project in-place after Blackjack `v1.0` and `M11` into **Damn Simple Casino**
  (`D20`–`D24`, `M13`–`M16`, `F-44`–`F-53`, `Q50`–`Q59`). Locked integer-cent
  wallet precision, a walkable 3D Googie floor (Central Concierge Rotunda + four
  wings, first-person walk + station camera docking, Quick-Jump Floor Map), a
  free-chip Concierge / Cashier Register with Directive 3 online seat holds, a
  sharded real-time online floor lobby with procedural Googie avatars and preset
  emotes, an initial four-archetype launch roster (Blackjack, Googie Slots,
  Punto Banco / Baccarat, Sic Bo / Cho-Han), and subsequent flagship milestones
  for 6-Max No-Limit Texas Hold'em (`M15`) and Video Poker, Roulette, and Craps
  (`M16`), broken into tasks `CS1`–`CS26` in `TASKS.md`.
- **2026-12-22.** Planned a casino for everyone with the maintainer (`Q69`–`Q73`,
  `D25`, `M17`–`M20`, `F-54`–`F-60`, `CS28`–`CS49`): regional rooms, 17 more
  casino games in two waves, a social games room, and mahjong last. `Q74`–`Q76`
  stay open until their tasks come up.
- **2026-12-22.** Planned the casino map editor with the maintainer (`Q80`–`Q88`,
  `D26`, `M21`, `F-61`–`F-65`, `CS50`–`CS63`). `Q89` and `Q90` stay open until
  their tasks come up.
- **2026-12-24.** Checked an outside codebase review against `main` at `d16d2a2`.
  Corrected `U5`, `AD4`, `AD13`, `CS14` and `CS20`, recorded `Q102` and `Q103`, and
  added `T11`, `T12` and `CS64`. The review also found chip resets missing from the
  ledger (`MP47`). Its coverage finding was a gap in what is measured, not in what is
  tested: all 1,748 client tests passed, and the uncounted rules and floor code was
  covered at 97% of statements or more.
- **2026-12-24.** Widened `v1.0` with the maintainer: slots and Baccarat, solo, with
  the casino floor as the way in (`Q104`–`Q106`). Split the online half out of `CS14`
  and `CS16` into `CS65` and `CS66`, and added `CS67` to open the floor.
- **2026-12-25.** Opened the casino floor to players under the name Damn Simple Casino
  (`CS67`, `Q115`), and queued `CS69` to remove the welcome sign it replaces.
- **2026-12-25.** The maintainer approved the new icon, and named the next games: dice
  (`CS18`) and Craps (`CS26`). Their rules and dice tumbles are ready (`CS17`), except those
  of Craps. The order and release scope are settled in `Q121`.
- **2026-12-25.** Planned an elevator between the floors of the building, and a floor of
  its own for the casual games (`Q116`–`Q118`, `CS70`).
- **2026-12-25.** Planned private online tables with a join code (`Q119`, `Q120`, `MP48`).
- **2026-12-26.** Put online players on one shared casino floor (`CS11`, `Q123`,
  `Q124`). The browser joins it on arrival, each online table on it is one server
  table, and the floor map counts who is seated. `CS12` draws the other players.
- **2026-12-26.** Separated the online tables from Blackjack (`CS64`, `Q103`), so that
  Craps can use the same seats, saving, timers and reconnects.
- **2026-12-26.** Planned Craps in detail with the maintainer (`Q125`–`Q135`), in four
  steps (`CS71`–`CS73`, `CS26`). Players toss the dice of every dice game themselves.
- **2026-12-27.** Recorded a goal the plans had missed: players can change the rules of
  every game to their regional version (`D27`, `Q136`–`Q141`, `F-67`, `CS74`–`CS76`).
  Private tables (`MP48`) move ahead of Sic Bo and Cho-Han for it.
- **2026-12-27.** Wrote the rules of Craps, and the base that games with shared bets and
  changeable rules stand on (`CS71`). Baccarat runs on it. Craps has versions for Las
  Vegas, Reno, Atlantic City and Singapore, and Britain. No player can reach it yet.
- **2026-12-27.** Put Craps on the server (`CS72`): turns to shoot, time to bet, and seats
  that wait for dropped players until their last bet is decided. Any game where everyone
  bets on the same cards or dice can use it. It opens to players with `CS26`.
- **2026-12-27.** Built the 3D Craps table (`CS73`), with dice that players shake and flick by
  mouse or finger, and a rules picker that any game can use. It plays solo on the dev
  server, and opens to players with `CS26`.
- **2026-12-28.** The maintainer ended the hold on the casino and asked for everything up to
  `CS73` on `main`: the open floor, the Concierge, the shared online floor and the work
  under Craps. Craps itself stays closed to players until `CS26`.
- **2026-12-28.** Opened Craps, solo and online (`CS26`). One scene plays a session that is in the
  page or on the server, and the online one works for any game with shared bets. A player who waits
  at a table where nobody bets keeps their seat.
- **2026-12-28.** Planned the casual games with the maintainer and moved them ahead of the
  casino games still missing (`Q118`, `Q145`–`Q150`, `M19`, `CS78`–`CS92`). `Q151` stays open
  until air hockey comes up.
- **2026-12-29.** Opened the casual floor with pool, darts and crokinole, alone and online
  (`CS45`–`CS47`, `CS78`, `Q152`–`Q157`), and gave every room the look of its region. Carrom
  became a task of its own (`CS93`).
- **2026-12-30.** Put the missing casino games ahead of the overhaul of the floors (`Q197`), and gave
  every room a sign of its own (`Q198`, `CS119`).
- **2026-12-29.** Moved pool to the ground (`CS94`, `Q158`–`Q165`): players walk round the table,
  lean in and push the cue through, and see each other as mannequins.
- **2026-12-29.** The maintainer played pool, darts, craps and the slots, and asked for a body in
  every game, better machines, tables and throws, and more shots in pool (`Q179`–`Q187`,
  `CS103`–`CS112`), then for bodies with weight and controls like those of Rockstar's games
  (`Q188`, `Q189`, `CS113`, `CS114`). Fixed at once (`CS102`): felt without words in Firefox, elevator doors that
  stuck out of the walls, a pool table that did not say what a shot did, and slot stops that
  looked as if a picture were missing.
- **2026-12-29.** Planned furniture, bars, staff and guests for both floors (`Q89`, `Q190`–`Q195`,
  `F-70`–`F-72`, `CS115`–`CS118`), as part of the overhaul.
- **2026-12-29.** Planned an overhaul of both floors with the maintainer (`D29`, `M22`,
  `Q166`–`Q176`, `CS95`–`CS101`). One large casino floor and The Alley replace the six floors,
  games stand together by type, and cultures mix in themed nooks. It comes before snooker.
