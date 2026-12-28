# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **A casino to walk round.** The game now opens at the entrance of a 3D casino
  floor in 1960s style. Walk by tapping, dragging or with the keyboard, or go
  straight to any table with the floor map. Each game has a sign that says what it is.
- **Baccarat**, with side bets on pairs and a record of past rounds.
- **Craps**, with dice you shake and flick by mouse or finger, and rules you can change:
  Las Vegas, Reno, Atlantic City and Singapore, Britain, or your own mix. Play alone, or with up to
  seven at an open table, where the dice go round and everyone sees the same throw.
- **Two slot machines**, Lucky Atom and Starlight.
- A new name, **Damn Simple Casino**, and a new icon. Saved funds and hands carry over.
- The loading sign and the entrance say that this is play money only, with no real
  gambling.
- The whole casino opens without a connection after one visit.
- A Rules tab in Settings lists the house rules of the table you are at.
- Running out of chips now says what to do: use Reset Funds in Settings.
- The game keeps trying when part of it fails to load, then offers a Try Again
  button instead of leaving a dead page.
- The whole game plays by keyboard: sit down, build a bet, play, answer a
  confirmation and leave. Screen readers hear bets, scores, turns and results.
- Optional open tables for Blackjack and Craps: up to seven players share one online, with no
  account. Online chips are separate from solo funds, a dropped connection
  returns to its seat, and a recovery code moves chips to another browser. The
  floor map counts who sits at each table, and a full one offers you another.
- A published image of the game and its online service, with a
  [hosting guide](docs/HOSTING.md) that covers Apache, Nginx, Caddy and
  Cloudflare.
- An MIT `LICENSE`, third-party notices and a security policy.
- Chips on the table: each hand's stake, winnings and insurance show as chip
  stacks above its cards, including the small waiting split hands, and the
  betting panel's bet shows on the felt while it is built. The table adds
  $1 and ½ chips so all-in bets and 3:2 payouts show exactly.
- A documentation framework in `docs/`: `CONTEXT`, `ENGINEERING`, `ROADMAP`,
  `TASKS`, `TOOLS`, and an archive.
- `AGENTS.md` and `CONTRIBUTING.md` on-ramps.
- `RulesConfig` (`DEFAULT_RULES_CONFIG`) and `HouseRulesMatrix.test.ts`
  enforcing all 5 confirmed house rules (6-deck shoe with 75% cut card, S17,
  3:2 natural blackjack, DAS with 1-card split Aces and 1:1 21s, no resplit).
- Explicit 3-field insurance model (`insuranceOfferOpen`,
  `insuranceOfferResolved`, `insuranceBetAmount`), `Decline Ins. (D)` button
  and keyboard shortcut, explicit forfeit feedback, and `Insurance.test.ts`.
- `AnimationSink` interface (`src/game/animation.ts`) and
  `AnimationSequencing.test.ts` fake-sink sequencing tests covering deal, hit,
  stand, double down, split, insurance, and dealer play.
- Reusable "Damn Simple" core barrel (`src/core/index.ts`), `KeyValueStorage`
  (`src/core/storage/KeyValueStorage.ts`), `Logger` (`src/utils/Logger.ts`), and
  `CoreBoundary.test.ts`.
- Installable PWA packaging: `manifest.webmanifest`, `assets/icons/icon.svg`,
  offline Service Worker (`sw.js`), standalone/touch viewport rules, and
  relative asset paths for Tauri/Capacitor compatibility.
- Split webpack configuration (`webpack.common.js`, `webpack.dev.js`,
  `webpack.prod.js`), Jest coverage threshold gate, and GitHub Actions CI
  workflow (`.github/workflows/ci.yml`).

### Changed

- `REFACTORING_PLAN.md` became `docs/ROADMAP.md`, restructured around
  milestones, decisions, and a feature index.
- Wired all live rule paths (`BlackjackGame`, `GameActions`, `DebugManager`)
  through `HandEvaluator`, `DealerRules`, `SplitRules`, and `Payouts`, and
  removed retired `ScoreCalculator.ts` and unused `MainMenuScene.ts`.
- Replaced the global animation callback chain (`LastAnimatedAction`,
  `onAnimationComplete`, reentrancy guards, and `setTimeout` workarounds) with
  awaited `Promise<void>` steps across `CardVisualizer`, `Card.flip()`,
  `HandManager`, `GameController`, and `GameActions`, and split `GameActions`
  into focused `src/game/actions/` modules (`RoundFlow`, `PlayerActions`,
  `DealerTurn`, `Settlement`).
- Moved Blackjack rank valuation out of `Card` into
  `HandEvaluator.getCardValue` and decoupled `PlayerFunds` from static
  `GameStorage` via `FundsStorage`.
- Gave every panel and dialog one dark theme (`src/ui/Theme.ts`): Settings, the
  reset-funds confirmation, the bet panel, and the debug windows. The
  confirmation names its action, wraps its text, and closes on Cancel, Escape,
  or a click outside. Settings options fill their rows and no longer clip.
- Replaced the flat deck box with a stack of cards that is as tall as the shoe
  is full, and moved it level with the dealer so it is no longer cut off at
  the top of the screen. Card backs have a white border and a latticed panel.
- Cards are dealt off the top of the deck in an arc and turn over in the air,
  where before they unfolded from standing on edge.
- The bet panel uses casino chips (5, 25, 100, 500) in place of the + and -
  buttons. A click or tap adds a chip; a right-click or a long press takes it
  off. A Clear button empties the bet, and Confirm waits for the minimum.

- The table's interface takes a quarter of the graphics memory it did, or a
  fifth online: 12 MB instead of 47 or 59 on a sharp phone screen.

- Settings opens over the table instead of replacing it, at any moment, even
  while cards are moving. It has Display, Game and Online tabs that fit a phone
  at every UI scale, and Escape or a click outside closes it. Online, it shows
  whose turn it is and how long is left.
- Settings no longer shows language buttons, which did nothing.
- The game is a third of its former size to download: about 0.5 MB compressed
  instead of 1.4 MB.

### Fixed

- Amounts with cents always show both digits, such as `$37.50` instead of `$37.5`.
- The settings button stays large enough to tap on a phone.
- Online, a player who reloads or loses their connection during their own turn
  gets up to 30 seconds to come back, once a turn, instead of losing it.
- `Q` leaves the table while you are betting, as its button shows. Solo play no
  longer shows a Leave button that does nothing during a hand.
- Card textures no longer pile up in memory over many rounds or visits to
  Settings.
- Wired `isAnimating` callback to `GameActionUI` so action buttons are disabled
  during card animations.
- Standardized default shoe deck count to `Constants.DEFAULT_NUM_DECKS` (`6`).
- Removed duplicate completion call in `playerTakeInsurance` and delayed initial
  round save in `startNewGame` until new hands and bet exist.

## 0.1.0 - 2026-08-18

### Added

- Playable Blackjack: betting, Hit, Stand, Double Down, Split (including split
  Aces), Insurance, and 3:2 natural blackjack payouts.
- 3D table and cards with Babylon.js, and a Babylon GUI interface.
- Persistent funds and round state in `localStorage`, including a legacy
  single-hand save shape.
- Graphics-quality and UI-scale settings.
- A debug console (`debug.help()`) with forced hands, deck control, card
  inspection, and result tools.
- Pure rule modules under `src/game/rules/` and a Jest harness (4 suites, 28
  tests), plus `LayoutConstants.ts` to keep Babylon out of `Constants.ts`.

[Unreleased]: https://github.com/generalchad/DamnSimple-Blackjack/commits/main
