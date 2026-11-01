# ROADMAP

The plan for turning the playable prototype into a maintainable, tested game.
`CONTEXT.md` describes the architecture and current behavior, `ENGINEERING.md`
the rules every change follows, and `TASKS.md` breaks the next steps into
concrete, one-commit work items.

**Status:** In progress · **Started:** 2026-08-08 · **Last updated:** 2026-11-01
(sections 4 to 8 re-verified against the tree and a run of the gates).

How to read this file:

- Sections 1-3 are stable: the goal, the decisions already made, and the
  principles.
- Section 4 says where the project is and what comes next.
- Section 5 lists the milestones in dependency order. Each gives its goal,
  what is done, what remains, and how to tell it is finished.
- Section 7 is the single index of features. Feature ids (`F-xx`), milestone
  ids (`Mx`), and decision ids (`Dx`) are stable and are cited from code and
  other docs, so never renumber them.
- The history of what landed before this restructure is in
  `archive/ROADMAP-progress-log.md`; read it only for background. A task id
  cited here (`R4`, `H2`, ...) is in `TASKS.md` while open and in
  `archive/TASKS-done.md` once finished.

## 1. Vision

A small, dependable Blackjack game that:

- runs in the browser or as an installable desktop/mobile app with no server,
  account, or network dependency,
- renders a readable 3D table and a responsive 2D interface,
- implements one clear set of house rules, enforced by the same code that is
  tested,
- keeps a player's funds and round across a refresh,
- separates general-purpose "Damn Simple" table/card building blocks (cards,
  shoes, bankroll/funds, storage primitives, 3D card visualizer, table
  environment, UI dialogs, animation sink, logger) from Blackjack-specific
  rules and flow so future "Damn Simple" games can reuse them directly,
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
- **D5. Animation completion is awaited, not broadcast.** A single global
  completion callback cannot say which animation finished. The target contract
  is `Promise<void>` per visual step, with the model depending on a narrow
  `AnimationSink`, never on `CardVisualizer`. Decided 2026-08-18.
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
- **D9. The target toolchain is TypeScript 5, Prettier, Jest with a coverage
  gate, and ESLint.** TypeScript is currently pinned to 4.9; the upgrade comes
  first in M5 so the lint and test tooling can agree on a version. ESLint is
  required; the config format (legacy 8 or flat 9) is open question 6.
  Decided 2026-10-31 as the target.
- **D10. Production output is a deliberate artifact.** `npm run build` must
  not ship inline source maps or console noise. The webpack config is split
  into common/dev/prod files, and the production build is checked by size and
  by a grep for `console.`. Decided 2026-10-31.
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

As of 2026-11-01, on branch `finish-s9-prettier`:

- The game plays full rounds in a production build: bet, deal, hit, stand,
  double, split, insurance, dealer play, settlement, and save/load. M0 to M4,
  M7, and M8 are complete. M5's tasks are done, but its finish line is not met.
- The tests, type-check, lint (no errors), Prettier, coverage, and production
  build all pass locally. CI has never run: `origin/main` is still at
  2026-08-18, has no workflow file, and there are no pull requests.
- The coverage gate leaves out `BlackjackGame`, `GameActions`, and
  `src/game/actions/`, so round flow is unmeasured.
- It is not shippable yet. A reload at the wrong moment can lose a stake or
  soft-lock a round, a broke player cannot recover, the fourth split hand does
  not render, half-dollars are cut off on load, a deployed build could never
  update, and debug tooling ships in production. `TASKS.md` section L has each
  one.
- On-screen checks ran on headless software GL only. No real GPU or phone pass
  is recorded (`TASKS.md` section V).

**Next:** v1.0. Merge and turn on CI (`G1`), fix section L, then finish section
G. Everything tagged **[1.0]** in `TASKS.md` is the release. Better 3D graphics
(M9) and accounts (M10) come after it.

## 5. Milestones

### M0. Pure rule modules and a test harness — complete

**Goal:** pull rule math out of the model and view so it can be tested in a
plain Node environment.

Delivered:

- `HandEvaluator` (`calculateScore` returning `HandScore`, `isBlackjack`,
  `isBust`), `SplitRules` (`canSplit`, `shouldAutoStandAfterSplit`),
  `Payouts` (`calculatePayout`, `calculateInsurancePayout`), and
  `DealerRules` (`shouldDealerHit`).
- `LayoutConstants.ts`, which moved the Babylon `Vector3` out of
  `Constants.ts`; that is what lets the rule modules load under Jest's
  `node` environment.
- Jest + `ts-jest` + `tsconfig.jest.json`, and 28 tests across four suites.

Caveats recorded at completion, still true:

- The modules are not imported by the running game.
- `DEALER_HITS_SOFT_17 = true` has no test because the dealer rule reads the
  module-level `Constants` singleton and the constant is hardcoded `false`.
- `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO` and the fallback winnings ratio are both
  `1.0`, so the split-aces branch in `Payouts.calculatePayout` cannot change a
  result; the test for it has no discriminating power.
- `SplitRules.isSplitAcesHand` is a bare property read with no caller.

**Finished when:** already met for the harness; the caveats are carried into
M1 and M2 rather than reopened here.

### M1. Make the tested rules the running rules — complete

**Goal:** delete the parallel implementations so a rule change has one home
and a test proves the behavior that ships.

The duplication inventory (verified 2026-10-31):

| Logic | Tested module (currently dead) | Live duplicate |
|-------|-------------------------------|----------------|
| Score / soft-ace | `HandEvaluator.calculateScore` | `ScoreCalculator.calculateHandValue`, 17 call sites across 6 files |
| Blackjack detection | `HandEvaluator.isBlackjack` | three `dealerHasBlackjack` checks plus the natural check in `checkInitialBlackjack` |
| Bust detection | `HandEvaluator.isBust` | inline `> 21` comparisons in `GameActions` and `StatusUI` |
| Hand settlement payout | `Payouts.calculatePayout` | the settlement loop in `dealerStand`, `completeDealerHit`, `checkInitialBlackjack`, and `DebugManager` |
| Insurance payout | `Payouts.calculateInsurancePayout` | inline arithmetic in `resolveInsurance` |
| Dealer hit decision | `DealerRules.shouldDealerHit` | `executeDealerTurn` compares the score only |
| Split legality | `SplitRules.canSplit` | `BlackjackGame.canSplit` |
| Split-aces auto-stand | `SplitRules.shouldAutoStandAfterSplit` | inline copies in `dealCardToHand` and `onAnimationComplete` |

Order matters: widen the score pipeline first, because `DealerRules` needs
`isSoft` and nothing in the running game computes it today.

**Finished when:**

- `ScoreCalculator.ts` no longer exists and no file imports it.
- No payout literal (`2.5`, `bet * 2`) remains outside `Payouts`.
- Exactly one dealer-blackjack implementation exists.
- `rg "rules/" src` returns hits from production files, not only tests.
- `npm test` is green and manual play shows no behavior change.

Work items: `TASKS.md` section R.

### M2. Make the house rules real (complete)

**Goal:** every confirmed rule is enforced by the rule modules and can be
tested in both states.

| Rule | Constant | Current state |
|------|----------|---------------|
| Dealer stands on soft 17 | `DEALER_HITS_SOFT_17 = false` | enforced via `DealerRules.shouldDealerHit(score, isSoft, config)` |
| Double after split allowed | `ALLOW_DOUBLE_AFTER_SPLIT = true` | enforced via `SplitRules.canDoubleDown(cards, isSplitHand, funds, bet, config)` |
| Aces may not be re-split | `ALLOW_RESPLIT_ACES = false` | enforced via `SplitRules.canSplit(cards, currentHandCount, funds, bet, config)` |
| Natural blackjack pays 3:2 | `BLACKJACK_PAYOUT_RATIO = 1.5` | enforced via `Payouts.calculatePayout(..., config)` |
| Split-aces 21 pays 1:1 | `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO = 1.0` | enforced via `Payouts.calculatePayout(..., config)` |

Deliverables:

- `RulesConfig` injected into `DealerRules`, `SplitRules`, and `Payouts`,
  defaulting to `Constants`.
- The two unread toggles wired into `SplitRules.canSplit` and the double-down
  gate.
- The missing soft-17 test, and a payout test that can fail if the split-aces
  branch is wrong.
- A deliberate decision on `Payouts.calculatePayout`'s `isBlackjack`
  contract: derive it internally or assert it at the boundary.

**Finished when:** the table above has no "dead" or "no-op" entry, and
toggling each rule in a test changes an observable result.

Work items: `TASKS.md` section H.

### M3. Model insurance explicitly (complete)

**Goal:** an insurance offer has a visible lifetime, a decline path, and a
forfeit path, without duplicated state.

Target state, owned by `GameActions`:

| Field | Meaning |
|-------|---------|
| `insuranceOfferOpen` | The dealer shows an Ace and the player has not acted |
| `insuranceOfferResolved` | The offer was taken or declined this round |
| `insuranceBetAmount` | The stake placed, or `0` if declined |

Current problems:

- `BlackjackGame.isInsuranceAvailable()` is a derived predicate over seven
  guards; there is no open/closed offer.
- `insuranceTakenThisRound` doubles as "a bet was placed" and "the offer is
  closed". `playerHit`, `playerStand`, `doubleDown`, and `playerSplit` each
  set it as a side effect.
- There is no decline method, button, or key.
- `BlackjackGame.insuranceTakenThisRound` / `insuranceBetPlaced` mirror
  `GameActions.roundInsuranceTaken` / `roundInsuranceBetAmount`;
  `playerTakeInsurance` writes all four, and `DebugManager` writes the
  `BlackjackGame` pair directly.
- A save mid-offer cannot distinguish "declined" from "never offered".

Deliverables:

- The three fields above, replacing the four duplicated ones.
- `isInsuranceOfferOpen()`, `playerDeclineInsurance()`, and a forfeit path in
  `resolveInsurance` that says what happened.
- The existing implicit declines refactored to call `playerDeclineInsurance()`
  rather than setting a flag.
- The UI driven by `isInsuranceOfferOpen()` plus an explicit Decline button.
- Persistence of the offer-resolved fact, with a legacy default of `false`.

**Finished when:** the unit tests in `TASKS.md` I6 pass and the manual matrix
in section V is recorded.

Work items: `TASKS.md` section I.

### M4. Replace the animation callback with awaited promises (complete)

**Goal:** a visual step resolves only when it is visually complete, and the
logic awaits the step it started.

Read this before touching `CardVisualizer`: it is **already promise-shaped,
but the promises mean the wrong thing**.

- `createCardMesh()` returns `Promise<void>` and resolves when the card
  **material finishes loading**, then calls the `void` `animateCardDealing()`
  without awaiting it. `await createCardMesh(...)` resolves before the card
  moves.
- `animateMeshToTransform()` resolves on animation end, but only fires the
  global completion callback when `isPrimaryAnimation === true`, and every
  current call site passes `false`.
- `renderCards()` is `void`; it builds an internal `Promise.all(...)`, discards
  it, and ends in `setTimeout(..., 10)` before firing the callback.

The root cause is not the callback pair alone; it is the `LastAnimatedAction`
enum and its dispatcher in `GameActions.onAnimationComplete()`. Removing the
callbacks means dismantling:

- the enum and the dispatcher;
- `_postSplitAnimationCallback` and `_postRevealCallback`, including the
  reuse of `SplitCardMove` by `proceedToNextActionOrEndGame`;
- every `notifyAnimationComplete()` call site in `GameActions`;
- the `isProcessingVisualComplete` and `isProcessingGameActionComplete`
  reentrancy guards in `GameController`;
- the timing hacks (`setTimeout(..., 10)` and `setTimeout(..., 100)`) in
  `CardVisualizer` and `GameController`;
- the `validPrecedingActions` guard in `dealCardToHand`.

Deliverables:

- `CardVisualizer` tracks `activeAnimations: Set<Promise<void>>`;
  `createCardMesh`, `animateFlip`, `animateCardDealing`, and `renderCards`
  resolve on visual completion; `isAnimationInProgress()` reads the set.
- `GameActions` awaits the steps it starts, including a split that waits for
  every card.
- A narrow `AnimationSink` interface (for example
  `renderCards(): Promise<void>`) owned by the model layer; `CardVisualizer`
  implements it. Do not inject `CardVisualizer` into `BlackjackGame`.
- `Card.flip()` returns `Promise<void>` and the `HandManager` fan-out awaits
  the visual handler.
- `BlackjackGame` loses `animationCompleteCallback`,
  `setAnimationCompleteCallback()`, and `notifyAnimationComplete()`.
- Save/reload no longer needs the hole-card flip timeout.

**Finished when:** the manual split matrix in section V passes and the
reentrancy guards and timing hacks are gone.

Work items: `TASKS.md` section A.

### M5. Structural cleanup and tooling

**Goal:** make `GameActions` small, make the build honest, and give the repo
the gates it lacks.

Deliverables:

- TypeScript 5 first, then ESLint (format per open question 6), Prettier, and
  the `lint`, `lint:fix`, `format`, `typecheck`, `test:watch`, and
  `test:coverage` scripts.
- Split `GameActions` into `actions/DealingSequencer.ts`,
  `actions/PlayerActions.ts`, `actions/DealerAI.ts`, and
  `actions/RoundSettlement.ts`; `GameActions` becomes a coordinator.
- `src/utils/Logger.ts`, level-gated, with production stripping.
- `webpack.common.js` / `webpack.dev.js` / `webpack.prod.js`; production
  drops inline source maps and `console.*`.
- `tsconfig.json`: `noUnusedLocals`, `noImplicitOverride`,
  `exactOptionalPropertyTypes`, and an `exclude` for `__tests__`.
- `jest.config.js`: a `coverageThreshold` and deduplicated `testMatch`.
- `readme.md` synced with the docs after every phase.

**Finished when:** `npm run build` is small, `npm run lint` is clean,
`npm run test:coverage` meets the threshold, and no source file is a
1,000-line catch-all.

**Status (2026-11-01):** the tasks are done; the finish line is not met.
`dist/bundle.js` is 11.9 MB (2.8 MB gzipped), and `CardVisualizer` and
`DialogFactory` are past 1,000 lines. `L9` to `L11` and `K5` address the
bundle, `L9` splits `DialogFactory`, and `X1` splits `CardVisualizer`.

Work items: `TASKS.md` section S (archived), then the tasks above.

### M6. Release readiness

**Goal:** a build a stranger can run and a project a stranger can contribute
to.

- CI runs install, typecheck, lint, tests, coverage, and build on every push.
- The production bundle is deployed and the live-demo link in `readme.md` is
  real.
- The manual matrix in `TASKS.md` section V has a recorded pass for the
  current release.
- `package.json` version, `readme.md`, and `CHANGELOG.md` agree.
- A reload at any moment neither loses money nor leaves a round stuck.
- A player can always get back to a playable table, including when broke.
- A deployed build can update itself.

**Finished when:** a tagged release installs, plays a full round, survives a
refresh, and exposes no debug-only console noise.

Work items: `TASKS.md` sections L and G, plus every task tagged **[1.0]**.

### M7. Reusable "Damn Simple" core boundary (complete)

**Goal:** decouple the general-purpose card, shoe, funds, storage, UI, and 3D
table modules from Blackjack-specific rules so future "Damn Simple" games can
reuse them directly.

Deliverables:

- Move Blackjack rank valuation (`11` for Ace, `10` for face cards) out of
  `Card.getValue()` into `HandEvaluator`, leaving `Card` a pure 52-card model.
- Extract a prefix-configurable `KeyValueStorage` helper so `GameStorage` owns
  only the Blackjack save schema and keys (preserving D6 compatibility).
- Allow `PlayerFunds` to take an injected storage callback/port (defaulting to
  `GameStorage`), making bankroll logic reusable and unit-testable in Node.
- Expose a clean `src/core/` barrel with a boundary test proving `src/core/`
  imports nothing from Blackjack-specific modules (`BlackjackGame`,
  `GameActions`, `src/game/rules/`).

**Finished when:** `src/core/` exports the reusable primitives, all Blackjack
rule math lives in `src/game/rules/`, and a test enforces the import boundary.

Work items: `TASKS.md` section C.

### M8. Installable app and multi-platform packaging

**Goal:** deliver the game as an installable web app (PWA) on desktop and
mobile browsers, with a self-contained `dist/` ready for Tauri (desktop) and
Capacitor (mobile) wrappers.

Deliverables:

- `manifest.webmanifest` and app icons bundled into `dist/`.
- Offline Service Worker caching the app shell, bundle, and `/assets/cid.js`.
- Standalone viewport, safe-area, and touch/selection CSS rules in `index.html`.
- Relative asset paths so `dist/` works both on static web hosts and inside
  custom-scheme native WebViews (`tauri://`, `capacitor://`).

**Finished when:** the production build passes PWA installability checks, runs
offline after first load, and loads cleanly from a relative path.

Work items: `TASKS.md` section P.

### M9. Presentation upgrade (planned, after v1.0)

**Goal:** a table that looks good, without touching the rules or the model.

- This is view-only work in `src/scenes/` and `src/ui/`. A visual that needs a
  model change stops for a design discussion.
- Every costly effect is a field on a `QualitySettings` row, so a weak device
  keeps today's look.
- Art direction comes first (open question 16). `X1` splits `CardVisualizer`
  so the work has somewhere to land.

**Finished when:** the art-direction brief is met at High quality, Low quality
holds its frame rate on the weakest device we support, and every asset has a
recorded license.

Work items: `TASKS.md` section X, `X1` to `X6`.

### M10. Profiles and accounts (planned, needs decision)

**Goal:** a player's progress can outlive one browser.

Section 1 says the game has no server or account, so this milestone changes the
vision. It needs a recorded decision first (open question 15). The proposed
stages each ship on their own:

1. **Local profile.** Stats and save export/import. No server and no change to
   the vision.
2. **Storage port.** `GameStorage` writes through an injected backend. A remote
   backend is asynchronous, and today's API is not, so this needs a design.
3. **Optional sign-in and cloud save.** The game must still play offline with
   no account.

Funds live on the client and can be edited there. Nothing of value, such as a
leaderboard, can depend on them until a server settles rounds.

Work items: `TASKS.md` section X, `X8` to `X11`.

## 6. Release mapping

Proposed; confirm at release planning. No `v0.2` or `v0.3` was tagged, so those
rows are history and the next tag is `v1.0.0`.

| Release | Milestones | What a player gets |
|---------|-----------|--------------------|
| `v0.1.x` | M0 | The original playable prototype |
| `v0.2.0` | M1, M2, M3 | Never tagged; landed on the way to `v1.0.0` |
| `v0.3.0` | M4 | Never tagged; landed on the way to `v1.0.0` |
| `v1.0.0` | M5, M6 (with M7, M8 already landed) | A dependable game at a public URL, installable and offline, with CI behind it |
| `v1.1.0` | M9, first slice | Better table materials, shadows, and sound |
| `v1.2.0` | M10, stage 1 | Local stats and save export/import |
| later | M10, stages 2 and 3 | Optional sign-in and cloud save, if decided |

## 7. Feature index

Status values: **done**, **partial**, **planned**, **stub**. Feature ids are
stable; add new ones at the end.

| Id | Feature | Status | Milestone | Notes |
|----|---------|--------|-----------|-------|
| F-01 | Betting and the core round loop | done | M0 | `GameActions.startNewGame` |
| F-02 | Hit and Stand | done | M0 | `playerHit`, `playerStand` |
| F-03 | Double down | done | M0/M2 | `doubleDown`; double-after-split enforced via `SplitRules.canDoubleDown` (`H5`) |
| F-04 | Split, including split Aces | done | M1/M4 | Routed through `SplitRules` (`R8`, `R9`) and awaited `AnimationSink` (`A4`) |
| F-05 | Insurance | done | M3 | Explicit offer window, decline button, and forfeit message (`I1`–`I7`) |
| F-06 | 3:2 natural blackjack | done | M1 | Routed through `Payouts.calculatePayout` (`R4`) |
| F-07 | Funds and round persistence | partial | M0/M6 | `GameStorage`; legacy single-hand key preserved. A reload during an animation still loses state (`L2`, `L3`), and half-dollars are cut off (`L7`) |
| F-08 | Graphics quality and UI scale settings | done | M0 | `SettingsScene` |
| F-09 | Debug console and dialogs | done | M0 | `window.debug.help()` |
| F-10 | Pure rule modules | done | M0/M1 | Integrated into production code (`R1`–`R10`) |
| F-11 | Enforced house rules | done | M2 | `RulesConfig` injected and tested across all 5 toggles (`H1`–`H10`) |
| F-12 | Explicit insurance offer and decline | done | M3 | Three-field model in `GameActions` (`I1`–`I7`) |
| F-13 | Promise-based animation contract | done | M4 | `AnimationSink` replaces `LastAnimatedAction` (`A1`–`A9`) |
| F-14 | Lint and format gates | done | M5 | ESLint 9 (`eslint.config.js`) + Prettier (`.prettierrc.json`) (`S8`, `S9`) |
| F-15 | Production webpack split | done | M5 | `webpack.common.js` / `webpack.dev.js` / `webpack.prod.js` (`S4`) |
| F-16 | Coverage gate | partial | M5 | `coverageThreshold` in `jest.config.js` (`S7`); round flow is not measured yet (`T5`) |
| F-17 | Language switching | stub | — | Settings button exists; handler logs "not implemented". `U2` hides it until it is real |
| F-18 | Level-gated logger | done | M5 | `src/utils/Logger.ts` replaces direct `console.*` (`S3`) |
| F-19 | CI | partial | M6 | `.github/workflows/ci.yml` (`S11`) exists but has never run (`G1`) |
| F-20 | Live demo | planned | M6 | Deploy the production bundle |
| F-21 | Rules-driven settings (deck count, rules toggles) | planned | — | Not designed; see section 8 |
| F-22 | Reusable "Damn Simple" core boundary | done | M7 | Game-agnostic cards, shoe, funds, storage, animation, logger (`src/core/`, `C1`–`C4`) |
| F-23 | Installable PWA with offline caching | partial | M8/M6 | Manifest + Service Worker (`P1`, `P2`); a deployed build cannot update yet (`L12`) |
| F-24 | Desktop/mobile native wrapper readiness | done | M8 | Relative paths & standalone viewport for Tauri/Capacitor (`P3`, `P4`) |
| F-25 | Rules and how-to-play panel | planned | M6 | Generated from `RulesConfig` (`U7`) |
| F-26 | Upgraded table, cards, and shadows | planned | M9 | `X2` to `X5` |
| F-27 | Sound | planned | M9 | `X6` |
| F-28 | Local stats and save export/import | planned | M10 | `X8`, `X9` |
| F-29 | Accounts and cloud save | planned | M10 | Needs open question 15 (`X10`, `X11`) |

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
7. **Build mode.** `webpack.config.js` hardcodes `mode: 'development'` while
   `npm run build` passes `--mode production`. The CLI currently wins, but the
   split should make one file own the mode. (M5, S4.)
8. **Default deck count.** **Decided (2026-10-31):** `6` decks
   (`Constants.DEFAULT_NUM_DECKS = 6`). `GameStorage.loadNumDecks()` will fall
   back to `Constants.DEFAULT_NUM_DECKS` when nothing is stored. (M1, B3.)
9. **Settings surface.** Should deck count and the house-rule toggles be
   player-facing settings, or debug-only? Not needed for v1.0. (M6.)
10. **Half-dollars.** A $15 natural pays $37.50, but saves load with `parseInt`.
    Keep half-dollars, or round payouts to whole dollars? Recommended: keep
    them, because 3:2 is the rule and old whole-number saves load the same.
    (M6, `L7`.)
11. **Dealer peek.** The dealer does not check for blackjack before the player
    acts, so a player can double into one and lose both stakes. Recommended:
    ship v1.0 without a peek and state the rule in the rules panel (`U7`), then
    add a peek later as a house-rule toggle (`X7`). (M6.)
12. **Out of chips.** A player below `MIN_BET` has no way to continue.
    Recommended: a free rebuy to `DEFAULT_FUNDS` offered on the betting panel,
    since this is play money. (M6, `L5`.)
13. **Platform scope for v1.0.** Recommended: desktop browsers and landscape
    phones as a PWA, with a rotate prompt in portrait (`U9`). Native store
    builds come later, and a store listing needs its own review of simulated
    gambling rules. (M6.)
14. **Hosting.** The repository is private, and GitHub Pages needs a public
    repository or a paid plan. Recommended: make the repository public, since
    it declares MIT and invites contributors, and use GitHub Pages. If it stays
    private, use another static host with HTTPS. (M6, `G7`.)
15. **Accounts.** Do we want them, and for what: cloud save only, or anything
    competitive? Which backend, and who owns the privacy duties that personal
    data brings? Recommended: ship M10 stage 1, then decide from real use. (M10.)
16. **Art direction.** Realistic casino, or stylized? Fixed top-down camera, or
    tilted? The answer decides the assets and the layout work in M9. (M9, `X2`.)

## 9. Risks

- **A green test suite that proves dead code.** The 28 passing tests cover
  modules the game never imports. Treat "tests pass" as necessary, not
  sufficient, until M1 lands.
- **Behavior regressions hidden by the animation race.** The callback can
  advance a split early, so a logic change may look correct in one run and
  fail under timing. M4 is the durable fix; until then, test pure logic and
  record manual scenarios.
- **Save incompatibility.** The load path clears all data when the state or
  hand shape is invalid. A migration mistake can erase a player's round.
  Add fields with defaults and test the old shape.
- **Babylon creep.** One `Vector3` import in `Constants.ts` once broke the
  Node test environment. Keep layout types in `LayoutConstants.ts` and rules
  free of Babylon.
- **Manual verification is the bottleneck.** WebGL rendering, timing, and
  dialog layout need a human. Keep section V current so the gap is visible.
- **The build is enormous.** Inline source maps produce a ~70 MiB bundle.
  Do not deploy it as-is; M5 fixes the config.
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
- **2026-11-01.** Status audit after M1-M5, M7, and M8. Gates pass locally, but
  CI has never run. Reload scenarios reproduced against the model found two
  blockers not yet recorded: a reload during a double-down loses the stake, and
  one during a split-aces deal soft-locks the round. Section 4 rewritten and the
  path to v1.0 broken into `TASKS.md` sections L and G.
