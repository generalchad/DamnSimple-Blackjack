# TASKS

Concrete, self-contained work items. `ROADMAP.md` says *what* to build and in
what order; this file says *how*, one task per commit. Tasks are written so a
contributor (human or model) can do one without designing anything new.

Only open work lives here. Finished tasks are moved, verbatim, to
`archive/TASKS-done.md` (history only; its file pointers may predate later
splits). Work that is built but not confirmed on screen is listed in section V.

**Urgent first:** none open. A task marked **[urgent]** goes ahead of
everything else in its section.

**Pick a task:** section B is ready for any contributor. Do not start a task
marked **[needs decision]** without the maintainer's answer. Section R is the
critical path; R1 must land before R5.

## How to work a task

1. Read `ENGINEERING.md` once (especially "Design priorities"), then only the
   `CONTEXT.md` sections a task names. Use the file map below to find code.
2. One task per commit. Do not fix "nearby" things; note them under **Found
   while working** at the end of this file instead.
3. Line numbers drift; find code by the function or type name given.
4. If the code does not match the task, or the task needs a design decision
   it does not state, **stop and ask**. Do not improvise.
5. Copy the pattern the task points at, preferring the recipes below. Leave
   the code more readable than you found it, within the task's scope. If no
   extension point fits, stop and ask rather than special-casing.
6. Done means: `npm test` and `npx tsc --noEmit` pass (plus `npm run build`
   when bundling could break), with new tests for new pure logic;
   `CONTEXT.md` updated where behavior changed, and the `ROADMAP.md` feature
   index where a feature's status changed; and the task's own "Done when"
   list.
7. Commit in the `ENGINEERING.md` style with the task id in parentheses
   (`refactor: route settlement through Payouts (R4)`). In the same commit,
   tick the box and move the task, verbatim, to the end of
   `archive/TASKS-done.md`.
8. **[needs human]** tasks need a check you cannot do (WebGL, timing, visual
   layout). Implement, list exactly what to check in the commit body, add a
   one-row summary to section V, and archive the task as in rule 7.

## File map

Where each kind of code lives. Paths are under the npm root,
`DamnSimple-Blackjack/`.

| To change... | Look in |
|--------------|---------|
| A hand's value, softness, blackjack, or bust | `src/game/rules/HandEvaluator.ts` |
| Split legality, split-aces behavior | `src/game/rules/SplitRules.ts` |
| Payout or insurance math | `src/game/rules/Payouts.ts` |
| Dealer hit/stand decision | `src/game/rules/DealerRules.ts` |
| Rule toggles and their defaults | `src/Constants.ts` (`Constants`), new `RulesConfig.ts` in M2 |
| A card's suit, rank, value, flip | `src/game/Card.ts` |
| The shoe, shuffle, draw, debug cards | `src/game/Deck.ts`, `src/game/HandManager.ts` |
| Round flow, bets, insurance, settlement | `src/game/GameActions.ts` |
| The facade the UI holds, hands, scores | `src/game/BlackjackGame.ts` |
| State and result enums | `src/game/GameState.ts` |
| Funds | `src/game/PlayerFunds.ts` |
| Save/load, localStorage keys, migration | `src/game/GameStorage.ts` |
| Boot, engine, scene switching, settings wiring | `src/index.ts` |
| Scene composition | `src/scenes/GameScene.ts` |
| Settings panel | `src/scenes/SettingsScene.ts` |
| Card meshes, layout, deal/flip animations | `src/scenes/components/CardVisualizer.ts` |
| Table, lights, camera, deck dispenser | `src/scenes/components/TableEnvironment.ts` |
| Model/view mediation, restoration | `src/scenes/components/GameController.ts` |
| Shared GUI helpers | `src/ui/BaseUI.ts` |
| UI composition | `src/ui/GameUI.ts` |
| Funds, bet, scores, result text | `src/ui/StatusUI.ts` |
| Sit down, new game, settings, leave | `src/ui/NavigationUI.ts` |
| Bet adjustment and confirm | `src/ui/BettingUI.ts` |
| Action buttons and their keys | `src/ui/GameActionUI.ts` (`ActionButtonDescriptor`) |
| Debug dialogs, prompt, confirm | `src/ui/factories/DialogFactory.ts` |
| Console commands, forced scenarios | `src/debug/DebugManager.ts` |
| Layout vectors (Babylon) | `src/scenes/LayoutConstants.ts` |
| Game rules tests | `src/game/rules/__tests__/` |
| Jest | `jest.config.js`, `tsconfig.jest.json` |
| TypeScript | `tsconfig.json` |
| Bundling and dev server | `webpack.config.js` |
| Scripts and dependencies | `package.json` |
| Documentation | `docs/` (this file, `CONTEXT`, `ENGINEERING`, `ROADMAP`, `TOOLS`) |

Ids (`F-xx`, `Mx`, `Dx`, task ids): never renumber one.

### Recipe: a new pure rule

1. Add a function or a small class to the owning module in
   `src/game/rules/`. It takes values, returns a value, and imports no
   Babylon, DOM, storage, or scene module.
2. If the rule depends on a toggle, take `RulesConfig` as a parameter (M2).
   Do not read a mutable global.
3. Add a test in `src/game/rules/__tests__/` that fails if the rule is wrong.
   Build cards with `new Card(...)` and `setFaceUp`.
4. Adopt it at the live call site in the same commit, and delete the old
   inline branch. A rule with no caller is not done.

### Recipe: a new house-rule toggle

1. `src/Constants.ts`: the value and its comment.
2. `src/game/rules/RulesConfig.ts`: a field with the same meaning and a
   default that reads `Constants`.
3. The rule module: read `config.field` instead of `Constants.field`.
4. The call site: pass the config (the default is fine).
5. Tests: one with the toggle on and one with it off, asserting different
   observable results.
6. `CONTEXT.md` section 9 and `ROADMAP.md` M2: the enforcement status.

### Recipe: a new player action or button

1. `src/game/rules/`: the rule, if the action has one.
2. `src/game/GameActions.ts`: a public method that guards state, mutates, and
   persists; then `src/game/BlackjackGame.ts` delegates to it.
3. `src/ui/GameActionUI.ts`: a row in `ActionButtonDescriptor` (id, text,
   key, color, action), a field for the button, and a branch in `update()`.
   Choose a key not already in the table.
4. `readme.md`: the player-facing control, in the Controls section.
5. Tests for the rule; a manual row in section V for the button and key.

### Recipe: a new persisted field

1. `src/game/GameStorage.ts`: a `STORAGE_KEY_*` constant, the save call, and
   the load path. Give a missing value a safe default for old saves.
2. `LoadedGameState`: the optional field.
3. `GameActions.loadGameState`: apply the default and restore it.
4. `CONTEXT.md` section 7 and `ROADMAP.md` D6 if the compatibility rule
   changes.
5. A test or a documented manual check for `save -> reload -> value survives`.
   Do not clear unrelated keys.

### Recipe: a new debug command

1. `src/debug/DebugManager.ts`: a public method with a short JSDoc.
2. Add it to `help()` in the same style as its neighbours.
3. If it belongs in the debug menu, add a button in
   `DebugMenuDialog` (`src/ui/factories/DialogFactory.ts`).
4. It may read or write the model directly; debug code is allowed to be
   impolite, but it must not become a second production path.
5. `TOOLS.md` section 2 only if the command is a recipe worth remembering.

### Recipe: a new visual animation step

Target state after M4. Before M4, do not add a new step to the callback
chain; extend `LastAnimatedAction` only if a task explicitly asks.

1. `src/game/animation.ts`: a method on `AnimationSink` that returns
   `Promise<void>`.
2. `CardVisualizer`: implement it, track the promise in `activeAnimations`,
   and resolve only when the visual is complete.
3. `GameActions`: `await` the sink call before advancing the model.
4. Tests: assert the model does not advance until the fake sink resolves.
5. A manual row in section V for the visual itself.

### Recipe: a rule test

1. Import from `../HandEvaluator`, `../SplitRules`, `../Payouts`, or
   `../DealerRules`; import `Card`, `Suit`, `Rank`.
2. Build the smallest hand that distinguishes the behavior. For a payout,
   pass a `HandForPayout` literal; do not construct `BlackjackGame`.
3. Assert both the value and, where relevant, the reason (`isSoft`, the
   payout total, the legal/illegal split).
4. If a test would pass with the branch deleted, it has no discriminating
   power. Rewrite it or delete it (`ROADMAP.md` M0 caveats).

---

## B. Code health (any contributor)

Each is small and behavior-preserving unless it says otherwise.

- [ ] **B1. Stop reading an unset `window.gameController`.**
  `GameActionUI.isGameBusy()` reads `window.gameController`, but nothing
  assigns it, so `isAnimating` is always false. Choose one:
  - pass an `isAnimating: () => boolean` callback from `GameUI` (preferred),
  - or assign `(window as any).gameController = this` in `GameScene`.
  Remove the other path. Do not add a second global.
  - Done when: `rg "window.gameController" src` has one owner; the action
    buttons block while a deal animates. **[needs human]** check: start a
    hand and click Hit repeatedly during the deal; it must not queue extra
    hits.

- [ ] **B2. Delete dead code.** `src/scenes/MainMenuScene.ts` is not imported
  by the running app, and `PlayerFunds.instance` is never read. Delete both,
  plus any import left behind. Do not delete `ScoreCalculator` here; R3 owns
  it because its call sites must migrate first.
  - Done when: `rg "MainMenuScene|PlayerFunds\.instance" src` returns
    nothing and `npx tsc --noEmit` passes.

- [ ] **B3. Settle the default deck count.**
  `Constants.DEFAULT_NUM_DECKS` is `6`; `GameStorage.loadNumDecks()` returns
  `1`. The confirmed default is `6` (`ROADMAP.md` open question 8). Make
  `GameStorage.loadNumDecks()` fall back to `Constants.DEFAULT_NUM_DECKS` (`6`)
  when nothing is stored or when the stored value is invalid, and add a
  load-default test.
  - Done when: a fresh browser profile starts with `6` decks, and a valid saved
    value still wins.

- [ ] **B4. Remove the direct `onAnimationComplete` call in `playerTakeInsurance`.**
  `playerTakeInsurance` calls `saveGameState()`, then
  `notifyAnimationComplete()` (a controller UI update), then
  `onAnimationComplete()` directly (the logical `InsuranceTaken` completion).
  The pair does different work, but the direct dispatcher call bypasses the
  normal path and makes the flow harder to follow. Either let the normal
  completion path handle `InsuranceTaken`, or add a comment naming why it
  cannot. Do not change the save order.
  - Done when: taking insurance logs one completion, the UI updates once, and
    a reload after taking it restores the stake. **[needs human]** check:
    Dealer Ace -> take insurance -> reload; the stake and offer state survive.

- [ ] **B5. Save the new round after its hands and bet exist.**
  `GameActions.startNewGame` calls `setGameState(GameState.Dealing, true, true)`
  before it clears the dealer hand, creates hand 0, sets `currentBet`, and
  deducts the bet. The first save of the round therefore captures `Dealing`
  with the previous round's hands (or no hands) and the previous bet. A reload
  during the initial deal can restore stale cards and leave the game stuck in
  `Dealing`; with no hands at all, the invalid-save path can clear state.
  Move the first save to after the new hands and bet exist, or save explicitly
  once the four-card queue is built. Do not save on every individual deal.
  - Done when: a reload during the initial deal restores either a clean
    `Betting`/`Initial` state or a consistent `Dealing` state with the new
    hand and bet; it never restores the previous round's cards. Add a storage
    test if `GameStorage` can be exercised under Jest, otherwise record the
    row in section V.

## R. Rules integration (ROADMAP M1)

Complete in order. R1 unblocks R5.

- [ ] **R1. Widen the score pipeline to carry softness.**
  `BlackjackGame.getPlayerScore()`, `getPlayerScoreForHand()`,
  `getDealerScore()`, and `getDealerFullScore()` return a bare `number`, so
  nothing in the running game computes `isSoft`. Add `HandScore` accessors
  (for example `getPlayerHandScore()`, `getDealerFullHandScore()`) that call
  `HandEvaluator.calculateScore`, and keep the numeric accessors as `.score`
  wrappers so existing callers do not all change at once.
  - Done when: a caller can ask for softness without recomputing a hand, the
    numeric API is unchanged, and a test covers soft/hard Aces.
  - Files: `src/game/BlackjackGame.ts`, `src/game/rules/HandEvaluator.ts`.

- [ ] **R2. Replace every `ScoreCalculator` call site.**
  Use `HandEvaluator.calculateScore(cards).score`. The call sites are in
  `BlackjackGame`, `GameActions`, `StatusUI`, `DialogFactory`,
  `CardVisualizer`, and `DebugManager`; find them with
  `rg "calculateHandValue" src`. Keep the existing face-up filtering for the
  dealer's visible score.
  - Done when: `rg "calculateHandValue" src` returns only the definition in
    `ScoreCalculator.ts`; R3 deletes that file.
  - Do not combine this with any behavior change; it is a mechanical swap.

- [ ] **R3. Delete `src/game/ScoreCalculator.ts`.**
  Acceptance criterion, not a nice-to-have.
  - Done when: the file is gone, no import references it, and `npm test` plus
    `npx tsc --noEmit` pass.

- [ ] **R4. Route settlement through `Payouts.calculatePayout`.**
  The live settlement paths are `dealerStand`, `completeDealerHit`,
  `checkInitialBlackjack`, and `DebugManager.forceWin`. For each hand, compute
  the dealer score and `dealerHasBlackjack` once, call
  `Payouts.calculatePayout(hand, dealerScore, dealerHasBlackjack)`, and add
  the returned total. Delete the `bet * 2.5` in `checkInitialBlackjack` and
  the `bet * 2` / `bet` literals in the settlement branches.
  - Done when: no payout literal remains outside `Payouts`; a natural pays
    3:2 from `BLACKJACK_PAYOUT_RATIO`; a win, loss, push, dealer bust, and
    both-blackjack case each have a test. **[needs human]** check one full
    round at each outcome.

- [ ] **R5. Route the dealer turn through `DealerRules.shouldDealerHit`.**
  Unblocked by R1. `executeDealerTurn` currently compares the score only.
  Read the dealer's `HandScore`, call `shouldDealerHit(score, isSoft)`, and
  update the JSDoc that still says "hit if score < 17".
  - Done when: the dealer stands on soft 17 by default, the soft-17 case has
    a test once H4 lands, and no dealer branch reads `Constants` directly.

- [ ] **R6. Route insurance payout through `Payouts.calculateInsurancePayout`.**
  `resolveInsurance` computes `stake * (1 + INSURANCE_PAYOUT_RATIO)` inline.
  Replace it with the rule call, and keep the forfeit branch explicit in the
  same change (I4 owns the message).
  - Done when: `rg "INSURANCE_PAYOUT_RATIO" src/game/GameActions.ts` returns
    nothing and an insurance win/loss test covers both branches.

- [ ] **R7. Collapse the dealer-blackjack checks.**
  There are four: three `dealerHasBlackjack` checks plus the natural check in
  `checkInitialBlackjack`. They are **not** equivalent: the check in
  `resolveInsurance` also requires a face-up Ace. Per `ROADMAP.md` open
  question 3, any two-card 21 is a dealer natural (`HandEvaluator.isBlackjack(dealerHand)`),
  while the face-up Ace requirement belongs only to the insurance offer gate.
  Add a regression test before collapsing, then replace all four checks with
  `HandEvaluator.isBlackjack(dealerHand)`.
  - Done when: one implementation remains and a test covers a dealer Ace
    with a ten-value hole card, and the reverse order.

- [ ] **R8. Reconcile `BlackjackGame.canSplit` with `SplitRules.canSplit`.**
  The live version also requires `GameState.PlayerTurn` and
  `!activeHandInfo.isResolved`. Recommended layering: `SplitRules.canSplit`
  owns the rule (pair, funds, hand count, re-split Aces); `BlackjackGame.canSplit`
  owns the context gate (turn state, resolution) and delegates.
  - Done when: the rule function is the only place that checks the pair,
    funds, and count; `BlackjackGame.canSplit` has no duplicated pair check;
    tests cover both the gate and the rule.

- [ ] **R9. Replace the two split-aces auto-stand checks.**
  They live in `dealCardToHand` and in the `DealToSplitHand` arm of
  `onAnimationComplete`. Call `SplitRules.shouldAutoStandAfterSplit`.
  - Done when: the rule is the only place that decides auto-stand, and a test
    covers a split-Ace hand with two cards versus a normal hand with two.

- [ ] **R10. Route `DebugManager`'s forced payouts through the settlement path.**
  `DebugManager.forceWin` adds `bet * 2` directly. Either call
  `Payouts.calculatePayout` or, better, set the hand result and let the normal
  settlement run. Do not leave a fifth copy of payout math.
  - Done when: `rg "bet \* 2" src` returns only the rules and tests.

## H. House rules (ROADMAP M2)

- [ ] **H1. Add `RulesConfig` with `Constants` as its default.**
  A new `src/game/rules/RulesConfig.ts` with a `RulesConfig` interface and a
  `DEFAULT_RULES_CONFIG` object. Include only rule values: dealer stand score,
  dealer hits soft 17, blackjack payout ratio, split-aces payout ratio,
  double-after-split, re-split Aces, max split hands, insurance bet and
  payout ratios. Do not add UI or layout values.
  - Done when: the object is frozen or readonly, its fields mirror the
    `Constants` names, and a test asserts the defaults.

- [ ] **H2. Inject `RulesConfig` into `DealerRules`.**
  `shouldDealerHit(score, isSoft, config = DEFAULT_RULES_CONFIG)`.
  - Done when: the module no longer imports `Constants`, and both soft-17
    states are testable.

- [ ] **H3. Inject `RulesConfig` into `SplitRules` and wire re-split Aces.**
  `canSplit(cards, funds, bet, currentHandCount, config)`. A hand with
  `isSplitAces` may not be split again when `ALLOW_RESPLIT_ACES` is false.
  Add the hand identity to the input or pass a `SplitHandLike`.
  - Done when: a split-Ace pair cannot be re-split by default, the toggle
    changes the result in a test, and R8's layering still holds.

- [ ] **H4. Inject `RulesConfig` into `Payouts`. [needs decision]**
  `calculatePayout(hand, dealerScore, dealerHasBlackjack, config)` and
  `calculateInsurancePayout(stake, dealerHasBlackjack, config)`. Decide H7
  (derive `isBlackjack` or trust the caller) in the same change.
  - Done when: the module no longer imports `Constants`, and the payout
    tests pass the config explicitly where the toggle matters.

- [ ] **H5. Wire `ALLOW_DOUBLE_AFTER_SPLIT` into the double-down gate.**
  Add a pure rule (for example `SplitRules.canDoubleDown(hand, isSplitHand,
  funds, config)`) and call it from `GameActions.doubleDown`. Decide how a
  hand knows it came from a split: a persisted `isSplitHand` field on
  `PlayerHandInfo` is clearer than inferring from `playerHands.length > 1`.
  - Done when: with `ALLOW_DOUBLE_AFTER_SPLIT = false`, the Double button is
    hidden/disabled for a split hand and `doubleDown()` returns false; with
    it true, both work. `GameActionUI.update` must read the same rule, not a
    second copy. Add tests for both.

- [ ] **H6. Add the missing soft-17 test. [needs decision]**
  Unblocked by H2. With `DEALER_HITS_SOFT_17 = true`, a soft 17 hits; with
  `false`, it stands. If the confirmed rule is "stands on soft 17", keep the
  default false and test the true branch only to prove the toggle works.
  - Done when: both branches have a test and the rule comment matches.

- [ ] **H7. Fix `Payouts.calculatePayout`'s caller contract.**
  It trusts `hand.isBlackjack`. A migrated split-aces 21 with the flag set
  would silently pay 2.5x. Either derive blackjack internally from
  `HandEvaluator.isBlackjack(hand.cards)` or add an explicit contract test
  that fails if the flag disagrees with the cards.
  - Done when: a test sets `isBlackjack` inconsistently and the chosen
    behavior is asserted.

- [ ] **H8. Resolve the split-aces payout branch.**
  `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO` is `1.0`, and the fallback winnings
  ratio is also `1.0`, so the branch in `calculatePayout` cannot change a
  result; its test would pass with the branch deleted. Either make the
  constant meaningfully differ or delete the branch. Rewrite the test so it
  fails if the choice is reversed.
  - Done when: the test discriminates and `CONTEXT.md` section 9 says what
    the game actually pays.

- [ ] **H9. Delete `SplitRules.isSplitAcesHand`.**
  It is a bare property read, untested and unused. Delete it and its test if
  one exists.
  - Done when: `rg "isSplitAcesHand" src` returns nothing.

- [ ] **H10. Add a house-rule matrix test.**
  One test per confirmed rule, each toggling the rule and asserting a
  different outcome: soft 17, double after split, re-split Aces, 3:2 natural,
  split-aces 21. This is the proof that M2 is finished.
  - Done when: the matrix passes and each test fails when its toggle is
    inverted.

## I. Insurance (ROADMAP M3)

- [ ] **I1. Replace the four insurance fields with three.**
  In `GameActions`, use `insuranceOfferOpen`, `insuranceOfferResolved`, and
  `insuranceBetAmount`. Remove `roundInsuranceTaken` and
  `roundInsuranceBetAmount`. Remove the public `insuranceTakenThisRound` and
  `insuranceBetPlaced` from `BlackjackGame`; expose accessors from
  `GameActions` and update `StatusUI` and `DebugManager`.
  - Done when: `rg "insuranceTakenThisRound|insuranceBetPlaced|roundInsurance"`
    returns nothing outside a migration/compat test.

- [ ] **I2. Open the offer when the dealer shows an Ace.**
  Open it once the initial deal is complete, in `checkInitialBlackjack` (the
  plan's `dealInitialCards` name does not exist), before entering
  `PlayerTurn`. Do not open it on a later hand or after a split.
  - Done when: `isInsuranceOfferOpen()` is true only for a dealer Ace on the
    initial two-card hand, and a test covers the non-Ace case.

- [ ] **I3. Add an explicit decline and refactor the implicit ones.**
  Add `playerDeclineInsurance()` that resolves the offer without moving
  funds. In `playerHit`, `playerStand`, `doubleDown`, and `playerSplit`,
  call it instead of setting a flag. Do not call it when the offer is already
  resolved.
  - Done when: declining once closes the offer for the round, and taking any
    action closes it exactly once.

- [ ] **I4. Make the forfeit path explicit.**
  When the dealer has no blackjack, `resolveInsurance` should record and log
  that the stake was forfeited, not silently drop it. Decide whether the
  result is a UI message, a `GameResult`, or both; keep it out of the payout
  math.
  - Done when: the manual matrix's forfeit row shows a message and the
    funds match the stake loss.

- [ ] **I5. Drive the insurance button and add Decline.**
  `GameActionUI.update` should use `isInsuranceOfferOpen()` for visibility
  and enabled state. Add a Decline button to `ActionButtonDescriptor` with a
  free key (suggest `D`), and update `readme.md` Controls.
  - Done when: the button appears only while the offer is open; Decline and
    `D` both close it; no duplicate `isInsuranceAvailable()` call remains.

- [ ] **I6. Persist the offer-resolved fact.**
  Add `insuranceOfferResolved` to the saved state and `LoadedGameState`,
  defaulting to `false` for old saves. Keep reading the old
  `insuranceTaken` key as a fallback. Do not clear a save that lacks the new
  field.
  - Done when: save -> reload mid-offer preserves "declined" versus "never
    offered", and an old-shape save still loads.

- [ ] **I7. Add the insurance tests.**
  Unit: offer opens only on a dealer Ace; closes on take; closes on decline;
  closes on hit/stand/double/split; save/load mid-offer preserves the
  declined state; a forfeit does not pay. Keep pure parts in `Payouts` and
  state transitions in a testable helper if `GameActions` still needs
  storage.
  - Done when: the tests pass and each fails if its guard is removed.

## A. Animation contract (ROADMAP M4)

Do these in order. A1-A3 can land as behavior-preserving plumbing; A4 is the
switch-over and should be one commit.

- [ ] **A1. Define `AnimationSink`.**
  A new `src/game/animation.ts` (no Babylon imports) with the narrow methods
  the model needs: `cardDealt(card, indexInHand, isPlayer, handIndex,
  faceUp): Promise<void>`, `renderCards(): Promise<void>`, and any flip
  method the split path needs. `GameActions` and `BlackjackGame` depend on
  this interface, not on `CardVisualizer`.
  - Done when: `rg "CardVisualizer" src/game` returns nothing.

- [ ] **A2. Make the visualizer's promises mean completion.**
  `CardVisualizer`:
  - `activeAnimations: Set<Promise<void>>`;
  - `createCardMesh()` resolves after the deal animation, not after the
    material load;
  - `animateCardDealing()`, `animateFlip()`, and `animateMeshToTransform()`
    return the promise that resolves on animation end;
  - `renderCards()` returns `Promise<void>` and awaits every card's promise;
  - `isAnimationInProgress()` reads `activeAnimations.size > 0`;
  - the `setTimeout(..., 10)` calls are removed.
  - Done when: a caller can `await` a card landing, and no completion depends
    on `isPrimaryAnimation`.

- [ ] **A3. Teach `GameController` to implement the sink.**
  Pass an adapter built from `CardVisualizer` to `GameActions`; `cardDealt`
  awaits `createCardMesh`, `renderCards` awaits the visualizer. Remove the
  `setOnAnimationCompleteCallback` wiring. Keep `onHandModified` for UI
  refreshes.
  - Done when: the controller has no animation-complete callback and no
    reentrancy guard.

- [ ] **A4. Convert `GameActions` to `async` flow.**
  Delete `LastAnimatedAction`, `onAnimationComplete`, `_postRevealCallback`,
  `_postSplitAnimationCallback`, `dealQueue` callback chaining, and the
  `validPrecedingActions` guard. `startNewGame`, `processDealQueue`,
  `dealCardToHand`, `playerSplit`, `executeDealerTurn`, and
  `proceedToNextActionOrEndGame` become `async` and await the sink. Update the
  callers that use a return value: `GameUI.onConfirmBet`,
  `GameUI.onNewGameRequest`, `GameController`, and `DebugManager.startNewGame`.
  - Done when: a split awaits every card before advancing the hand index, and
    the only sequencing is `await`.

- [ ] **A5. Remove the model's animation callback.**
  Delete `BlackjackGame.animationCompleteCallback`,
  `setAnimationCompleteCallback()`, and `notifyAnimationComplete()`. Replace
  `notifyCardDealt` with the sink call. Keep `onHandModified` if the UI still
  needs it; a sink render may make it redundant, in which case delete it too.
  - Done when: `rg "notifyAnimationComplete|AnimationCompleteCallback" src`
    returns nothing.

- [ ] **A6. Make `Card.flip` awaitable.**
  `Card.flip(): Promise<void>`; `HandManager`'s fan-out awaits each listener
  (or returns `Promise.all`); `CardVisualizer`'s flip handler awaits
  `animateFlip`. Update `setFaceUp` callers: it stays synchronous because it
  does not notify.
  - Done when: awaiting `flip()` means the flip finished, and restoration
    does not use `flip()` for initial state.

- [ ] **A7. Simplify save/reload restoration.**
  Remove the `setTimeout(..., 100)` hole-card repair in `GameController`.
  Restore the model, build the scene, then run the normal awaited sequence.
  - Done when: reload into `DealerTurn` and into a split hand needs no
    timeout, and the manual restore rows pass.

- [ ] **A8. Remove the timing hacks and guards.**
  `rg "setTimeout|isProcessingVisualComplete|isProcessingGameActionComplete|validPrecedingActions"`
  should find nothing in the animation path. Keep `setTimeout` only where a
  browser API genuinely needs a deferral (for example a dialog after layout),
  and comment why.
  - Done when: the search returns only justified uses.

- [ ] **A9. Add a fake-sink sequencing test.**
  If `GameActions` can be constructed without `localStorage` (inject a
  storage port, or test a smaller sequencing helper), use a fake
  `AnimationSink` whose promises resolve on command and assert that a split
  does not advance until every card resolves. If storage coupling blocks it,
  note that under **Found while working** and keep the manual matrix.
  - Done when: the test exists or the blocker is recorded with a follow-up
    task.

## S. Structural cleanup and tooling (ROADMAP M5)

- [ ] **S1. Upgrade TypeScript to 5.x.**
  Update `typescript`, `ts-jest` if needed, and both tsconfigs. Fix the new
  errors; do not silence them with `any`. Do this before S8 and S9.
  - Done when: `npx tsc --noEmit`, `npm test`, and `npm run build` pass on
    the new version.

- [ ] **S2. Split `GameActions`.**
  Create `src/game/actions/DealingSequencer.ts` (initial deal, deal to a
  hand, queue), `PlayerActions.ts` (hit, stand, double, split, insurance),
  `DealerAI.ts` (dealer turn, hit, stand), and `RoundSettlement.ts`
  (settlement, delegating to `Payouts`). `GameActions` keeps the state,
  bet, and public entry points and delegates.
  - Done when: `GameActions` is a coordinator and each new module has a
    single reason to change. Preserve the awaited flow from M4.

- [ ] **S3. Add `src/utils/Logger.ts`.**
  `debug` / `info` / `warn` / `error`, level-gated, stripped in production.
  Replace `console.*` in production paths. Keep bootstrap errors and
  `DebugManager` output as console calls.
  - Done when: `rg "console\." src --glob '!src/utils/Logger.ts'
    --glob '!src/debug/**'` is close to empty and the build strips debug
    logs.

- [ ] **S4. Split the webpack config.**
  `webpack.common.js`, `webpack.dev.js`, `webpack.prod.js`, joined with
  `webpack-merge`. Dev keeps the dev server and source maps; prod sets
  `mode: 'production'`, a real `devtool` (or none), and a smaller bundle.
  - Done when: `npm run build` is materially smaller, `npm start` still hot
    reloads, and the production bundle has no inline source map.

- [ ] **S5. Add the missing npm scripts.**
  `build:dev`, `lint`, `lint:fix`, `format`, `typecheck`, `test:watch`,
  `test:coverage`. Decide `dev` versus `start` and make `readme.md` use the
  real name.
  - Done when: every script in `readme.md` exists and runs.

- [ ] **S6. Tighten `tsconfig.json`.**
  Add `noUnusedLocals`, `noImplicitOverride`, and
  `exactOptionalPropertyTypes`; add an `exclude` for `__tests__` so the app
  program and webpack type-check do not include tests. Fix the fallout.
  - Done when: `npx tsc --noEmit` passes and `tsconfig.jest.json` still
    type-checks the tests.

- [ ] **S7. Add a coverage gate.**
  `jest.config.js`: deduplicate the overlapping `testMatch` globs and add
  `coverageThreshold`. Start with a threshold that reflects reality after
  M1-M4; do not set 80% over dead modules and call it done.
  - Done when: `npm run test:coverage` fails when coverage drops below the
    threshold and passes on the current tree.

- [ ] **S8. Add ESLint. [needs decision]**
  Decide ESLint 8 (`.eslintrc.json`) or 9 (flat `eslint.config.js`) first
  (`ROADMAP.md` open question 6). Rules: `no-console: warn`,
  `@typescript-eslint/no-explicit-any: warn`, and the recommended
  TypeScript set. Do not add a rule the current tree cannot pass; fix or
  defer it explicitly.
  - Done when: `npm run lint` is clean.

- [ ] **S9. Add Prettier.**
  `.prettierrc.json`: `semi: true`, `printWidth: 120`, `tabWidth: 4`,
  `singleQuote: false`. Add `eslint-config-prettier` so the two do not
  fight. Format the tree in its own commit, then keep it.
  - Done when: `npm run format` changes nothing on a clean tree.

- [ ] **S10. Sync the docs and keep the changelog current.**
  Update `readme.md` to point at `docs/`, remove duplicated status prose that
  now lives in `ROADMAP.md`, and record each release in `CHANGELOG.md`
  (`[Unreleased]` while work is open).
  - Done when: `readme.md` has no stale link, `CHANGELOG.md` names the
    current version, and every doc fact has one home.

- [ ] **S11. Add CI (ROADMAP M6).**
  A workflow that runs `npm ci`, `npx tsc --noEmit`, `npm run lint`,
  `npm test`, `npm run test:coverage`, and `npm run build`.
  - Done when: a pull request runs every gate and a red gate blocks merge.

## C. Reusable "Damn Simple" core (ROADMAP M7)

Keep general-purpose table/card building blocks free of Blackjack-specific
rules so future "Damn Simple" games can reuse them directly (D12).

- [ ] **C1. Move Blackjack rank valuation into `HandEvaluator`.**
  `Card.getValue()` currently hardcodes Blackjack values (`11` for Ace, `10`
  for face cards). Add `HandEvaluator.getCardValue(card)` (or rank valuation in
  `HandEvaluator`), route `HandEvaluator.calculateScore` and
  `SplitRules.canSplit` through it, and either remove `Card.getValue()` or
  deprecate it until no caller remains.
  - Done when: `Card.ts` holds only suit, rank, face-up state, and flip
    notification, and `rg "getValue\(" src` returns only `HandEvaluator` (or
    nothing if removed), with unit tests covering all ranks.

- [ ] **C2. Extract generic `KeyValueStorage` from `GameStorage`.**
  Create `src/core/storage/KeyValueStorage.ts` with a prefix-configurable
  wrapper over `localStorage` (`getString`, `setString`, `getNumber`,
  `setNumber`, `getBoolean`, `setBoolean`, `getJSON`, `setJSON`, `remove`,
  `clearPrefix`). Refactor `GameStorage` to delegate raw storage reads/writes
  to `KeyValueStorage` while preserving every existing `damnSimpleBlackjack_`
  key and migration behavior (D6).
  - Done when: `GameStorage` owns only Blackjack schema/keys, `KeyValueStorage`
    has unit tests with a fake storage backend, and old saves still load.

- [ ] **C3. Decouple `PlayerFunds` from static `GameStorage`.**
  Allow `PlayerFunds` to accept an optional `FundsStorage` port (`loadFunds`,
  `saveFunds`) defaulting to `GameStorage`.
  - Done when: `PlayerFunds` can be instantiated and unit-tested in Jest's
    `node` environment without `localStorage`, and `BlackjackGame` continues to
    work with the default port.

- [ ] **C4. Create `src/core/` barrel and import-boundary test.**
  Re-export the game-agnostic modules (`Card`, `Suit`, `Rank`, `Deck`,
  `HandManager`, `PlayerFunds`, `KeyValueStorage`, `AnimationSink`, `Logger`)
  from `src/core/index.ts`, and add a Jest test that scans imports in
  `src/core/` (and its re-exported primitives) to assert none import
  `BlackjackGame`, `GameActions`, or `src/game/rules/`.
  - Done when: the barrel compiles, the boundary test passes, and `CONTEXT.md`
    documents `src/core/`.

## P. Installable app and packaging (ROADMAP M8)

Deliver the game as an installable PWA first, with `dist/` kept self-contained
for Tauri (desktop) and Capacitor (mobile) wrappers (D13).

- [ ] **P1. Add Web App Manifest and app icons.**
  Create `public/manifest.webmanifest` (`name`, `short_name`,
  `display: "standalone"`, `orientation: "landscape"`, `background_color`,
  `theme_color`, and icon entries), generate/include the standard icon sizes,
  link the manifest in `index.html`, and copy it in the webpack build.
  - Done when: `npm run build` outputs `manifest.webmanifest` and icons in
    `dist/`, and `index.html` links them with relative paths.

- [ ] **P2. Add offline Service Worker.**
  Create a lightweight service worker (`sw.js`) that precaches the app shell
  (`index.html`, `bundle.js`, `manifest.webmanifest`, `assets/cid.js`) and
  serves cached assets offline. Register it in `src/index.ts` only in
  production builds (`process.env.NODE_ENV === "production"` or protocol check)
  so dev-server hot reload is unaffected.
  - Done when: `npm run build` outputs `sw.js`, and serving `dist/` works
    offline after the initial load (**[needs human]** check in DevTools
    Application -> Offline).

- [ ] **P3. Standalone & mobile viewport polish.**
  Update `index.html` with `viewport-fit=cover`, standalone meta tags, and CSS
  rules (`user-select: none`, `touch-action: none`, `overscroll-behavior: none`,
  safe-area padding) so installed desktop/mobile windows feel native.
  - Done when: long-press/pinch on mobile or touch screens does not select text
    or zoom the page (**[needs human]** check).

- [ ] **P4. Relative asset paths for native wrapper compatibility.**
  Ensure `webpack` `output.publicPath` uses `""` or `"./"` and `index.html`
  references `assets/cid.js` and `bundle.js` relatively rather than with a
  leading `/`, so `dist/` runs identically from a subfolder, a static server,
  Tauri (`tauri://`), or Capacitor (`capacitor://`).
  - Done when: no leading `/` asset path remains in `index.html` or webpack
    output, and `npm run build` + `npm start` both load `cid.js` and the bundle.

## V. Awaiting manual check

Built but not confirmed on screen. Add a row when a **[needs human]** task
lands; record the date and result when someone checks it. A row here is not a
bug report; it is an unverified claim.

| Area | What to check | How | Status |
|------|---------------|-----|--------|
| Split 8-8 | Both hands animate fully before the next hand activates; the active hand is correct | `debug.debugStartSplitHand()`, play both hands | Not recorded |
| Split A-A | Each Ace gets exactly one card and auto-stands; a 21 pays 1:1 | `debug.debugStartSplitHand()` with Aces, or set the deck | Not recorded |
| Four hands | Split to four hands and play them through; no card is lost or duplicated | `debug.setDeckToTwos()`, split repeatedly | Not recorded |
| Double after split | A split hand can double under the confirmed rule; the stake and payout are correct | Split, then Double | Not recorded |
| Insurance take | Offer appears only on a dealer Ace; taking deducts half the bet; a dealer blackjack pays 2:1 | `debug.debugStartInsuranceHand()`, take | Not recorded |
| Insurance decline | Declining closes the offer for the round and does not move funds | Same scenario, decline | Not recorded |
| Insurance forfeit | Dealer has no blackjack; the stake is lost and the loss is surfaced | Same scenario, dealer non-blackjack | Not recorded |
| Insurance implicit close | Hit/Stand/Double/Split closes the offer; it does not reappear | Dealer Ace, then act | Not recorded |
| Save/reload mid-hand | Funds, hands, dealer, active hand, and insurance state restore; no cards duplicate | Play, reload, continue | Not recorded |
| Save/reload during the initial deal | No stale cards from the previous round; the game does not get stuck in `Dealing` | Start a hand, reload while the four cards deal | Not recorded |
| Save/reload mid-offer | "Declined" does not become "never offered" after reload | Reload after declining insurance | Not recorded |
| Settings round trip | Quality and UI scale survive leaving and returning to the table | Change both, leave, return | Not recorded |
| Production bundle | `dist/` runs from a static server; no debug console noise; size is reasonable | `npm run build`, serve `dist/` | Not recorded |

## Found while working

Note anything out of scope here instead of fixing it in the current task.
Include the file or symbol, what you saw, and why it matters.

- `.gitignore` ignores `package-lock.json`, so dependency resolution is not
  reproducible and CI cannot use `npm ci`. Consider tracking the lockfile and
  switching the install step; this is a tooling decision, not a docs change.
