# DamnSimple-Blackjack Refactoring Plan

**Status**: In Progress
**Started**: 2026-08-08
**Estimated Completion**: 3-5 days (17-23 hours total)

---

## Executive Summary

This refactoring addresses production-readiness issues identified in code review:
1. **Animation race condition** causing flaky split behavior (single global callback)
2. **Incomplete insurance implementation** (offer window not enforced, forfeit path missing)
3. **Untestable game logic** (payout/scoring math embedded in 1200-line `GameActions`)
4. **Production build issues** (dev mode hardcoded, console logs shipping to prod)
5. **Code quality** (no linting, no tests, duplicated state)

---

## Phase 0: Extract Pure Logic + Add Tests ✅ / ❌

**Goal**: Pull all game rules/math into testable modules with zero Babylon dependencies.

**Estimated Effort**: 4-6 hours

### Files to Create

- [ ] **`src/game/rules/HandEvaluator.ts`**
  - `calculateScore(cards: Card[]): { score: number, isSoft: boolean }`
  - `isBlackjack(cards: Card[]): boolean`
  - `isBust(cards: Card[]): boolean`

- [ ] **`src/game/rules/SplitRules.ts`**
  - `canSplit(hand: Card[], funds: number, bet: number, currentHandCount: number): boolean`
  - `isSplitAcesHand(hand: PlayerHandInfo): boolean`
  - `shouldAutoStandAfterSplit(hand: PlayerHandInfo): boolean`

- [ ] **`src/game/rules/Payouts.ts`**
  - `calculatePayout(hand: PlayerHandInfo, dealerScore: number, dealerHasBlackjack: boolean): number`
  - `calculateInsurancePayout(insuranceBet: number, dealerHasBlackjack: boolean): number`

- [ ] **`src/game/rules/DealerRules.ts`**
  - `shouldDealerHit(score: number, isSoft: boolean): boolean`

### Files to Modify

- [ ] **`Constants.ts`**
  - Add `DEALER_HITS_SOFT_17 = false` (configurable later)
  - Add `BLACKJACK_PAYOUT_RATIO = 1.5` (so payout = bet × 2.5)
  - Add `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO = 1.0` (split-aces 21 pays 1:1)

### Tests to Add (`src/game/rules/__tests__/`)

- [ ] **`HandEvaluator.test.ts`**
  - Soft aces (A+6=17 soft, A+6+5=12 hard)
  - Blackjack detection (A+K=21 blackjack, 7+7+7=21 not blackjack)
  - Bust detection (K+Q+5=25 bust)

- [ ] **`SplitRules.test.ts`**
  - Can split 8-8, can't split 8-9
  - Max hands limit (4 hands)
  - Insufficient funds blocks split

- [ ] **`Payouts.test.ts`**
  - Win: bet × 2
  - Loss: 0
  - Push: bet × 1
  - Natural blackjack: bet × 2.5
  - Split-aces 21: bet × 2 (not 2.5)
  - Insurance win: insuranceBet × 3 (original + 2:1 payout)
  - Insurance loss: 0

- [ ] **`DealerRules.test.ts`**
  - Dealer hits 16
  - Dealer stands on hard 17
  - Dealer stands on soft 17 (if `DEALER_HITS_SOFT_17 = false`)
  - Dealer hits soft 17 (if `DEALER_HITS_SOFT_17 = true`)

### Setup

- [ ] Install Jest: `npm install --save-dev jest @types/jest ts-jest`
- [ ] Add `jest.config.js`
- [ ] Add `"test": "jest"` to `package.json` scripts

---

## Phase 1: Promise-Based Animation Contract ✅ / ❌

**Goal**: Replace single `animationInProgress` flag with per-animation promises to fix split race condition.

**Estimated Effort**: 6-8 hours

### Root Cause
- `CardVisualizer` has one global `animationInProgress` boolean and one `onAnimationCompleteCallback`
- During split, N cards animate simultaneously; first to finish fires callback
- `GameActions` interprets single callback as "split done" and advances hand index before all cards land

### Solution
- Each animation returns `Promise<void>`
- `renderCards()` awaits `Promise.all(animations)`
- `GameActions.playerSplit()` awaits the animation before advancing

### Files to Modify

- [ ] **`CardVisualizer.ts`** (lines 50-800)
  - Delete `private animationInProgress: boolean`
  - Delete `private onAnimationCompleteCallback: (() => void) | null`
  - Add `private activeAnimations: Set<Promise<void>> = new Set()`
  - Change `createCardMesh()` to return `Promise<void>`
  - Change `animateFlip()` to return `Promise<void>`
  - Change `animateMeshToTransform()` to return `Promise<void>`
  - Change `renderCards()` to return `Promise<void>` and `await Promise.all(animationPromises)`
  - Update `isAnimationInProgress()` to `return this.activeAnimations.size > 0`
  - Delete `setOnAnimationCompleteCallback()`

- [ ] **`GameController.ts`** (lines 35, 112-128)
  - Delete `setOnAnimationCompleteCallback` call (line 35)
  - Delete `onVisualAnimationComplete()` method (lines 112-128)
  - Change `requestCardDealAnimation()` to `async` and `await this.cardVisualizer.createCardMesh(...)`
  - In constructor restoration block, `await this.cardVisualizer.renderCards(true)`

- [ ] **`GameActions.ts`** (lines 700-1000)
  - Add `private cardVisualizer: CardVisualizer` to constructor
  - Change `playerSplit()` to `async`
  - After logical split, replace `this.blackjackGame.notifyAnimationComplete()` with:
    ```typescript
    await this.cardVisualizer.renderCards(false);
    this.lastAction = LastAnimatedAction.None;
    this.proceedToNextActionOrEndGame();
    ```

- [ ] **`BlackjackGame.ts`** (lines 57-62, 100-119)
  - Delete `animationCompleteCallback` property
  - Delete `setAnimationCompleteCallback()` method
  - Delete `notifyAnimationComplete()` method
  - Add `getCardVisualizer(): CardVisualizer` (inject via setter from `GameController`)

- [ ] **`HandManager.ts`** (if flip callbacks exist)
  - Change `Card.flip()` to return `Promise<void>`
  - Await visual flip animation

### Testing
- [ ] Manual test: split 8-8, verify both hands animate fully before next hand activates
- [ ] Manual test: split A-A, verify one-card rule applies after animation completes
- [ ] Manual test: split 8-8, then split again (8-8-8-8), verify all 4 hands render correctly

---

## Phase 2: Complete Insurance Flow ✅ / ❌

**Goal**: Enforce offer window, show forfeit, collapse duplicated state.

**Estimated Effort**: 3-4 hours

### Current Issues
- Offer window not enforced (button can reappear after hit/stand)
- Forfeit path not explicit (no log/UI when insurance loses)
- State duplicated in `BlackjackGame` and `GameActions`

### Files to Modify

- [ ] **`BlackjackGame.ts`** (lines 45-46, 186-205)
  - Delete `insuranceTakenThisRound: boolean`
  - Delete `insuranceBetPlaced: number`
  - Change `isInsuranceAvailable()` to call `this.gameActions.isInsuranceOfferOpen()`

- [ ] **`GameActions.ts`** (lines 1053-1054, 400-600)
  - Rename `roundInsuranceTaken` → `insuranceOfferClosed: boolean`
  - Add `insuranceOfferOpen: boolean = false`
  - Add `isInsuranceOfferOpen(): boolean { return this.insuranceOfferOpen; }`
  - In `dealInitialCards()` (line ~300), after dealing 4 cards:
    ```typescript
    if (dealerUpCard.getRank() === Rank.Ace) {
      this.insuranceOfferOpen = true;
      console.log("[GameActions] Insurance offered.");
    }
    ```
  - In `playerTakeInsurance()` (line ~650):
    ```typescript
    this.insuranceOfferOpen = false;
    this.insuranceOfferClosed = true;
    ```
  - Add `playerDeclineInsurance()`:
    ```typescript
    this.insuranceOfferOpen = false;
    this.insuranceOfferClosed = true;
    console.log("[GameActions] Insurance declined.");
    ```
  - In `playerHit()`, `playerStand()`, `doubleDown()`, `playerSplit()`:
    ```typescript
    if (this.insuranceOfferOpen) {
      this.playerDeclineInsurance(); // Implicit decline
    }
    ```
  - In `dealerStand()` (line ~550), after determining dealer blackjack:
    ```typescript
    if (this.insuranceOfferClosed && !this.roundInsuranceTaken) {
      console.log("[GameActions] Insurance not taken. No payout.");
    }
    if (this.roundInsuranceTaken && !dealerHasBlackjack) {
      console.log("[GameActions] Insurance forfeited (dealer does not have blackjack).");
      // Funds already deducted when insurance was taken
    }
    ```

- [ ] **`GameActionUI.ts`** (lines 308, 351-353)
  - Change `showInsurance = this.game.isInsuranceAvailable()` to check `isInsuranceOfferOpen()`
  - (Optional) Add "Decline Insurance" button for explicit UX

- [ ] **`GameStorage.ts`** (lines 56-57, 104-114, 138-140)
  - Update save/load to use single source of truth from `GameActions`

### Testing
- [ ] Manual test: dealer shows Ace, insurance offered, take it, dealer has blackjack → pays 2:1
- [ ] Manual test: dealer shows Ace, insurance offered, decline, dealer has blackjack → lose bet
- [ ] Manual test: dealer shows Ace, insurance offered, hit (implicit decline), dealer busts → insurance not available
- [ ] Manual test: dealer shows Ace, insurance offered, take it, dealer doesn't have blackjack → forfeit insurance bet

---

## Phase 3: Structural Cleanup ✅ / ❌

**Goal**: Split `GameActions`, add logger, fix build config, add linting.

**Estimated Effort**: 4-5 hours

### Files to Create

- [ ] **`src/game/actions/DealingSequencer.ts`**
  - Extract: `dealInitialCards`, `dealCardToPlayer`, `dealCardToDealer`, deal queue logic

- [ ] **`src/game/actions/PlayerActions.ts`**
  - Extract: `playerHit`, `playerStand`, `doubleDown`, `playerSplit`, `playerTakeInsurance`

- [ ] **`src/game/actions/DealerAI.ts`**
  - Extract: `executeDealerTurn`, `dealerHit`, `dealerStand`

- [ ] **`src/game/actions/RoundSettlement.ts`**
  - Extract: settlement loop from `dealerStand`, calls `Payouts.calculatePayout`

- [ ] **`src/utils/Logger.ts`**
  - `Logger.debug()`, `Logger.info()`, `Logger.warn()`, `Logger.error()`
  - Respect `LOG_LEVEL` env var (default: `info` in prod, `debug` in dev)
  - Strip in production builds

### Files to Modify

- [ ] **`GameActions.ts`**
  - Becomes thin coordinator, delegates to above modules
  - Reduce from ~1200 lines to ~300 lines

- [ ] **`webpack.config.js`** → Split into 3 files:
  - `webpack.common.js` (shared config)
  - `webpack.dev.js` (dev server, source maps)
  - `webpack.prod.js` (minification, strip console.*, mode: 'production')
  - Use `webpack-merge` to combine

- [ ] **`package.json`**
  - Delete `"damn-simple-blackjack": "file:"`
  - Change `"build": "webpack --config webpack.prod.js"`
  - Add `"build:dev": "webpack --config webpack.dev.js"`
  - Add `"lint": "eslint src --ext .ts"`
  - Add `"lint:fix": "eslint src --ext .ts --fix"`
  - Add `"format": "prettier --write \"src/**/*.ts\""`

- [ ] **`tsconfig.json`**
  - Add `"noUnusedLocals": true`
  - Add `"noImplicitOverride": true`
  - Add `"exactOptionalPropertyTypes": true`

### Files to Create (Config)

- [ ] **`.eslintrc.json`**
  ```json
  {
    "parser": "@typescript-eslint/parser",
    "extends": [
      "eslint:recommended",
      "plugin:@typescript-eslint/recommended"
    ],
    "rules": {
      "no-console": "warn",
      "@typescript-eslint/no-explicit-any": "warn"
    }
  }
  ```

- [ ] **`.prettierrc.json`**
  ```json
  {
    "semi": true,
    "trailingComma": "es5",
    "singleQuote": false,
    "printWidth": 120,
    "tabWidth": 4
  }
  ```

### Dependencies to Install

- [ ] `npm install --save-dev webpack-merge`
- [ ] `npm install --save-dev eslint @typescript-eslint/parser @typescript-eslint/eslint-plugin`
- [ ] `npm install --save-dev prettier eslint-config-prettier`

### Testing
- [ ] Run `npm run build` → verify production bundle is minified, no source maps, no console logs
- [ ] Run `npm run lint` → verify no errors
- [ ] Run `npm run format` → verify code is formatted consistently

---

## House Rules (Pending Confirmation)

**Status**: ⏳ Awaiting user confirmation

1. **Dealer hits soft 17?**
   - [ ] Stand on soft 17 (default assumption)
   - [ ] Hit on soft 17

2. **Double after split?**
   - [ ] Yes (default assumption)
   - [ ] No

3. **Re-split aces?**
   - [ ] No (default assumption - one split only for aces)
   - [ ] Yes

4. **Blackjack payout?**
   - [ ] 3:2 (bet × 2.5) for natural blackjack ✓ (confirmed in code)
   - [ ] 1:1 (bet × 2) for split-aces 21 (needs implementation)

---

## Progress Tracking

### Phase 0: Extract Pure Logic + Add Tests
- **Status**: Not Started
- **Completed**: 0 / 9 tasks
- **Blockers**: Awaiting house rules confirmation

### Phase 1: Promise-Based Animation Contract
- **Status**: Not Started
- **Completed**: 0 / 5 files
- **Blockers**: Phase 0 must complete first

### Phase 2: Complete Insurance Flow
- **Status**: Not Started
- **Completed**: 0 / 4 files
- **Blockers**: Phase 1 must complete first

### Phase 3: Structural Cleanup
- **Status**: Not Started
- **Completed**: 0 / 8 tasks
- **Blockers**: Phase 2 must complete first

---

## Rollback Plan

Each phase is a working state. If issues arise:
1. **Phase 0**: Revert new files, restore original `GameActions` logic
2. **Phase 1**: Revert to callback-based animation (keep Phase 0 modules)
3. **Phase 2**: Revert insurance changes (keep Phases 0-1)
4. **Phase 3**: Revert structural split (keep Phases 0-2)

---

## Notes

- All console logs will be replaced with `Logger` calls in Phase 3
- Tests will use Jest with `ts-jest` for TypeScript support
- Animation promises will use native `Promise` (no external libs)
- Webpack prod build will use Terser to strip `console.*` and `Logger.debug()`

---

**Last Updated**: 2026-08-08 13:35 EST
