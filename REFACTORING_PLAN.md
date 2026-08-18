# DamnSimple-Blackjack Refactoring Plan

**Status**: In Progress (day 10)
**Started**: 2026-08-08
**Last Updated**: 2026-08-18
**Remaining Estimate**: 24-32 hours

---

## Executive Summary

This refactoring addresses production-readiness issues identified in code review:

1. **Untestable game logic** — payout/scoring math embedded in a 1173-line `GameActions`
2. **Incomplete insurance implementation** — offer window not enforced, forfeit path missing
3. **Animation race condition** — a single global callback causes flaky split behaviour
4. **Production build issues** — dev mode hardcoded, console logs shipping to prod
5. **Code quality** — no linting, no formatting, duplicated state

### Where we actually are

Phase 0a delivered four correct, Babylon-free rule modules and a working Jest harness (4 suites,
28 passing tests). **It did not integrate them.** Nothing in the running game imports
`HandEvaluator`, `SplitRules`, `Payouts`, or `DealerRules` — the tested logic is a parallel copy
that never executes. Closing that gap is Phase 0b/0c and is the highest-value remaining work.

---

## Conventions

> **Reference symbols and method names, never line numbers.**
> The original version of this document cited line numbers throughout. Every one of them had gone
> stale within ten days (they appear to have been counted on non-blank lines only): `CardVisualizer.ts`
> 1112 → 1304, `GameActions.ts` 1038 → 1173, `BlackjackGame.ts` 339 → 397, `GameStorage.ts` 343 → 387,
> `GameActionUI.ts` 383 → 426. Symbol names survive edits; line numbers do not.

---

## Verified File Map

The npm project root is **nested one level** below the repo root:

```
DamnSimple-Blackjack/                       <- repo root (readme.md, REFACTORING_PLAN.md)
└── DamnSimple-Blackjack/                   <- npm root (package.json, tsconfig.json, webpack.config.js, jest.config.js)
    └── src/
        ├── Constants.ts
        ├── index.ts
        ├── debug/DebugManager.ts
        ├── game/
        │   ├── BlackjackGame.ts            (397 lines)
        │   ├── Card.ts                     (183)
        │   ├── Deck.ts
        │   ├── GameActions.ts              (1173)
        │   ├── GameState.ts
        │   ├── GameStorage.ts              (387)
        │   ├── HandManager.ts              (109)
        │   ├── PlayerFunds.ts
        │   ├── ScoreCalculator.ts          <- to be deleted in 0b
        │   └── rules/                      <- Phase 0a output (currently unused by the game)
        │       ├── DealerRules.ts
        │       ├── HandEvaluator.ts
        │       ├── Payouts.ts
        │       ├── SplitRules.ts
        │       └── __tests__/
        ├── scenes/
        │   ├── GameScene.ts
        │   ├── LayoutConstants.ts          <- Phase 0a output
        │   └── components/
        │       ├── CardVisualizer.ts       (1304)
        │       ├── GameController.ts       (242)   <- NOT in src/game/
        │       └── TableEnvironment.ts
        └── ui/
            ├── GameActionUI.ts             (426)
            ├── StatusUI.ts                 (279)
            └── factories/DialogFactory.ts
```

**Corrections to the previous version of this plan:**

- `GameController.ts` is in `src/scenes/components/`, not `src/game/`.
- `CardVisualizer.ts` is in `src/scenes/components/`.
- There is no `src/utils/` and no `Logger.ts` yet.

---

## Phase 0a: Create Pure Rule Modules + Test Harness ✅ Complete

**Goal**: Pull game rules/math into modules with zero Babylon dependencies.
**Actual Effort**: ~4 hours · **Commit**: `906149c`

> ⚠️ **This phase created the modules but did not integrate them.**
> An exhaustive scan of `src/` finds importers of the four rule modules only inside
> `src/game/rules/` and `src/game/rules/__tests__/`. No import path containing `rules/` appears
> anywhere else in the tree. Their symbols (`shouldDealerHit`, `calculateInsurancePayout`,
> `isSplitAcesHand`, `shouldAutoStandAfterSplit`) are absent from `dist/bundle.js`. Commit `906149c`
> touched 16 files and not one of them was a consumer.
>
> **Net effect on runtime behaviour: none. Net effect on the codebase: duplication increased** —
> the game logic now exists in two places, and the tested copy is the one that never runs.
> See Phase 0b.

### Files Created

- [x] **`src/game/rules/HandEvaluator.ts`** — `calculateScore` → `{ score, isSoft }`, `isBlackjack`, `isBust`
- [x] **`src/game/rules/SplitRules.ts`** — `canSplit`, `isSplitAcesHand`, `shouldAutoStandAfterSplit`
- [x] **`src/game/rules/Payouts.ts`** — `calculatePayout`, `calculateInsurancePayout`
- [x] **`src/game/rules/DealerRules.ts`** — `shouldDealerHit(score, isSoft)`

### Files Modified

- [x] **`Constants.ts`** — added `DEALER_HITS_SOFT_17`, `BLACKJACK_PAYOUT_RATIO`,
      `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO`, `ALLOW_DOUBLE_AFTER_SPLIT`, `ALLOW_RESPLIT_ACES`
  - [ ] ~~"encodes confirmed house rules"~~ — **un-checked.** The constants are *declared* but not
        *enforced*. `ALLOW_DOUBLE_AFTER_SPLIT` and `ALLOW_RESPLIT_ACES` are referenced nowhere in
        the codebase — not even by `SplitRules`. See Phase 0c.

- [x] **`src/scenes/LayoutConstants.ts`** (new) — **genuine win.** `Constants.ts` previously imported
      `Vector3` from `@babylonjs/core` and exported `DefaultDeckPositionXZ`. Both were relocated here,
      which is what allows `Constants.ts` (and therefore every rule module) to load under Jest's
      `testEnvironment: "node"` without pulling in Babylon. This unblocked the whole test harness.

### Tests Added (`src/game/rules/__tests__/`)

- [x] **`HandEvaluator.test.ts`** — 8 tests: soft/hard aces, blackjack detection, bust detection
- [x] **`SplitRules.test.ts`** — 6 tests: 8-8 vs 8-9, max-hands limit, insufficient funds
- [x] **`Payouts.test.ts`** — 10 tests: win, loss, push, natural blackjack, dealer bust, both-blackjack, insurance
- [x] **`DealerRules.test.ts`** — 4 tests: hits 16, stands hard 17, stands soft 17, stands 18
  - [ ] ~~Dealer hits soft 17 (if `DEALER_HITS_SOFT_17 = true`)~~ — **un-checked. This test does not
        exist and cannot currently be written.** `DealerRules` reads the module-level `Constants`
        object directly, and the constant is hardcoded `false`, so the `isSoft` true-path has zero
        coverage. Fixed by the `RulesConfig` injection in Phase 0c.

### Setup

- [x] Install Jest: `jest`, `@types/jest`, `ts-jest` (all v29, mutually compatible)
- [x] Add `jest.config.js` and `tsconfig.jest.json`
- [x] Add `"test": "jest"` to `package.json`

**Verification**: `npm test` → 4 suites, 28 tests, all passing.

---

## Phase 0b: Migrate Call Sites & Delete Duplicates ❌ Not Started

**Goal**: Actually retire the duplicated logic, so the tested code is the code that runs.
**Estimated Effort**: 4-6 hours · **Blockers**: None

### The duplication inventory

| Logic                  | Tested module (dead)                   | Live duplicate                             |
| ---------------------- | -------------------------------------- | ------------------------------------------ |
| Score / soft-ace       | `HandEvaluator.calculateScore`         | `ScoreCalculator.calculateHandValue` [^1]  |
| Blackjack detection    | `HandEvaluator.isBlackjack`            | 3× `dealerHasBlackjack` + 1 natural [^2]   |
| Bust detection         | `HandEvaluator.isBust`                 | ~10 inline `> 21` comparisons              |
| Hand settlement payout | `Payouts.calculatePayout`              | 3 sites in `GameActions` + 2 in debug [^3] |
| Insurance payout       | `Payouts.calculateInsurancePayout`     | `GameActions.resolveInsurance` (inline)    |
| Dealer hit decision    | `DealerRules.shouldDealerHit`          | `GameActions.executeDealerTurn`            |
| Split legality         | `SplitRules.canSplit`                  | `BlackjackGame.canSplit` — 3 callers [^4]  |
| Split-aces auto-stand  | `SplitRules.shouldAutoStandAfterSplit` | 2 inline copies in `GameActions` [^5]      |

[^1]: **17 call sites across 6 files** — `BlackjackGame` ×5, `GameActions` ×5, `StatusUI` ×3,
      `DialogFactory` ×2, `CardVisualizer` ×1, `DebugManager` ×1.
[^2]: Three `dealerHasBlackjack` assignments in `GameActions` (`checkInitialBlackjack`,
      `resolveInsurance`, dealer-reveal handler), plus one player-natural check.
[^3]: `dealerStand` settlement loop, `completeDealerHit`, `checkInitialBlackjack`, plus two more
      copies in `DebugManager`.
[^4]: Live callers: `GameActions` ×1, `GameActionUI` ×2.
[^5]: In `dealCardToHand` and the `DealToSplitHand` completion handler.

### Ordered checklist

Order matters — item 1 unblocks items 2 and 5.

- [ ] **1. Widen the score pipeline to carry `isSoft`.**
      `BlackjackGame.getDealerFullScore()` and friends return a bare `number`, so **nothing in the
      running game computes softness**. `DealerRules.shouldDealerHit(score, isSoft)` is therefore
      literally unadoptable until this lands, and `DEALER_HITS_SOFT_17` is unreachable code.
      Return `HandScore` from the accessors, or add parallel `get*HandScore()` methods.
      Ripples into `StatusUI`, `CardVisualizer`, `DialogFactory`, `DebugManager`.

- [ ] **2. Replace all 17 `ScoreCalculator.calculateHandValue` call sites** with `HandEvaluator`
      across `BlackjackGame`, `GameActions`, `CardVisualizer`, `StatusUI`, `DialogFactory`, `DebugManager`.

- [ ] **3. Delete `src/game/ScoreCalculator.ts`.** (Acceptance criterion, not a nice-to-have.)

- [ ] **4. Route settlement through `Payouts.calculatePayout`** — the `dealerStand` settlement loop
      and `completeDealerHit`. Delete the hardcoded `bet * 2.5` in `checkInitialBlackjack`, which
      currently **bypasses the new `BLACKJACK_PAYOUT_RATIO` constant entirely**, and the `bet * 2`
      literals in the settlement branches.

- [ ] **5. Route `executeDealerTurn` through `DealerRules.shouldDealerHit`.** Its JSDoc still claims
      "Hit if score < 17, otherwise stand" — update it. Unblocked by item 1.

- [ ] **6. Route `resolveInsurance` through `Payouts.calculateInsurancePayout`.**
      (Also covered by Phase 1; do it in whichever lands first.)

- [ ] **7. Collapse the 3 `dealerHasBlackjack` checks into `HandEvaluator.isBlackjack`** (and the
      player-natural check in `checkInitialBlackjack` alongside them).
      ⚠️ **These are not all equivalent.** The copy in `resolveInsurance` additionally requires a
      *face-up Ace* (`dealerHand.some(c => c.isFaceUp() && c.getRank() === Rank.Ace)`); the other
      three do not. Decide deliberately which behaviour is correct, record the decision here, and
      add a regression test before collapsing.

- [ ] **8. Reconcile `BlackjackGame.canSplit` with `SplitRules.canSplit`.**
      ⚠️ **Not a drop-in replacement.** The live version has two extra guards the pure version omits:
      `GameState.PlayerTurn` and `!isResolved`. Decide the layering — recommended: `SplitRules.canSplit`
      owns the *rule* (pair, funds, hand count, resplit-aces), `BlackjackGame.canSplit` owns the
      *context gate* (turn state, resolution) and delegates. Document the split of responsibility.

- [ ] **9. Replace the 2 inline split-aces auto-stand checks** with `SplitRules.shouldAutoStandAfterSplit`,
      and migrate the `DebugManager` payout math (`addFunds(bet * 2)` / `addFunds(bet)`) onto the real
      settlement path rather than a 5th and 6th copy.

### Acceptance Criteria

- [ ] `ScoreCalculator.ts` no longer exists
- [ ] No payout literals (`2.5`, `* 2`) outside `Payouts.ts`
- [ ] Exactly one dealer-blackjack implementation
- [ ] `grep -r "rules/" src/` returns hits from production files, not just tests
- [ ] `npm test` still green; no behavioural change observable in manual play

---

## Phase 0c: Make House Rules Real ❌ Not Started

**Goal**: Turn the four "confirmed" house rules from documentation into enforced, testable behaviour.
**Estimated Effort**: 2-3 hours · **Blockers**: Phase 0b

- [ ] **Wire `ALLOW_RESPLIT_ACES`** into `SplitRules.canSplit` — currently a hand of split Aces can be
      re-split, contradicting the confirmed house rule.
- [ ] **Wire `ALLOW_DOUBLE_AFTER_SPLIT`** into the double-down gate.
- [ ] **Inject a `RulesConfig` object** into `DealerRules`, `SplitRules`, and `Payouts` (defaulting to
      `Constants`) instead of reading the module-level singleton. Without this, no toggle can be
      tested in both states.
- [ ] **Add the missing `DEALER_HITS_SOFT_17 = true` test** (unblocked by the above).
- [ ] **Fix `Payouts.calculatePayout`'s unenforced caller contract.** It trusts `hand.isBlackjack`
      from the caller rather than deriving it, despite already importing `HandEvaluator`. If a
      migration ever sets `isBlackjack = true` on a split-aces 21, it silently pays 2.5×. Either
      derive it internally or add an explicit contract test.
- [ ] **Resolve the dead split-aces branch.** `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO` is `1.0` and the
      fallback winnings ratio is also `1.0`, so the branch in `calculatePayout` is provably a no-op
      and the "split-aces 21 pays 1:1" test would pass identically with the branch deleted — it has
      **zero discriminating power**. Either make the constant meaningfully differ or delete the branch,
      then rewrite the test to actually discriminate.
- [ ] **Delete `SplitRules.isSplitAcesHand`** — a bare property read (`return hand.isSplitAces`),
      untested and unused.

---

## Phase 1: Complete Insurance Flow ❌ Not Started

**Goal**: Enforce the offer window, make forfeit explicit, collapse duplicated state.
**Estimated Effort**: 3-4 hours · **Blockers**: Phase 0b

> **Re-ordered.** This was Phase 2 and was listed as blocked by the animation work. That blocker was
> largely notional — the insurance state model is independent of the animation contract; the only
> overlap is `playerSplit`'s insurance-closing side effect, which is a one-line concern. Insurance is
> self-contained, lower-risk, and a user-visible correctness win, so it now precedes the animation rewrite.

### Current Issues

- Offer window is not modelled at all. `BlackjackGame.isInsuranceAvailable()` is a pure derived
  predicate over seven guards, with no notion of an open/closed offer.
- `insuranceTakenThisRound` is **overloaded**, doing double duty as "a bet was placed" *and*
  "the offer is closed". It is set as a side effect by `playerHit`, `playerStand`, `doubleDown`,
  and `playerSplit` purely to suppress the button.
- No decline path exists — no method, no UI button, no keyboard binding. The doc comment on
  `isInsuranceAvailable` already claims to handle "declined"; it does not.
- State is duplicated: `BlackjackGame.insuranceTakenThisRound` / `insuranceBetPlaced` (public mutable
  fields, also written directly by `DebugManager`) mirror `GameActions.roundInsuranceTaken` /
  `roundInsuranceBetAmount`. `playerTakeInsurance` writes all four in consecutive statements.

### Solution: a three-field state model

The previous version of this plan said to rename `roundInsuranceTaken` → `insuranceOfferClosed`, then
referenced *both* names in the same code snippet — a contradiction. Two booleans cannot express three
orthogonal facts. Use:

| Field                             | Meaning                                       | Owner         |
| --------------------------------- | --------------------------------------------- | ------------- |
| `insuranceOfferOpen: boolean`     | Dealer shows an Ace; player has not yet acted | `GameActions` |
| `insuranceOfferResolved: boolean` | Offer was taken or declined this round        | `GameActions` |
| `insuranceBetAmount: number`      | Stake placed (0 if declined)                  | `GameActions` |

### Files to Modify

- [ ] **`GameActions.ts`**
  - Replace `roundInsuranceTaken` / `roundInsuranceBetAmount` with the three fields above
  - Open the offer in `dealInitialCards` when the dealer upcard is an Ace
  - Add `isInsuranceOfferOpen()` accessor
  - Add explicit `playerDeclineInsurance()`
  - **Refactor** (do not add) the four existing implicit-decline side effects in `playerHit`,
    `playerStand`, `doubleDown`, `playerSplit` to call `playerDeclineInsurance()`
  - Make the forfeit path explicit in `resolveInsurance` (log + result state when the dealer has no blackjack)
  - Delegate to `Payouts.calculateInsurancePayout` instead of the inline
    `bet * INSURANCE_PAYOUT_RATIO` arithmetic
  - Remove the odd double-notify in `playerTakeInsurance` (`notifyAnimationComplete()` immediately
    followed by `onAnimationComplete()`)

- [ ] **`BlackjackGame.ts`**
  - Delete the public mutable `insuranceTakenThisRound` and `insuranceBetPlaced`
  - `isInsuranceAvailable()` delegates to `gameActions.isInsuranceOfferOpen()` plus the funds check
  - Fix the `DebugManager` writes that currently poke these fields directly

- [ ] **`GameActionUI.ts`**
  - Drive button visibility from `isInsuranceOfferOpen()`
  - Remove the redundant second `isInsuranceAvailable()` call in the enabled-state computation
  - Add an explicit "Decline Insurance" button

- [ ] **`StatusUI.ts`** — read the insurance stake from the new accessor, not the deleted public field

- [ ] **`GameStorage.ts`**
  - Persist offer-resolved state. Today only "taken" and "bet amount" are stored, so a save/load
    mid-offer **cannot distinguish "declined" from "never offered"** and will re-offer insurance.
  - Fix the silent `catch` on the insurance JSON parse

### Testing

- [ ] Unit: offer opens only on dealer Ace; closes on take; closes on decline; closes on hit/stand/double/split
- [ ] Unit: save → load mid-offer preserves declined state
- [ ] Manual: dealer Ace → take → dealer blackjack → pays 2:1
- [ ] Manual: dealer Ace → decline → dealer blackjack → lose main bet, no insurance movement
- [ ] Manual: dealer Ace → hit (implicit decline) → insurance button does not reappear
- [ ] Manual: dealer Ace → take → dealer has no blackjack → insurance forfeited, explicitly surfaced

---

## Phase 2: Promise-Based Animation Contract ❌ Not Started

**Goal**: Replace the single global `animationInProgress` flag and callback with awaited promises.
**Estimated Effort**: 8-12 hours · **Blockers**: Phase 1

> **Re-ordered and re-estimated.** This was Phase 1 at 6-8 hours. It is the largest and riskiest
> phase in the project and now runs with settlement-logic test coverage underneath it.

### ⚠️ Already Promise-shaped, but wrong

**Read this before ticking any box below.** `createCardMesh()` and `animateMeshToTransform()`
*already return `Promise<void>`*. Their promises do not mean what you want:

- `createCardMesh`'s promise resolves when the **card material finishes loading**, then calls the
  **void** `animateCardDealing()` without awaiting it. `await createCardMesh(...)` therefore resolves
  *before the card has moved*.
- `animateMeshToTransform` resolves on animation end, but only fires the global completion callback
  when `isPrimaryAnimation === true`, and **every current call site passes `false`**.
- `renderCards()` is `void`; it builds a `Promise.all(...)` internally and discards it, ending in a
  `setTimeout(..., 10)` before firing the callback.

The items below are therefore **"resolve on animation completion"**, not "return a Promise".

### Root Cause

`CardVisualizer` has one `animationInProgress` boolean and one `onAnimationCompleteCallback` (invoked
from 6 distinct sites). During a split, N cards animate simultaneously; the first to finish fires the
callback, and `GameActions` interprets that single callback as "split done" and advances the hand index
before the remaining cards land.

The completion chain for a single split is currently **10 hops**:

```
GameActions.playerSplit → BlackjackGame.notifyAnimationComplete
  → GameController.onGameActionComplete → CardVisualizer.renderCards
  → animateMeshToTransform → Promise.all().then() → setTimeout(10)
  → onAnimationCompleteCallback → GameController.onVisualAnimationComplete
  → GameActions.onAnimationComplete → case SplitCardMove → _postSplitAnimationCallback()
```

### Scope the previous plan omitted

The callback pair is the symptom; the **`LastAnimatedAction` enum state machine is the disease**.
Removing the callbacks means dismantling:

- [ ] The `LastAnimatedAction` enum and its ~140-line dispatcher `GameActions.onAnimationComplete()`
- [ ] `_postSplitAnimationCallback` and `_postRevealCallback` — note the former is re-used by
      `proceedToNextActionOrEndGame` with the comment *"We re-use SplitCardMove action type as it
      triggers the desired animation-callback sequence"*
- [ ] All **13** `notifyAnimationComplete()` call sites in `GameActions`
- [ ] The reentrancy guards `isProcessingVisualComplete` and `isProcessingGameActionComplete` in
      `GameController` — these exist only to paper over the callback re-entry problem
- [ ] The **6 timing hacks**: `setTimeout(..., 10)` ×2 and `setTimeout(..., 0)` ×1 in `CardVisualizer`
      (each guarded by a redundant `!isAnimationInProgress()` re-check), plus `setTimeout(..., 100)` ×3
      in `GameController` (restored hole-card flip, restored dealer turn, and the
      "retry `renderCards` if still animating" loop)
- [ ] The brittle `validPrecedingActions` guard in `dealCardToHand`

### Files to Modify

- [ ] **`CardVisualizer.ts`**
  - Delete `animationInProgress` and `onAnimationCompleteCallback`; delete `setOnAnimationCompleteCallback()`
  - Track `private activeAnimations: Set<Promise<void>>`
  - `createCardMesh()` — resolve on **animation** completion, not material load
  - `animateFlip()`, `animateCardDealing()` — return `Promise<void>`
  - `renderCards()` — return `Promise<void>` and actually `await Promise.all(...)`
  - `isAnimationInProgress()` → `this.activeAnimations.size > 0`, dropping the current
    `getAllAnimatablesByTarget` mesh-scan heuristic

- [ ] **`GameController.ts`** (`src/scenes/components/`)
  - Delete the `setOnAnimationCompleteCallback` / `setAnimationCompleteCallback` wiring
  - Delete `onVisualAnimationComplete()` and both reentrancy guards
  - `requestCardDealAnimation()` → `async`, awaiting `createCardMesh`

- [ ] **`GameActions.ts`**
  - `playerSplit()` → `async`; await `renderCards(false)` before advancing the hand index
  - Convert the enum-dispatched flow to direct `await`s

- [ ] **`BlackjackGame.ts`**
  - Delete `animationCompleteCallback`, `setAnimationCompleteCallback()`, `notifyAnimationComplete()`
  - ⚠️ **Design note**: the previous plan said to add `getCardVisualizer()`. `BlackjackGame` currently
    has **no reference to `CardVisualizer` at all**, and injecting the concrete visualizer into the
    model would be a new and undesirable coupling. Prefer a narrow animation-port interface
    (e.g. `interface AnimationSink { renderCards(): Promise<void> }`) owned by the model layer and
    implemented by `CardVisualizer`.

- [ ] **`Card.ts` / `HandManager.ts`**
  - `Card.flip()` returns `Promise<void>` (currently `void`, 3 call sites)
  - `HandManager.registerFlipCallback` fan-out becomes promise-aware; `CardVisualizer`'s
    `"cardVisualizerFlipHandler"` subscriber awaits `animateFlip`

### Testing

- [ ] Manual: split 8-8 — both hands animate fully before the next hand activates
- [ ] Manual: split A-A — one-card rule applies only after the animation completes
- [ ] Manual: split to 4 hands (8-8-8-8) — all render correctly
- [ ] Manual: double-down and dealer-reveal paths still sequence correctly
- [ ] Manual: save/reload mid-hand restores without the 100ms hole-card flip hack

---

## Phase 3: Structural Cleanup ❌ Not Started

**Goal**: Split `GameActions`, add a logger, fix the build config, add linting.
**Estimated Effort**: 5-7 hours · **Blockers**: Phase 2

### Prerequisite

- [ ] **Upgrade TypeScript.** Currently pinned `^4.9.5`. `ts-jest@29.4` targets TS 5.x, and current
      `typescript-eslint` expects 5.x. Do this first or the tooling items below will fight you.

### Files to Create

- [ ] **`src/game/actions/DealingSequencer.ts`** — `dealInitialCards`, `dealCardToPlayer`,
      `dealCardToDealer`, deal queue
- [ ] **`src/game/actions/PlayerActions.ts`** — `playerHit`, `playerStand`, `doubleDown`,
      `playerSplit`, insurance actions
- [ ] **`src/game/actions/DealerAI.ts`** — `executeDealerTurn`, `dealerHit`, `dealerStand`
- [ ] **`src/game/actions/RoundSettlement.ts`** — settlement loop, delegating to `Payouts`
- [ ] **`src/utils/Logger.ts`** — `debug`/`info`/`warn`/`error`, level-gated, stripped in prod

### Files to Modify

- [ ] **`GameActions.ts`** — thin coordinator, ~1173 → ~300 lines
- [ ] **`webpack.config.js`** → split into `webpack.common.js` / `webpack.dev.js` / `webpack.prod.js`
      via `webpack-merge`. Note `mode: 'development'` is currently hardcoded and overridden only by a
      CLI flag in the `build` script; there is also no `.tsx` rule.
- [ ] **`package.json`**
  - ~~Delete `"damn-simple-blackjack": "file:"`~~ — **moot, already absent**
  - `"build": "webpack --config webpack.prod.js"`, add `"build:dev"`
  - Add `"lint"`, `"lint:fix"`, `"format"`, `"typecheck"`, `"test:watch"`, `"test:coverage"`
  - **Decide `dev` vs `start`** — `readme.md` documents `npm run dev`, which does not exist; the
    script is `start`
- [ ] **`tsconfig.json`**
  - Add `noUnusedLocals`, `noImplicitOverride`, `exactOptionalPropertyTypes`
  - **Add an `exclude` for `__tests__`** — `include: ["src/**/*"]` currently pulls the test files into
    the application program and the webpack type-check
- [ ] **`jest.config.js`**
  - Add `coverageThreshold`. The absence of a coverage gate is precisely why 0% production coverage
    went unnoticed for ten days.
  - Deduplicate the overlapping `testMatch` globs

### Config to Create

- [ ] **ESLint** — ⚠️ decide the format first. The previous plan specified `.eslintrc.json`, which is
      the **legacy ESLint 8** format; ESLint 9 defaults to flat config (`eslint.config.js`). Either
      pin ESLint 8 or write flat config. Rules: `no-console: warn`, `@typescript-eslint/no-explicit-any: warn`.
- [ ] **`.prettierrc.json`** — `semi: true`, `printWidth: 120`, `tabWidth: 4`, `singleQuote: false`

### Dependencies

- [ ] `webpack-merge`
- [ ] `eslint`, `@typescript-eslint/parser`, `@typescript-eslint/eslint-plugin` (versions per the format decision)
- [ ] `prettier`, `eslint-config-prettier`

### Testing

- [ ] `npm run build` → minified, no source maps, no `console.*`
- [ ] `npm run lint` → clean
- [ ] `npm run test:coverage` → meets threshold

---

## House Rules

**Documented**: ✅ 2026-08-18 · **Enforced**: ❌ pending Phase 0c

| #   | Confirmed rule             | Constant                                  | Enforced?                            |
| --- | -------------------------- | ----------------------------------------- | ------------------------------------ |
| 1   | Dealer stands on soft 17   | `DEALER_HITS_SOFT_17 = false`             | No — only read by dead `DealerRules` |
| 2   | Double after split allowed | `ALLOW_DOUBLE_AFTER_SPLIT = true`         | No — referenced nowhere              |
| 3   | Aces may not be re-split   | `ALLOW_RESPLIT_ACES = false`              | No — referenced nowhere              |
| 4   | Natural blackjack pays 3:2 | `BLACKJACK_PAYOUT_RATIO = 1.5`            | No — live code hardcodes `2.5`       |
| 5   | Split-aces 21 pays 1:1     | `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO = 1.0` | No — branch is a no-op (see 0c)      |

All five constants are effectively **dead at runtime**.

---

## Progress Tracking

| Phase                              | Status      | Open items | Blockers |
| ---------------------------------- | ----------- | ---------- | -------- |
| 0a — Create rule modules + harness | Complete    | 2 reopened | —        |
| 0b — Migrate call sites            | Not started | 14         | None     |
| 0c — Make house rules real         | Not started | 7          | 0b       |
| 1 — Insurance flow                 | Not started | 11         | 0b       |
| 2 — Animation contract             | Not started | 16         | 1        |
| 3 — Structural cleanup             | Not started | 19         | 2        |

"Open items" counts every unchecked box in the phase, including verification and acceptance steps.
Phase 0a shipped 9 / 9 of its original tasks; the 2 reopened items are the un-checked sub-items
flagged above (house-rule enforcement and the missing soft-17 test).

**Test coverage**: 28 tests, 4 suites, all passing — covering 6 functions, **none of which currently
execute in the running game**. Production coverage is effectively 0% until Phase 0b lands.

---

## Rollback Plan

Each phase should end in a working state.

1. **Phase 0a**: no rollback needed — purely additive, zero runtime impact.
2. **Phase 0b**: this is the first phase that changes runtime behaviour. Tag before starting.
   Rollback = restore `ScoreCalculator.ts` and revert the call sites; the rule modules can stay.
3. **Phase 0c**: revert house-rule enforcement; keep 0b's deduplication.
4. **Phase 1**: revert insurance state model; keep 0b/0c.
5. **Phase 2**: revert to callback-based animation; keep 0b/0c/1.
6. **Phase 3**: revert the structural split; keep everything prior.

---

## Notes

- Console logs are replaced with `Logger` calls in Phase 3
- Tests use Jest with `ts-jest`; the app must never import from `__tests__`
- Animation promises use native `Promise` (no external libs)
- The webpack prod build uses Terser to strip `console.*` and `Logger.debug()`
- `readme.md` is kept in sync with this document — it was stale on four counts as of 2026-08-18
