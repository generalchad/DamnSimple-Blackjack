# TASKS DONE

Finished tasks, moved here verbatim from `TASKS.md`. History only; its file
pointers may predate later splits. Add newest entries at the end.

- [x] **B1. Stop reading an unset `window.gameController`.**
  `GameActionUI.isGameBusy()` reads `window.gameController`, but nothing
  assigns it, so `isAnimating` is always false. Choose one:
  - pass an `isAnimating: () => boolean` callback from `GameUI` (preferred),
  - or assign `(window as any).gameController = this` in `GameScene`.
  Remove the other path. Do not add a second global.
  - Done when: `rg "window.gameController" src` has one owner; the action
    buttons block while a deal animates. **[needs human]** check: start a
    hand and click Hit repeatedly during the deal; it must not queue extra
    hits.

- [x] **B3. Settle the default deck count.**
  `Constants.DEFAULT_NUM_DECKS` is `6`; `GameStorage.loadNumDecks()` returns
  `1`. The confirmed default is `6` (`ROADMAP.md` open question 8). Make
  `GameStorage.loadNumDecks()` fall back to `Constants.DEFAULT_NUM_DECKS` (`6`)
  when nothing is stored or when the stored value is invalid, and add a
  load-default test.
  - Done when: a fresh browser profile starts with `6` decks, and a valid saved
    value still wins.

- [x] **R1. Widen the score pipeline to carry softness.**
  `BlackjackGame.getPlayerScore()`, `getPlayerScoreForHand()`,
  `getDealerScore()`, and `getDealerFullScore()` return a bare `number`, so
  nothing in the running game computes `isSoft`. Add `HandScore` accessors
  (for example `getPlayerHandScore()`, `getDealerFullHandScore()`) that call
  `HandEvaluator.calculateScore`, and keep the numeric accessors as `.score`
  wrappers so existing callers do not all change at once.
  - Done when: a caller can ask for softness without recomputing a hand, the
    numeric API is unchanged, and a test covers soft/hard Aces.
  - Files: `src/game/BlackjackGame.ts`, `src/game/rules/HandEvaluator.ts`.

- [x] **R2. Replace every `ScoreCalculator` call site.**
  Use `HandEvaluator.calculateScore(cards).score`. The call sites are in
  `BlackjackGame`, `GameActions`, `StatusUI`, `DialogFactory`,
  `CardVisualizer`, and `DebugManager`; find them with
  `rg "calculateHandValue" src`. Keep the existing face-up filtering for the
  dealer's visible score.
  - Done when: `rg "calculateHandValue" src` returns only the definition in
    `ScoreCalculator.ts`; R3 deletes that file.
  - Do not combine this with any behavior change; it is a mechanical swap.

- [x] **R8. Reconcile `BlackjackGame.canSplit` with `SplitRules.canSplit`.**
  The live version also requires `GameState.PlayerTurn` and
  `!activeHandInfo.isResolved`. Recommended layering: `SplitRules.canSplit`
  owns the rule (pair, funds, hand count, re-split Aces); `BlackjackGame.canSplit`
  owns the context gate (turn state, resolution) and delegates.
  - Done when: the rule function is the only place that checks the pair,
    funds, and count; `BlackjackGame.canSplit` has no duplicated pair check;
    tests cover both the gate and the rule.

- [x] **H1. Add `RulesConfig` with `Constants` as its default.**
  A new `src/game/rules/RulesConfig.ts` with a `RulesConfig` interface and a
  `DEFAULT_RULES_CONFIG` object. Include only rule values: dealer stand score,
  dealer hits soft 17, blackjack payout ratio, split-aces payout ratio,
  double-after-split, re-split Aces, max split hands, insurance bet and
  payout ratios. Do not add UI or layout values.
  - Done when: the object is frozen or readonly, its fields mirror the
    `Constants` names, and a test asserts the defaults.

- [x] **C2. Extract generic `KeyValueStorage` from `GameStorage`.**
  Create `src/core/storage/KeyValueStorage.ts` with a prefix-configurable
  wrapper over `localStorage` (`getString`, `setString`, `getNumber`,
  `setNumber`, `getBoolean`, `setBoolean`, `getJSON`, `setJSON`, `remove`,
  `clearPrefix`). Refactor `GameStorage` to delegate raw storage reads/writes
  to `KeyValueStorage` while preserving every existing `damnSimpleBlackjack_`
  key and migration behavior (D6).
  - Done when: `GameStorage` owns only Blackjack schema/keys, `KeyValueStorage`
    has unit tests with a fake storage backend, and old saves still load.

- [x] **R4. Route settlement through `Payouts.calculatePayout`.**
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

- [x] **R10. Route `DebugManager`'s forced payouts through the settlement path.**
  `DebugManager.forceWin` adds `bet * 2` directly. Either call
  `Payouts.calculatePayout` or, better, set the hand result and let the normal
  settlement run. Do not leave a fifth copy of payout math.
  - Done when: `rg "bet \* 2" src` returns only the rules and tests.

- [x] **H2. Inject `RulesConfig` into `DealerRules`.**
  `shouldDealerHit(score, isSoft, config = DEFAULT_RULES_CONFIG)`.
  - Done when: the module no longer imports `Constants`, and both soft-17
    states are testable.

- [x] **H6. Add the missing soft-17 test. [needs decision]**
  Unblocked by H2. With `DEALER_HITS_SOFT_17 = true`, a soft 17 hits; with
  `false`, it stands. If the confirmed rule is "stands on soft 17", keep the
  default false and test the true branch only to prove the toggle works.
  - Done when: both branches have a test and the rule comment matches.

- [x] **C3. Decouple `PlayerFunds` from static `GameStorage`.**
  Allow `PlayerFunds` to accept an optional `FundsStorage` port (`loadFunds`,
  `saveFunds`) defaulting to `GameStorage`.
  - Done when: `PlayerFunds` can be instantiated and unit-tested in Jest's
    `node` environment without `localStorage`, and `BlackjackGame` continues to
    work with the default port.

- [x] **R5. Route the dealer turn through `DealerRules.shouldDealerHit`.**
  Unblocked by R1. `executeDealerTurn` currently compares the score only.
  Read the dealer's `HandScore`, call `shouldDealerHit(score, isSoft)`, and
  update the JSDoc that still says "hit if score < 17".
  - Done when: the dealer stands on soft 17 by default, the soft-17 case has
    a test once H4 lands, and no dealer branch reads `Constants` directly.

- [x] **R6. Route insurance payout through `Payouts.calculateInsurancePayout`.**
  `resolveInsurance` computes `stake * (1 + INSURANCE_PAYOUT_RATIO)` inline.
  Replace it with the rule call, and keep the forfeit branch explicit in the
  same change (I4 owns the message).
  - Done when: `rg "INSURANCE_PAYOUT_RATIO" src/game/GameActions.ts` returns
    nothing and an insurance win/loss test covers both branches.

- [x] **R7. Collapse the dealer-blackjack checks.**
  There are four: three `dealerHasBlackjack` checks plus the natural check in
  `checkInitialBlackjack`. They are **not** equivalent: the check in
  `resolveInsurance` also requires a face-up Ace. Per `ROADMAP.md` open
  question 3, any two-card 21 is a dealer natural (`HandEvaluator.isBlackjack(dealerHand)`),
  while the face-up Ace requirement belongs only to the insurance offer gate.
  Add a regression test before collapsing, then replace all four checks with
  `HandEvaluator.isBlackjack(dealerHand)`.
  - Done when: one implementation remains and a test covers a dealer Ace
    with a ten-value hole card, and the reverse order.

- [x] **R9. Replace the two split-aces auto-stand checks.**
  They live in `dealCardToHand` and in the `DealToSplitHand` arm of
  `onAnimationComplete`. Call `SplitRules.shouldAutoStandAfterSplit`.
  - Done when: the rule is the only place that decides auto-stand, and a test
    covers a split-Ace hand with two cards versus a normal hand with two.

- [x] **H3. Inject `RulesConfig` into `SplitRules` and wire re-split Aces.**
  `canSplit(cards, funds, bet, currentHandCount, config)`. A hand with
  `isSplitAces` may not be split again when `ALLOW_RESPLIT_ACES` is false.
  Add the hand identity to the input or pass a `SplitHandLike`.
  - Done when: a split-Ace pair cannot be re-split by default, the toggle
    changes the result in a test, and R8's layering still holds.

- [x] **H9. Delete `SplitRules.isSplitAcesHand`.**
  It is a bare property read, untested and unused. Delete it and its test if
  one exists.
  - Done when: `rg "isSplitAcesHand" src` returns nothing.

- [x] **P3. Standalone & mobile viewport polish.**
  Update `index.html` with `viewport-fit=cover`, standalone meta tags, and CSS
  rules (`user-select: none`, `touch-action: none`, `overscroll-behavior: none`,
  safe-area padding) so installed desktop/mobile windows feel native.
  - Done when: long-press/pinch on mobile or touch screens does not select text
    or zoom the page (**[needs human]** check).

- [x] **P4. Relative asset paths for native wrapper compatibility.**
  Ensure `webpack` `output.publicPath` uses `""` or `"./"` and `index.html`
  references `assets/cid.js` and `bundle.js` relatively rather than with a
  leading `/`, so `dist/` runs identically from a subfolder, a static server,
  Tauri (`tauri://`), or Capacitor (`capacitor://`).
  - Done when: no leading `/` asset path remains in `index.html` or webpack
    output, and `npm run build` + `npm start` both load `cid.js` and the bundle.

- [x] **B2. Delete dead code.** `src/scenes/MainMenuScene.ts` is not imported
  by the running app, and `PlayerFunds.instance` is never read. Delete both,
  plus any import left behind. Do not delete `ScoreCalculator` here; R3 owns
  it because its call sites must migrate first.
  - Done when: `rg "MainMenuScene|PlayerFunds\.instance" src` returns
    nothing and `npx tsc --noEmit` passes.

- [x] **R3. Delete `src/game/ScoreCalculator.ts`.**
  Acceptance criterion, not a nice-to-have.
  - Done when: the file is gone, no import references it, and `npm test` plus
    `npx tsc --noEmit` pass.

- [x] **C1. Move Blackjack rank valuation into `HandEvaluator`.**
  `Card.getValue()` currently hardcodes Blackjack values (`11` for Ace, `10`
  for face cards). Add `HandEvaluator.getCardValue(card)` (or rank valuation in
  `HandEvaluator`), route `HandEvaluator.calculateScore` and
  `SplitRules.canSplit` through it, and either remove `Card.getValue()` or
  deprecate it until no caller remains.
  - Done when: `Card.ts` holds only suit, rank, face-up state, and flip
    notification, and `rg "getValue\(" src` returns only `HandEvaluator` (or
    nothing if removed), with unit tests covering all ranks.

- [x] **H4. Inject `RulesConfig` into `Payouts`. [needs decision]**
  `calculatePayout(hand, dealerScore, dealerHasBlackjack, config)` and
  `calculateInsurancePayout(stake, dealerHasBlackjack, config)`. Decide H7
  (derive `isBlackjack` or trust the caller) in the same change.
  - Done when: the module no longer imports `Constants`, and the payout
    tests pass the config explicitly where the toggle matters.

- [x] **H7. Fix `Payouts.calculatePayout`'s caller contract.**
  It trusts `hand.isBlackjack`. A migrated split-aces 21 with the flag set
  would silently pay 2.5x. Either derive blackjack internally from
  `HandEvaluator.isBlackjack(hand.cards)` or add an explicit contract test
  that fails if the flag disagrees with the cards.
  - Done when: a test sets `isBlackjack` inconsistently and the chosen
    behavior is asserted.

- [x] **H8. Resolve the split-aces payout branch.**
  `SPLIT_ACES_BLACKJACK_PAYOUT_RATIO` is `1.0`, and the fallback winnings
  ratio is also `1.0`, so the branch in `calculatePayout` cannot change a
  result; its test would pass with the branch deleted. Either make the
  constant meaningfully differ or delete the branch. Rewrite the test so it
  fails if the choice is reversed.
  - Done when: the test discriminates and `CONTEXT.md` section 9 says what
    the game actually pays.

- [x] **A1. Define `AnimationSink`.**
  A new `src/game/animation.ts` (no Babylon imports) with the narrow methods
  the model needs: `cardDealt(card, indexInHand, isPlayer, handIndex,
  faceUp): Promise<void>`, `renderCards(): Promise<void>`, and any flip
  method the split path needs. `GameActions` and `BlackjackGame` depend on
  this interface, not on `CardVisualizer`.
  - Done when: `rg "CardVisualizer" src/game` returns nothing.

- [x] **P1. Add Web App Manifest and app icons.**
  Create `public/manifest.webmanifest` (`name`, `short_name`,
  `display: "standalone"`, `orientation: "landscape"`, `background_color`,
  `theme_color`, and icon entries), generate/include the standard icon sizes,
  link the manifest in `index.html`, and copy it in the webpack build.
  - Done when: `npm run build` outputs `manifest.webmanifest` and icons in
    `dist/`, and `index.html` links them with relative paths.

- [x] **C4. Create `src/core/` barrel and import-boundary test.**
  Re-export the game-agnostic modules (`Card`, `Suit`, `Rank`, `Deck`,
  `HandManager`, `PlayerFunds`, `KeyValueStorage`, `AnimationSink`, `Logger`)
  from `src/core/index.ts`, and add a Jest test that scans imports in
  `src/core/` (and its re-exported primitives) to assert none import
  `BlackjackGame`, `GameActions`, or `src/game/rules/`.
  - Done when: the barrel compiles, the boundary test passes, and `CONTEXT.md`
    documents `src/core/`.

- [x] **P2. Add offline Service Worker.**
  Create a lightweight service worker (`sw.js`) that precaches the app shell
  (`index.html`, `bundle.js`, `manifest.webmanifest`, `assets/cid.js`) and
  serves cached assets offline. Register it in `src/index.ts` only in
  production builds (`process.env.NODE_ENV === "production"` or protocol check)
  so dev-server hot reload is unaffected.
  - Done when: `npm run build` outputs `sw.js`, and serving `dist/` works
    offline after the initial load (**[needs human]** check in DevTools
    Application -> Offline).

- [x] **B4. Remove the direct `onAnimationComplete` call in `playerTakeInsurance`.**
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

- [x] **B5. Save the new round after its hands and bet exist.**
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

- [x] **H5. Wire `ALLOW_DOUBLE_AFTER_SPLIT` into the double-down gate.**
  Add a pure rule (for example `SplitRules.canDoubleDown(hand, isSplitHand,
  funds, config)`) and call it from `GameActions.doubleDown`. Decide how a
  hand knows it came from a split: a persisted `isSplitHand` field on
  `PlayerHandInfo` is clearer than inferring from `playerHands.length > 1`.
  - Done when: with `ALLOW_DOUBLE_AFTER_SPLIT = false`, the Double button is
    hidden/disabled for a split hand and `doubleDown()` returns false; with
    it true, both work. `GameActionUI.update` must read the same rule, not a
    second copy. Add tests for both.

- [x] **H10. Add a house-rule matrix test.**
  One test per confirmed rule, each toggling the rule and asserting a
  different outcome: soft 17, double after split, re-split Aces, 3:2 natural,
  split-aces 21. This is the proof that M2 is finished.
  - Done when: the matrix passes and each test fails when its toggle is
    inverted.

- [x] **A2. Make the visualizer's promises mean completion.**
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

- [x] **I1. Replace the four insurance fields with three.**
  In `GameActions`, use `insuranceOfferOpen`, `insuranceOfferResolved`, and
  `insuranceBetAmount`. Remove `roundInsuranceTaken` and
  `roundInsuranceBetAmount`. Remove the public `insuranceTakenThisRound` and
  `insuranceBetPlaced` from `BlackjackGame`; expose accessors from
  `GameActions` and update `StatusUI` and `DebugManager`.
  - Done when: `rg "insuranceTakenThisRound|insuranceBetPlaced|roundInsurance"`
    returns nothing outside a migration/compat test.

- [x] **I2. Open the offer when the dealer shows an Ace.**
  Open it once the initial deal is complete, in `checkInitialBlackjack` (the
  plan's `dealInitialCards` name does not exist), before entering
  `PlayerTurn`. Do not open it on a later hand or after a split.
  - Done when: `isInsuranceOfferOpen()` is true only for a dealer Ace on the
    initial two-card hand, and a test covers the non-Ace case.

- [x] **I3. Add an explicit decline and refactor the implicit ones.**
  Add `playerDeclineInsurance()` that resolves the offer without moving
  funds. In `playerHit`, `playerStand`, `doubleDown`, and `playerSplit`,
  call it instead of setting a flag. Do not call it when the offer is already
  resolved.
  - Done when: declining once closes the offer for the round, and taking any
    action closes it exactly once.

- [x] **I4. Make the forfeit path explicit.**
  When the dealer has no blackjack, `resolveInsurance` should record and log
  that the stake was forfeited, not silently drop it. Decide whether the
  result is a UI message, a `GameResult`, or both; keep it out of the payout
  math.
  - Done when: the manual matrix's forfeit row shows a message and the
    funds match the stake loss.

- [x] **I5. Drive the insurance button and add Decline.**
  `GameActionUI.update` should use `isInsuranceOfferOpen()` for visibility
  and enabled state. Add a Decline button to `ActionButtonDescriptor` with a
  free key (suggest `D`), and update `readme.md` Controls.
  - Done when: the button appears only while the offer is open; Decline and
    `D` both close it; no duplicate `isInsuranceAvailable()` call remains.

- [x] **I6. Persist the offer-resolved fact.**
  Add `insuranceOfferResolved` to the saved state and `LoadedGameState`,
  defaulting to `false` for old saves. Keep reading the old
  `insuranceTaken` key as a fallback. Do not clear a save that lacks the new
  field.
  - Done when: save -> reload mid-offer preserves "declined" versus "never
    offered", and an old-shape save still loads.

- [x] **I7. Add the insurance tests.**
  Unit: offer opens only on a dealer Ace; closes on take; closes on decline;
  closes on hit/stand/double/split; save/load mid-offer preserves the
  declined state; a forfeit does not pay. Keep pure parts in `Payouts` and
  state transitions in a testable helper if `GameActions` still needs
  storage.
  - Done when: the tests pass and each fails if its guard is removed.

- [x] **A3. Teach `GameController` to implement the sink.**
  Pass an adapter built from `CardVisualizer` to `GameActions`; `cardDealt`
  awaits `createCardMesh`, `renderCards` awaits the visualizer. Remove the
  `setOnAnimationCompleteCallback` wiring. Keep `onHandModified` for UI
  refreshes.
  - Done when: the controller has no animation-complete callback and no
    reentrancy guard.

- [x] **A4. Convert `GameActions` to `async` flow.**
  Delete `LastAnimatedAction`, `onAnimationComplete`, `_postRevealCallback`,
  `_postSplitAnimationCallback`, `dealQueue` callback chaining, and the
  `validPrecedingActions` guard. `startNewGame`, `processDealQueue`,
  `dealCardToHand`, `playerSplit`, `executeDealerTurn`, and
  `proceedToNextActionOrEndGame` become `async` and await the sink. Update the
  callers that use a return value: `GameUI.onConfirmBet`,
  `GameUI.onNewGameRequest`, `GameController`, and `DebugManager.startNewGame`.
  - Done when: a split awaits every card before advancing the hand index, and
    the only sequencing is `await`.

- [x] **A5. Remove the model's animation callback.**
  Delete `BlackjackGame.animationCompleteCallback`,
  `setAnimationCompleteCallback()`, and `notifyAnimationComplete()`. Replace
  `notifyCardDealt` with the sink call. Keep `onHandModified` if the UI still
  needs it; a sink render may make it redundant, in which case delete it too.
  - Done when: `rg "notifyAnimationComplete|AnimationCompleteCallback" src`
    returns nothing.

- [x] **A6. Make `Card.flip` awaitable.**
  `Card.flip(): Promise<void>`; `HandManager`'s fan-out awaits each listener
  (or returns `Promise.all`); `CardVisualizer`'s flip handler awaits
  `animateFlip`. Update `setFaceUp` callers: it stays synchronous because it
  does not notify.
  - Done when: awaiting `flip()` means the flip finished, and restoration
    does not use `flip()` for initial state.

- [x] **A7. Simplify save/reload restoration.**
  Remove the `setTimeout(..., 100)` hole-card repair in `GameController`.
  Restore the model, build the scene, then run the normal awaited sequence.
  - Done when: reload into `DealerTurn` and into a split hand needs no
    timeout, and the manual restore rows pass.

- [x] **A8. Remove the timing hacks and guards.**
  `rg "setTimeout|isProcessingVisualComplete|isProcessingGameActionComplete|validPrecedingActions"`
  should find nothing in the animation path. Keep `setTimeout` only where a
  browser API genuinely needs a deferral (for example a dialog after layout),
  and comment why.
  - Done when: the search returns only justified uses.

- [x] **A9. Add a fake-sink sequencing test.**
  If `GameActions` can be constructed without `localStorage` (inject a
  storage port, or test a smaller sequencing helper), use a fake
  `AnimationSink` whose promises resolve on command and assert that a split
  does not advance until every card resolves. If storage coupling blocks it,
  note that under **Found while working** and keep the manual matrix.
  - Done when: the test exists or the blocker is recorded with a follow-up
    task.

- [x] **S4. Split the webpack config.**
  `webpack.common.js`, `webpack.dev.js`, `webpack.prod.js`, joined with
  `webpack-merge`. Dev keeps the dev server and source maps; prod sets
  `mode: 'production'`, a real `devtool` (or none), and a smaller bundle.
  - Done when: `npm run build` is materially smaller, `npm start` still hot
    reloads, and the production bundle has no inline source map.

- [x] **S7. Add a coverage gate.**
  `jest.config.js`: deduplicate the overlapping `testMatch` globs and add
  `coverageThreshold`. Start with a threshold that reflects reality after
  M1-M4; do not set 80% over dead modules and call it done.
  - Done when: `npm run test:coverage` fails when coverage drops below the
    threshold and passes on the current tree.

- [x] **S11. Add CI (ROADMAP M6).**
  A workflow that runs `npm ci`, `npx tsc --noEmit`, `npm run lint`,
  `npm test`, `npm run test:coverage`, and `npm run build`.
  - Done when: a pull request runs every gate and a red gate blocks merge.

- [x] **S2. Split `GameActions`.**
  Create `src/game/actions/DealingSequencer.ts` (initial deal, deal to a
  hand, queue), `PlayerActions.ts` (hit, stand, double, split, insurance),
  `DealerAI.ts` (dealer turn, hit, stand), and `RoundSettlement.ts`
  (settlement, delegating to `Payouts`). `GameActions` keeps the state,
  bet, and public entry points and delegates.
  - Done when: `GameActions` is a coordinator and each new module has a
    single reason to change. Preserve the awaited flow from M4.

- [x] **S3. Add `src/utils/Logger.ts`.**
  `debug` / `info` / `warn` / `error`, level-gated, stripped in production.
  Replace `console.*` in production paths. Keep bootstrap errors and
  `DebugManager` output as console calls.
  - Done when: `rg "console\." src --glob '!src/utils/Logger.ts'
    --glob '!src/debug/**'` is close to empty and the build strips debug
    logs.

- [x] **S10. Sync the docs and keep the changelog current.**
  Update `readme.md` to point at `docs/`, remove duplicated status prose that
  now lives in `ROADMAP.md`, and record each release in `CHANGELOG.md`
  (`[Unreleased]` while work is open).
  - Done when: `readme.md` has no stale link, `CHANGELOG.md` names the
    current version, and every doc fact has one home.

- [x] **S1. Upgrade TypeScript to 5.x.**
  Update `typescript`, `ts-jest` if needed, and both tsconfigs. Fix the new
  errors; do not silence them with `any`. Do this before S8 and S9.
  - Done when: `npx tsc --noEmit`, `npm test`, and `npm run build` pass on
    the new version.

- [x] **S6. Tighten `tsconfig.json`.**
  Add `noUnusedLocals`, `noImplicitOverride`, and
  `exactOptionalPropertyTypes`; add an `exclude` for `__tests__` so the app
  program and webpack type-check do not include tests. Fix the fallout.
  - Done when: `npx tsc --noEmit` passes and `tsconfig.jest.json` still
    type-checks the tests.

- [x] **S5. Add the missing npm scripts.**
  `build:dev`, `lint`, `lint:fix`, `format`, `typecheck`, `test:watch`,
  `test:coverage`. Decide `dev` versus `start` and make `readme.md` use the
  real name.
  - Done when: every script in `readme.md` exists and runs.

- [x] **S8. Add ESLint. [needs decision]**
  Decide ESLint 8 (`.eslintrc.json`) or 9 (flat `eslint.config.js`) first
  (`ROADMAP.md` open question 6). Rules: `no-console: warn`,
  `@typescript-eslint/no-explicit-any: warn`, and the recommended
  TypeScript set. Do not add a rule the current tree cannot pass; fix or
  defer it explicitly.
  - Done when: `npm run lint` is clean.

- [x] **S9. Add Prettier.**
  `.prettierrc.json`: `semi: true`, `printWidth: 120`, `tabWidth: 4`,
  `singleQuote: false`. Add `eslint-config-prettier` so the two do not
  fight. Format the tree in its own commit, then keep it.
  - Done when: `npm run format` changes nothing on a clean tree.

- [x] **G2. Track the lockfile. [1.0] [intern]**
  `.gitignore` lists `package-lock.json`, so installs are not reproducible and the
  CI fallback to `npm install` always runs. Remove that line, commit the lockfile,
  and reduce the CI install step to `npm ci`.
  - Done when: `npm ci` works from a clean clone and CI uses it.

- [x] **W1. Fix `ENGINEERING.md`. [1.0] [intern] [agent]**
  Section 1 says lint and coverage are future and there is no CI. Section 2 names
  dead code that is gone. Section 6 lists gotchas for removed code:
  `LastAnimatedAction`, the global callback, `window.gameController`, four insurance
  fields, the deck-count mismatch, and the 70 MiB build.
  - Done when: every gotcha left is true today.

- [x] **W2. Fix `CONTEXT.md`. [1.0] [intern] [agent]**
  Section 2's "no recorded manual pass", the section 3 diagram (`LastAnimatedAction`,
  rules "imported only by their tests"), section 5's `GameController` callbacks,
  "Insurance today", and the glossary's "target state" entries are all out of date.
  - Done when: a reader following the code finds no contradiction in sections 2 to 7.

- [x] **W3. Fix `TOOLS.md`. [1.0] [intern] [agent]**
  Section 1 says scripts are future. Section 4 debugs a callback that no longer
  exists; rewrite it around `AnimationSink` and `activeAnimations`. Section 5's size
  note is out of date.
  - Done when: every command and symbol in the file exists.

- [x] **W4. Fix `ROADMAP.md` leftovers and the `TASKS.md` recipes. [1.0] [intern] [agent]**
  In `ROADMAP.md`: section 9's risks about dead tests, the animation race, and the 70
  MiB build, and open question 7. In this file: the file-map row that mentions a new
  `RulesConfig.ts`, the "before M4" intro of the animation recipe, and M2 references
  in the recipes.
  - Done when: both are free of future tense about finished work.

- [x] **G1. Merge to `main` and run CI for the first time. [1.0] [maintainer]**
  `origin/main` is at 2026-08-18. Open a pull request from `finish-s9-prettier`,
  fix whatever CI finds, and merge. CI only runs on pushes to `main` and on pull
  requests.
  - Done when: a green CI run exists on `main`.

- [x] **T1. Share the test helpers. [intern] [agent]**
  `MemoryStorage` is copied in `AnimationSequencing.test.ts` and `Insurance.test.ts`.
  Move it and `ControllableAnimationSink` to `src/game/__tests__/helpers.ts`, which
  `testMatch` will not run as a test.
  - Done when: `rg "class MemoryStorage" src` has one hit and all tests pass.

- [x] **L2. Resume a round restored in `Dealing`. [1.0] [senior] [agent]**
  A reload during the initial deal restores `Dealing` with an empty hand and
  nothing restarts it. `startNewGame` refuses that state, so the save stays stuck
  across reloads. Move the restore branches out of the `GameController` constructor
  into a new `GameActions.resumeRestoredRound()`, so Jest can test them. The
  controller calls it after `renderCards(true)`. Add a `Dealing` branch that sets
  the deal flags and runs `runInitialDealSequence`. The stake stays deducted; do
  not refund it.
  - Done when: a new test, `ReloadMidAnimation.test.ts`, reloads during the deal
    and reaches `PlayerTurn` or `GameOver` with no change to funds from the
    reload; a save already stuck in `Dealing` recovers; section V's "during the
    initial deal" row is re-run.
- [x] **L7. Stop cutting off half-dollars on load. [1.0] [junior] [agent]**
  `GameStorage.loadFunds`, the bet load, and the insurance stake load use
  `parseInt`, so $1022.50 reloads as $1022 and a $7.50 stake pays $2 short. Read
  these with `KeyValueStorage.getNumber`. Keep the existing invalid-value handling.
  - Done when: `GameStorage.test.ts` round-trips 1022.5 as funds and 7.5 as a
    stake, and an old whole-number save loads unchanged.

- [x] **T2. Test `Deck`. [intern]**
  Coverage was 44% on 2026-11-01. Cover the card count for 1 and 6 decks, that a
  shuffle keeps the same cards, the reshuffle below `MIN_CARDS_BEFORE_SHUFFLE`,
  `findAndDrawCard`, and `setDeckToTwos`.
  - Done when: `Deck.ts` is above 90% lines.

- [x] **T3. Test `Card` and `HandManager`. [intern]**
  Cover `flip` and its callback, `setFaceUp` not notifying, `toString`, flip fan-out
  to several listeners, `removeCardFlipCallback`, and `refreshDeckIfNeeded`.
  - Done when: both files are above 90% lines.

- [x] **L4. Make Reset Funds work. [1.0] [junior]**
  `Game.resetFunds` needs `gameScene`, which is always null while Settings is
  open, so the button does nothing. Settings is the only caller. Write
  `GameStorage.saveFunds(Constants.DEFAULT_FUNDS)` instead; the game scene reloads
  funds from storage when Settings closes.
  - Done when: **[needs human]** Settings, Reset Funds, confirm, Back shows
    `DEFAULT_FUNDS`, and the value survives a reload.

- [x] **L1. Disable Settings while a round is moving. [1.0] [junior]**
  `NavigationUI.update` always enables `settingsButton`, and opening Settings
  disposes the scene while `GameActions` is still awaiting it. Pass the
  `isAnimating` flag from `GameUI.update` into `NavigationUI.update`. Disable and
  dim the button during `Dealing` and `DealerTurn`, while animating, and while
  `GameActions.isActionCurrentlyInProgress()` is true.
  - Done when: **[needs human]** Settings cannot be opened during a deal, a hit
    animation, or the dealer's turn, and still opens in `Betting`, `PlayerTurn`,
    and `GameOver`.

- [x] **L3. Save the card and the stake before awaiting the animation. [1.0] [senior] [agent]**
  Depends on `L2`. `dealCardToHand` changes a hand and then awaits without saving.
  Reproduced results of a reload mid-animation:
  - Double-down: funds keep the deduction but the bet reverts, so the stake is
    lost ($1000, bet $100, double, reload: funds $800, bet $100).
  - Split Aces: both hands restore with one card and `canHit: false`, so
    `GameActionUI.update` shows no buttons and the round is stuck.
  - Hit: the card is forgotten, so a reload undoes a bust.

  Fix: add `saveGameState` to `DealingSequencerCoordinator` and call it in
  `dealCardToHand` after the card joins the hand and before `await cardDealt`. In
  `PlayerActions.doubleDown`, set `isResolved = true` and `canHit = false` before
  dealing. Teach `resumeRestoredRound` three cases: partial hands in `Dealing`
  (skip the steps already dealt), a resolved active hand (call
  `proceedToNextActionOrEndGame`), and a one-card active hand (deal its second
  card, then `evaluateSplitHandAfterDeal`).
  - Done when: `ReloadMidAnimation.test.ts` reloads at each await of a deal, hit,
    double, split, split-aces deal, and dealer draw, and in each case funds plus
    stakes are conserved, no restored `PlayerTurn` lacks a legal action, and a hit
    cannot be undone. Old saves still load (D6).

- [x] **L6. Render the fourth split hand. [1.0] [junior]**
  `CardVisualizer` uses `renderingGroupId = handDisplayIndex + 1`, and Babylon's
  `RenderingManager.MAX_RENDERINGGROUPS` defaults to 4, so groups stop at 3. Set
  it to `Constants.MAX_SPLIT_HANDS + 1` in `src/index.ts` before any `Scene` is
  created, with a comment saying why.
  - Done when: **[needs human]** `debug.setDeckToTwos()`, split to four hands, and
    all four render while active and while waiting. Section V's "Four hands" row
    is re-run.

- [x] **X4. Show chips on the table. [junior]**
  Add a view-only `BetVisualizer` in `src/scenes/components/` that reads each hand's
  `bet` and draws chip stacks by denomination. The denomination math is a pure
  function with a test.
  - Done when: **[needs human]** chips match the bet through double and split.
- [x] **MP1. Extract pure insurance eligibility and cost rules. [junior] [agent]**
  Depends on: none. Read: `CONTEXT.md` section 4 (Insurance), `src/game/actions/PlayerActions.ts`, `src/game/rules/RulesConfig.ts`.
  - **Files:** create `src/game/rules/InsuranceRules.ts` and `src/game/rules/__tests__/InsuranceRules.test.ts`; edit `src/game/actions/PlayerActions.ts`.
  - **Spec:** Follow "Recipe: a new pure rule" (`D1`, `D2`). Export pure functions:
    - `isInsuranceEligible(params: { playerHandCount: number; activeHandIndex: number; activeHandCards: readonly Card[]; dealerHand: readonly Card[]; offerAlreadyResolved: boolean }): boolean` — returns true iff `!offerAlreadyResolved`, `playerHandCount === 1`, `activeHandIndex === 0`, `activeHandCards.length === 2`, `!HandEvaluator.isBlackjack([...activeHandCards])`, `dealerHand.length === 2`, and the face-up dealer card (`dealerHand.find(c => c.isFaceUp())`) has `Rank.Ace`.
    - `calculateInsuranceCost(handBet: number, config: RulesConfig = DEFAULT_RULES_CONFIG): number` — returns `handBet * config.INSURANCE_BET_RATIO`.
    - Adopt both functions in `PlayerActions.openInsuranceOfferIfEligible` and `PlayerActions.playerTakeInsurance`, deleting the inline condition and inline ratio multiplication.
  - **Tests:** Cover dealer Ace upcard vs non-Ace upcard, face-down Ace hole card (ineligible), player natural 21 (ineligible), >1 hand after split (ineligible), 3-card hand (ineligible), already-resolved offer (ineligible), and custom `INSURANCE_BET_RATIO` override.
  - **Done when:** All gates pass in `DamnSimple-Blackjack/`, existing `Insurance.test.ts` passes unchanged, and `PlayerActions.ts` has no duplicated insurance eligibility check.

- [x] **MP2. Extract pure hand outcome evaluation rule. [junior] [agent]**
  Depends on: none. Read: `CONTEXT.md` section 4, `src/game/rules/Payouts.ts`, `src/game/actions/RoundSettlement.ts`, `src/game/actions/DealingSequencer.ts`.
  - **Files:** create `src/game/rules/HandOutcome.ts` and `src/game/rules/__tests__/HandOutcome.test.ts`; edit `src/game/actions/RoundSettlement.ts` and `src/game/actions/DealingSequencer.ts`.
  - **Spec:** Follow "Recipe: a new pure rule" (`D1`, `D2`). Export:
    - `interface SettledHandOutcome { result: GameResult; payout: number }`
    - `evaluateHandOutcome(hand: HandForPayout, dealerScore: number, dealerHasBlackjack: boolean, config: RulesConfig = DEFAULT_RULES_CONFIG): SettledHandOutcome` — computes both the `GameResult` (`PlayerBlackjack`, `PlayerWins`, `DealerWins`, `Push`) and total `payout` via `Payouts.calculatePayout`. Rules: natural blackjack (`hand.isBlackjack && !hand.isSplitAces && HandEvaluator.isBlackjack(hand.cards)`) -> `Push` if `dealerHasBlackjack` else `PlayerBlackjack`; player bust (`> 21`) -> `DealerWins` (even if dealer also busted); `dealerHasBlackjack` -> `DealerWins`; `dealerScore > 21` -> `PlayerWins`; compare scores -> `PlayerWins` / `DealerWins` / `Push`.
    - `summarizeRoundResult(results: readonly GameResult[]): GameResult` — returns `PlayerWins` if any hand is `PlayerWins` or `PlayerBlackjack`, else `Push` if any hand is `Push`, else `DealerWins`.
    - Adopt `evaluateHandOutcome` and `summarizeRoundResult` in `RoundSettlement.settleDealerBust`, `RoundSettlement.determineWinnerForAllHands`, `RoundSettlement.finishRound`, and `DealingSequencer.checkInitialBlackjack`.
  - **Tests:** Table-driven tests covering every outcome (natural win 3:2, natural push vs dealer natural, player bust vs dealer bust stays `DealerWins`, split-aces 21 pays 1:1 with `PlayerWins`, dealer blackjack beats non-natural 21, dealer bust beats standing non-bust hand, score comparisons, and `summarizeRoundResult` combinations).
  - **Done when:** All gates pass, existing round/payout/house-rules tests pass unchanged, and no inline outcome comparison remains in `RoundSettlement.ts` or `DealingSequencer.ts`.

- [x] **MP3. Add exact integer half-chip money utilities and whole-chip betting helper. [intern] [agent]**
  Depends on: none. Read: `MULTIPLAYER.md` ("Keeping the game and the chips consistent"), `src/ui/BetChips.ts`, `src/game/rules/Payouts.ts`.
  - **Files:** create `src/multiplayer/Chips.ts` and `src/multiplayer/__tests__/Chips.test.ts`; edit `src/ui/BetChips.ts` and `src/ui/__tests__/BetChips.test.ts`.
  - **Spec:** Online bets are whole integer chips (`>= 0`, `Number.isSafeInteger`), while balances and ledger amounts are stored as exact integer **half-chips** (`HALF_CHIPS_PER_CHIP = 2`, so `$10.50` = `21` half-chips) to avoid floating-point drift on 3:2 natural payouts and 0.5x insurance stakes.
    - In `src/multiplayer/Chips.ts`, export:
      - `HALF_CHIPS_PER_CHIP = 2`
      - `chipsToHalfChips(wholeChips: number): number` (asserts non-negative safe integer)
      - `halfChipsToChips(halfChips: number): number` (`halfChips / 2`)
      - `maxWholeChipBet(balanceHalfChips: number): number` (`Math.floor(balanceHalfChips / 2)`, guaranteed integer `>= 0`)
      - `calculateInsuranceHalfChips(betChips: number, config?: RulesConfig): number` (exact integer half-chips; e.g. 15 chips at 0.5 -> 15 half-chips = 7.5 chips)
      - `calculateHandPayoutHalfChips(hand: HandForPayout, dealerScore: number, dealerHasBlackjack: boolean, config?: RulesConfig): number` (`hand.bet` in whole chips; delegates to `evaluateHandOutcome` so the credit matches `Payouts.calculatePayout` × 2 exactly; throws if the result is not an exact integer half-chip). Decided 2026-12-18: the real hand replaces an outcome-only `{ result, isNaturalBlackjack, isSplitAces }` parameter, which could not tell a split-aces 21 from a split-aces 19.
      - `calculateInsurancePayoutHalfChips(insuranceHalfChips: number, dealerHasBlackjack: boolean, config?: RulesConfig): number`
      - `formatHalfChips(halfChips: number, currencySign: string): string` (whole chip amounts omit decimals, e.g. `$25`; odd half-chips show `.50`, e.g. `$25.50`).
    - In `src/ui/BetChips.ts`, add `addWholeChip(bet: number, value: number, funds: number): number` which caps at `Math.floor(funds)` so an online all-in with a `.5` fractional balance leaves the half-chip untouched instead of proposing an illegal fractional bet; keep existing `addChip` unchanged for solo compatibility.
  - **Tests:** Test odd bets (`15`, `25`, `11`) with 3:2 natural payouts and 0.5x insurance, fractional all-in capping (`funds = 12.5`, `bet = 10`, add `5` -> `12`), formatting whole vs half amounts, and rejecting negative/non-integer whole-chip inputs.
  - **Done when:** All gates pass and `Chips.test.ts` + `BetChips.test.ts` cover every edge case.

- [x] **MP4. Build capacity-checked, RNG-injectable, serializable `ServerShoe`. [junior] [agent]**
  Depends on: none. Read: `MULTIPLAYER.md` ("Keep the shoe private"), `src/game/Deck.ts`, `src/game/Card.ts`.
  - **Files:** create `src/multiplayer/ServerShoe.ts` and `src/multiplayer/__tests__/ServerShoe.test.ts`.
  - **Spec:** Pure TypeScript shoe (no `node:crypto` import here; accept `type RandomIntFn = (maxExclusive: number) => number` injected by caller — production server passes `crypto.randomInt`, tests pass deterministic RNG or fixed draw list).
    - Export `interface SerializedCard { suit: Suit; rank: Rank }`, `interface SerializedShoe { numDecks: number; cards: SerializedCard[]; reshuffleCount: number }`.
    - Export `class ServerShoe`:
      - Constructor `(options: { numDecks?: number; randomInt: RandomIntFn; initialCards?: SerializedCard[] })` (default `Constants.DEFAULT_NUM_DECKS`).
      - `static fromFixedDraws(drawsInDealOrder: readonly SerializedCard[], randomInt?: RandomIntFn, numDecks?: number): ServerShoe` (helper for deterministic tests; top of draw stack deals `drawsInDealOrder[0]` first).
      - `ensureCapacityForRound(activeBettors: number): boolean` — checks before dealing whether `remaining < Math.max(78, activeBettors * 10)` (~25% cut card on 6 decks, always leaving headroom for hits & splits); if below threshold, builds a fresh `numDecks` shoe, Fisher-Yates shuffles using `randomInt`, increments `reshuffleCount`, and returns `true` (reshuffled).
      - `draw(cardsInPlay: readonly SerializedCard[]): SerializedCard` — pops next card; if empty mid-round (emergency refill), builds a fresh `numDecks` shoe, removes one copy of each card in `cardsInPlay` (multiset subtraction so cards currently on the table are not duplicated in the refill), shuffles with `randomInt`, increments `reshuffleCount`, and draws.
      - `getRemainingCount(): number`, `getReshuffleCount(): number`, `serialize(): SerializedShoe`, `static deserialize(data: SerializedShoe, randomInt: RandomIntFn): ServerShoe`.
  - **Tests:** Verify Fisher-Yates uses injected RNG, pre-round capacity check triggers at `< 78` (1 bettor) and `< 70` / `< 78` (7 bettors) and never mid-initial-deal, emergency refill excludes `cardsInPlay` copies cleanly, and `serialize()` -> `deserialize()` draws the exact same sequence.
  - **Done when:** All gates pass and `ServerShoe` has zero Node/Babylon imports.

- [x] **MP5. Define multiplayer wire protocol, opaque card DTOs, validators, and boundary test. [junior] [agent]**
  Depends on: none. Read: `MULTIPLAYER.md` ("Send choices to the service", "Send a limited view back"), `src/core/__tests__/CoreBoundary.test.ts`.
  - **Files:** create `src/multiplayer/Protocol.ts`, `src/multiplayer/__tests__/Protocol.test.ts`, and `src/multiplayer/__tests__/MultiplayerBoundary.test.ts`.
  - **Spec:**
    - Export `PROTOCOL_VERSION = 1` and `MAX_WS_PAYLOAD_BYTES = 4096`.
    - Card DTO (prevents leaking suit/rank before reveal):
      `type PublicCardDto = { kind: "hidden"; id: string } | { kind: "faceUp"; id: string; suit: Suit; rank: Rank }`
      (Hidden card `id` MUST be an opaque server-assigned token like `"d-hole-r3"`, never containing suit or rank.)
    - Export `TablePhase = "Empty" | "Idle" | "Betting" | "Dealing" | "Insurance" | "PlayerTurns" | "DealerTurn" | "Settlement"`.
    - Export `PublicHandView` (`handId`, `cards: PublicCardDto[]`, `betChips`, `score`, `isSoft`, `result`, `isResolved`, `isBlackjack`, `isSplitAces`, `isSplitHand`, `payoutHalfChips: number | null`).
    - Export `PublicSeatView` (`seatIndex`, `seatId`, `label` e.g. `"Seat 1"`, `status: "empty" | "occupied" | "reserved" | "disconnected" | "leaving"`, `isSittingOut`, `hasBetThisRound`, `passedThisRound`, `betChips`, `insuranceHalfChips`, `insuranceDecision: "pending" | "taken" | "declined" | "ineligible"`, `insurancePayoutHalfChips: number | null`, `hands: PublicHandView[]`, `activeHandId: string | null`).
    - Export `PublicDealerView` (`cards: PublicCardDto[]`, `visibleScore: number`, `visibleIsSoft: boolean`, `holeCardRevealed: boolean`).
    - Export `PublicTableSnapshot` (`protocolVersion`, `tableId`, `maxSeats`, `seq`, `phase`, `roundId`, `roundNumber`, `shoeCardsRemaining`, `rules: RulesConfig`, `dealer: PublicDealerView`, `seats: PublicSeatView[]`, `actingSeatIndex: number | null`, `actingHandId: string | null`, `phaseDeadlineMs: number | null`, `serverNowMs: number`).
    - Export `LegalActions` (`canBet`, `canPass`, `canSameBet`, `canHit`, `canStand`, `canDouble`, `canSplit`, `canTakeInsurance`, `canDeclineInsurance`, `canLeave`, `leaveRequiresWarning`, `canResetChips`).
    - Export `PrivatePlayerState` (`guestId`, `tableId`, `seatIndex`, `seatId`, `balanceHalfChips`, `lastBetChips`, `betDecisionId: string | null`, `legalActions: LegalActions`, `resetCooldownEndsAtMs: number | null`, `hasRecoveryCode: boolean`).
    - Export `TableEvent` discriminated union (every variant carries `seq: number`, `tableId: string`, `serverNowMs: number`): `seat_updated`, `phase_changed`, `bet_placed`, `seat_passed`, `card_dealt`, `dealer_hole_revealed`, `insurance_decided`, `hand_split`, `hand_updated`, `round_settled`, `shoe_reshuffled`.
    - Export `ClientMessage` discriminated union (mutating actions carry `requestId: string`, `roundId`, `seatId`, `handId` or `decisionId`): `hello`, `ping`, `request_snapshot`, `place_bet`, `pass_bet`, `take_insurance`, `decline_insurance`, `hit`, `stand`, `double_down`, `split`, `leave_table`.
    - Export `ServerMessage` discriminated union: `welcome`, `pong`, `snapshot`, `event`, `private_state`, `action_ack`, `action_error`, `session_replaced`, `version_mismatch`, `table_busy`.
    - Export pure runtime validator `parseClientMessage(raw: string): { ok: true; message: ClientMessage } | { ok: false; code: string; reason: string }` rejecting non-JSON, oversized payloads (`> MAX_WS_PAYLOAD_BYTES`), unknown `type`, missing/non-string IDs, and non-integer or negative chip amounts.
    - In `MultiplayerBoundary.test.ts`, mirror `CoreBoundary.test.ts` to assert every `.ts` file under `src/multiplayer/` (excluding `__tests__`) NEVER imports `@babylonjs/`, `scenes/`, `ui/`, `ws`, `better-sqlite3`, `node:`, or `server/`.
  - **Tests:** Valid & invalid fixtures for every `ClientMessage` variant, oversized payload rejection, non-integer bet rejection, and boundary test.
  - **Done when:** All gates pass and `MultiplayerBoundary.test.ts` enforces clean separation.

- [x] **X1. Split `CardVisualizer`. [senior] [agent]**
  At ~1,500 lines it is past the 1,000-line finish line of M5, and both M9 and M11 (`MP20`–`MP22`) build on it.
  Split along its seams into focused modules in `src/scenes/components/`:
  - `CardTextureCache.ts` (CardMeister off-screen SVG container, `svgTextureCache`, `cardFaceMaterials`, quality-level disposal/reload)
  - `CardMeshFactory.ts` (card box geometry, face/back/side submeshes, dimmed/busted materials, `createCardMesh`)
  - `CardLayout.ts` (solo dealer, active player, and waiting split-hand target poses)
  - `CardAnimator.ts` (deal arc animation via `sampleDealMotion`, flip animation, rearrange animation, `activeAnimations` tracking)
  - `CardVisualizer.ts` (thin coordinator preserving the exact existing public API for `GameScene`, `GameController`, and `DebugManager`).
  No behavior change; split cleanly across commits or one logical refactor commit.
  - Done when: each file is under 800 lines, all client gates pass, and solo gameplay/splits/flips work identically.
- [x] **MP24. Add client multiplayer config discovery, dev proxy, and service worker bypass. [intern] [agent]**
  Depends on: none. Read: `ROADMAP.md` D14 & Q20, `MULTIPLAYER.md` ("What the website owner runs", "Send a limited view back"), `src/index.html`, `src/sw.js`, `webpack.common.js`, `webpack.dev.js`.
  - **Files:** create `src/multiplayer/ClientConfig.ts` and `src/multiplayer/__tests__/ClientConfig.test.ts`; edit `src/index.html`, `webpack.common.js`, `webpack.dev.js`, `src/sw.js`.
  - **Spec:**
    - Add `<meta name="dsb-multiplayer-url" content="">` to `src/index.html`.
    - `ClientConfig.ts`: export `resolveMultiplayerServiceUrl(metaContent?: string | null, envFallback?: string): string | null` (pure, testable in Node!) and `getMultiplayerServiceUrl(): string | null` (reads the `<meta>` tag in browser, falling back to build-time `process.env.DSB_MULTIPLAYER_URL`). Trims whitespace; returns `null` if empty; accepts same-origin relative path (e.g. `"/"` or `"/mp"`) or valid `https:`/`http:` URL; strips trailing slash; builds matching `ws:`/`wss:` URL helper `buildWebSocketUrl(baseUrl: string, pageOrigin: string): string`.
    - `webpack.common.js`: expose `process.env.DSB_MULTIPLAYER_URL` via `webpack.DefinePlugin` (default `""`).
    - `webpack.dev.js`: configure `devServer.proxy` forwarding `/api` and `/ws` (with `ws: true`) to `http://127.0.0.1:3001` so local dev runs same-origin just like production!
    - `src/sw.js`: in `fetch` handler, immediately return (network-only, NEVER cache and NEVER intercept) for any request whose pathname starts with `/api/` or `/ws`, any non-GET request, or any cross-origin URL.
  - **Tests:** `ClientConfig.test.ts` covers empty meta + empty env -> `null`, meta overrides env, relative same-origin path -> `wss://`/`ws://` derivation, invalid scheme rejected, trailing slash normalization.
  - **Done when:** All client gates pass; solo boot with empty `<meta>` makes zero multiplayer HTTP/WS requests.
- [x] **MP13. Scaffold the sibling `server/` Node 24 TypeScript package. [junior] [agent]**
  Depends on: `MP5`. Read: `ROADMAP.md` D14 & Q18–Q19, `DamnSimple-Blackjack/package.json`, `DamnSimple-Blackjack/tsconfig.json`, `DamnSimple-Blackjack/eslint.config.js`.
  - **Files:** create `server/package.json`, `server/tsconfig.json`, `server/tsconfig.jest.json`, `server/jest.config.js`, `server/eslint.config.js`, `server/.prettierrc.json`, `server/src/config.ts`, `server/src/RedactedLogger.ts`, and `server/src/__tests__/ConfigAndLogger.test.ts`.
  - **Spec:**
    - `server/package.json`: `"engines": { "node": ">=22.15.0" }`, runtime dependencies `ws` and `better-sqlite3`, devDependencies `typescript`, `@types/node`, `@types/ws`, `@types/better-sqlite3`, `jest`, `ts-jest`, `@types/jest`, `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-config-prettier`, `prettier`. Scripts matching client conventions: `build`, `start`, `typecheck`, `test`, `lint`, `format:check`.
    - `server/tsconfig.json`: `strict: true`, `noUnusedLocals: true`, `noImplicitOverride: true`, `exactOptionalPropertyTypes: true`, `target: "ES2022"`, `module: "CommonJS"`, `outDir: "./dist"`, referencing shared pure modules from `../DamnSimple-Blackjack/src/multiplayer/` and `../DamnSimple-Blackjack/src/game/rules/` (never importing Babylon/UI/DOM).
    - `server/src/config.ts`: loads and validates env vars (`PORT` default `3001`, `HOST` default `127.0.0.1`, `DB_PATH` default `./data/dsb-multiplayer.sqlite`, `ALLOWED_ORIGINS` comma-separated allowlist required in production, `COOKIE_SECURE` default `true` when `NODE_ENV=production`, `MAX_TABLES` default `50`, `MAX_SEATS` default `7` allowing `6` or `7`, `SESSION_TTL_DAYS` default `30`, `LOG_LEVEL`).
    - `server/src/RedactedLogger.ts`: structured JSON/console logger that scrubs any keys matching `cookie`, `token`, `recoveryCode`, `codeHash`, `session`, `holeCard`, or `shoe` from logged metadata objects before output.
  - **Tests:** Verify config defaults/validation errors, `RedactedLogger` replaces sensitive keys with `"[REDACTED]"`, and `server/` can import `PROTOCOL_VERSION` from `../DamnSimple-Blackjack/src/multiplayer/Protocol`.
  - **Done when:** In `server/`, `npm ci`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build` all pass, and `DamnSimple-Blackjack/` build is unaffected.

- [x] **G3. Declare `webpack-merge`. [1.0] [intern] [agent]**
  `webpack.dev.js` and `webpack.prod.js` use it through a `try/catch`, and it is
  only installed because another package needs it. Add it to `devDependencies` and
  delete the fallback. Delete `webpack.config.js`, which no script uses, after
  checking that with `rg`.
  - Done when: `npm start`, `npm run build`, and `npm run build:dev` still work.
- [x] **L8. Make production log at Warn. [1.0] [junior] [agent]**
  `getDefaultLogLevel` in `Logger.ts` checks `typeof process`, which webpack does
  not replace, so the browser always logs at Debug. Compare
  `process.env.NODE_ENV === "production"` directly; webpack replaces that exact
  expression and Node has it under Jest. Add a comment saying why the guard must
  not come back.
  - Done when: the production build prints nothing below Warn at boot, the dev
    build still logs Debug, and `Logger.test.ts` passes.

  Scope decision (2026-12-17): game and Babylon logging are addressed here;
  remaining boot messages and the full quiet-console check belong to L10 and L11.
- [x] **U13. Keep funds when a round save is corrupt. [1.0] [junior] [agent]**
  `GameStorage.loadGameState` calls `clearAllGameData` on an invalid round, which
  also wipes funds and settings. D6 says only an explicit user action may do that.
  Clear only the round keys and the saved state there.
  - Done when: a test corrupts `playerHands`, and funds and quality survive the load.
- [x] **U4. Stop the dealer drawing after a player natural. [1.0] [junior] [agent]**
  `proceedToNextActionOrEndGame` counts `PlayerBlackjack` as still in play, so the
  dealer draws. The payout is right but the table looks wrong. Remove that check.
  The "no hands in play" branch never sets the overall result, so extract the
  summary from the end of `determineWinnerForAllHands` into one `RoundSettlement`
  method and call it from both places.
  - Done when: a fake-sink test shows a natural leaves the dealer at two cards, pays
    3:2, and `getGameResult()` is `PlayerBlackjack` or `PlayerWins` rather than
    `InProgress`.
- [x] **T4. Test every settlement outcome. [1.0] [junior]**
  Drive `RoundSettlement` through a table: win, loss, push, dealer bust, both
  blackjack, natural, split-aces 21, doubled hand, and insurance won and lost. Assert
  the exact funds change. Use a `BlackjackGame` and fake sink, as `Insurance.test.ts`
  does.
  - Done when: `RoundSettlement.ts` is above 90% lines once `T5` measures it.

- [x] **L9. Move the debug dialogs out of `DialogFactory`. [1.0] [junior] [agent]**
  `SettingsScene` imports `ConfirmDialog` from `DialogFactory.ts`, which imports
  `DebugManager`, so debug code reaches production through a settings button. Move
  `DebugHandDisplayDialog`, `DeckInspectorDialog`, `DebugMenuDialog`, and their
  shared base to `src/debug/DebugDialogs.ts`. `ConfirmDialog` and
  `CustomPromptDialog` stay. No behavior change.
  - Done when: `src/ui/` has no import from `src/debug/`, and both files are under
    the 800-line guideline or the commit says why not.

- [x] **L10. Load the Babylon Inspector in development only. [1.0] [junior] [agent]**
  `src/index.ts` imports `@babylonjs/inspector` unconditionally, though it is a
  dev dependency. It and `gui-editor` were 41% of the bundle's source on
  2026-11-01. Remove the static import. In `DebugManager.toggleInspector`, guard
  `await import("@babylonjs/inspector")` with
  `process.env.NODE_ENV !== "production"`.
  - Done when: `dist/bundle.js` shrinks and the commit body records before and
    after (it was 11,880,100 bytes). `debug.toggleInspector()` works under
    `npm start`.

- [x] **MP6. Define authoritative multi-seat table types, config, and clock interface. [intern] [agent]**
  Depends on: `MP3`, `MP4`, `MP5`. Read: `MULTIPLAYER.md` ("How an open table would play"), `src/multiplayer/Protocol.ts`, `src/game/rules/RulesConfig.ts`.
  - **Files:** create `src/multiplayer/TableTypes.ts` and `src/multiplayer/__tests__/TableTypes.test.ts`.
  - **Spec:** Follow `ENGINEERING.md` ("Data structures first"). Export:
    - `interface TableClock { now(): number }`
    - `interface TableConfig` with `DEFAULT_TABLE_CONFIG`: `maxSeats: 7` (supports `6` for fallback), `minBetChips: Constants.MIN_BET`, `startingBalanceHalfChips: Constants.DEFAULT_FUNDS * 2`, `bettingWindowMs: 15_000`, `dealCadenceMs: 120`, `dealBufferMs: 400`, `insuranceWindowMs: 10_000`, `turnTimeoutMs: 15_000`, `settlementDisplayMs: 5_000`, `disconnectGraceMs: 30_000`, `emptyTableCloseMs: 60_000`, `idleMissedWindowsLimit: 2`, `numDecks: Constants.DEFAULT_NUM_DECKS`, `rules: DEFAULT_RULES_CONFIG`.
    - Internal authoritative types: `InternalCard` (`id: string`, `suit: Suit`, `rank: Rank`, `faceUp: boolean`), `InternalHand`, `InternalSeat` (tracks `seatIndex`, `seatId`, `guestId`, `connectionId`, `status`, `disconnectedAtMs`, `missedBetWindows`, `lastBetChips`, `betDecisionId`, `betChips`, `passedThisRound`, `insuranceHalfChips`, `insuranceDecision`, `hands`), `TableRecord` (tracks `tableId`, `config`, `seq`, `phase`, `roundId`, `roundNumber`, `phaseDeadlineMs`, `emptyCloseTimerId`, `emptyCloseDeadlineMs`, `shoe: ServerShoe`, `dealerCards: InternalCard[]`, `dealerHoleCardId: string | null`, `seats: InternalSeat[]`, `actingSeatIndex`, `actingHandId`, `nextCardSeq`, `nextHandSeq`).
    - Mutation output types: `LedgerDelta` (`entryId: string`, `guestId: string`, `roundId: string`, `handId: string | null`, `kind: "bet" | "double" | "split" | "insurance" | "hand_payout" | "insurance_payout"`, `deltaHalfChips: number`), `TableMutationResult` (`ok: true; events: TableEvent[]; ledgerDeltas: LedgerDelta[]; nextDeadlineMs: number | null; shouldCloseTable?: boolean` | `ok: false; code: SeatActionErrorCode; message: string`).
    - Helper `createEmptyTableRecord(tableId: string, shoe: ServerShoe, config?: Partial<TableConfig>): TableRecord`.
  - **Tests:** Verify `DEFAULT_TABLE_CONFIG` matches `MULTIPLAYER.md` timings, `createEmptyTableRecord` initializes `maxSeats` empty seats (both 7 and 6), and `entryId` format helper produces deterministic unique keys per `(tableId, roundId, seatId, handId, kind)`.
  - **Done when:** All gates pass and `MultiplayerBoundary.test.ts` stays green.

- [x] **MP20. Add opaque back-only card mesh support to `CardMeshFactory`. [junior] [agent]**
  Depends on: `X1`. Read: `MULTIPLAYER.md` ("What DSB can reuse" Card row), `src/scenes/components/CardMeshFactory.ts` (created by `X1`), `src/scenes/components/CardBackTexture.ts`.
  - **Files:** edit `src/scenes/components/CardMeshFactory.ts` (and `src/scenes/components/CardTextureCache.ts` if needed); create `src/scenes/components/__tests__/CardMeshFactory.test.ts` (pure helper tests) or contract checks.
  - **Spec:** Online clients receive `{ kind: "hidden", id: string }` for the dealer's hole card with NO `Suit` or `Rank`.
    - Add `createHiddenCardMesh(opaqueId: string): Mesh` to `CardMeshFactory`: builds the same rounded/box card geometry using ONLY `cardBackMaterial` and `cardSideMaterial` (applying `cardBackMaterial` to both Z faces or leaving the face submesh on back material until reveal), never querying CardMeister SVG or storing a `Suit`/`Rank`.
    - Add `applyRevealedFaceToMesh(mesh: Mesh, suit: Suit, rank: Rank): Promise<void>` so when the server emits `dealer_hole_revealed`, the existing mesh upgrades its face submesh material in place and runs the normal flip animation cleanly.
    - Keep solo `createCardMesh(card: Card)` behavior 100% unchanged.
  - **Done when:** All client gates pass, hidden cards never touch CardMeister or require `Suit`/`Rank`, and solo play is unchanged.
- [x] **MP14. Create SQLite database layer and schema migrations. [junior] [agent]**
  Depends on: `MP13`. Read: `MULTIPLAYER.md` ("What the website owner runs", "Save before acknowledging"), `server/src/config.ts`.
  - **Files:** create `server/src/db/Database.ts`, `server/src/db/migrations/001_initial.sql`, and `server/src/db/__tests__/Database.test.ts`.
  - **Spec:**
    - `Database.ts`: opens `better-sqlite3` database (supporting `:memory:` in tests and auto-creating parent directory for file paths), configures `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;`, runs pending SQL migrations inside transactions tracked in `schema_migrations(version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL)`, and exposes `transaction<T>(fn: () => T): T` and `close()`.
    - `001_initial.sql` creates tables:
      - `guests(guest_id TEXT PRIMARY KEY, balance_half_chips INTEGER NOT NULL CHECK(balance_half_chips >= 0), created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL, last_chip_reset_at INTEGER)`
      - `sessions(session_token_hash TEXT PRIMARY KEY, guest_id TEXT NOT NULL REFERENCES guests(guest_id), created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, last_renewed_at INTEGER NOT NULL, revoked_at INTEGER)`
      - `recovery_codes(guest_id TEXT PRIMARY KEY REFERENCES guests(guest_id), code_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL, rotated_at INTEGER NOT NULL)`
      - `tables(table_id TEXT PRIMARY KEY, state_json TEXT NOT NULL, seq INTEGER NOT NULL, updated_at INTEGER NOT NULL)`
      - `ledger_entries(entry_id TEXT PRIMARY KEY, guest_id TEXT NOT NULL REFERENCES guests(guest_id), table_id TEXT NOT NULL, round_id TEXT NOT NULL, hand_id TEXT, kind TEXT NOT NULL, delta_half_chips INTEGER NOT NULL, created_at INTEGER NOT NULL)`
      - `processed_requests(request_id TEXT PRIMARY KEY, guest_id TEXT NOT NULL, response_json TEXT NOT NULL, created_at INTEGER NOT NULL)`
      - Indexes on `sessions(guest_id)`, `ledger_entries(guest_id, created_at)`, `processed_requests(created_at)`.
  - **Tests:** Verify fresh init on temp file & `:memory:`, idempotent reopen, WAL mode enabled, foreign keys enforced, negative balance `CHECK` constraint enforced, and transaction rollback on thrown error.
  - **Done when:** All server gates pass.
- [x] **MP7. Build `TableViewBuilder` (public projection & anti-leak redaction). [junior] [agent]**
  Depends on: `MP6`. Read: `MULTIPLAYER.md` ("Send a limited view back", "Correctness test"), `src/multiplayer/Protocol.ts`, `src/multiplayer/TableTypes.ts`.
  - **Files:** create `src/multiplayer/TableViewBuilder.ts` and `src/multiplayer/__tests__/TableViewBuilder.test.ts`.
  - **Spec:** Export pure projection functions:
    - `buildPublicSnapshot(table: TableRecord, nowMs: number): PublicTableSnapshot` — converts every dealer card with `!card.faceUp` to `{ kind: "hidden", id: card.id }` (ensuring `card.id` is opaque, e.g. `c-1`, never containing suit/rank), computes `dealer.visibleScore` / `visibleIsSoft` strictly from face-up cards (`HandEvaluator.calculateScore`), labels seats `"Seat 1"`..`"Seat N"` (`Q23`), and NEVER includes shoe contents, `guestId`, `connectionId`, or hidden card values.
    - `buildPrivatePlayerState(table: TableRecord, guestId: string, balanceHalfChips: number, meta: { hasRecoveryCode: boolean; resetCooldownEndsAtMs: number | null }, nowMs: number): PrivatePlayerState` — computes exact `legalActions` for the seat owner using `SplitRules`, `InsuranceRules`, `Chips.maxWholeChipBet`, and current phase/acting seat. Sets `leaveRequiresWarning = true` whenever the seat has a live wager in the current round. Sets `canResetChips = balanceHalfChips < table.config.minBetChips * 2 && !hasLiveWager && (resetCooldownEndsAtMs === null || nowMs >= resetCooldownEndsAtMs)`.
  - **Tests:** Construct two `TableRecord`s identical except dealer hole card is `King of Spades` (making dealer natural) vs `Four of Clubs` (no dealer natural), and assert `JSON.stringify(buildPublicSnapshot(...))` and `JSON.stringify(buildPrivatePlayerState(...))` for every seat are **byte-for-byte identical** before reveal; assert serialized snapshot contains no shoe cards or suit/rank strings of hidden cards; verify every `legalActions` flag across all phases.
  - **Done when:** All gates pass and zero-leak assertions succeed.

- [x] **MP21. Build pure `SeatArcLayout` math for local-anchored 7-seat (and 6-seat) tables. [junior] [agent]**
  Depends on: `MP5`. Read: `MULTIPLAYER.md` ("Seven seats need a layout and pacing test"), `ROADMAP.md` D16 & Q21, `src/Constants.ts` (`SPOT_ARC_RADIUS`, `SPOT_ANGLE_STEP`, `SPOT_COUNT`, `TABLE_ARC_CENTRE_Z`, `CARD_WIDTH`, `CARD_HEIGHT`), `src/scenes/components/FeltTexture.ts`.
  - **Files:** create `src/scenes/components/SeatArcLayout.ts` and `src/scenes/components/__tests__/SeatArcLayout.test.ts`.
  - **Spec:** Pure numeric layout module (NO Babylon `Vector3` imports — return plain `{ x: number; y: number; z: number; yawRadians: number; scale: number }` so Jest runs it in Node!).
    - Export `mapServerSeatToVisualSlot(serverSeatIndex: number, localSeatIndex: number | null, maxSeats: number): number` — rotates seat indices cyclically so `localSeatIndex` ALWAYS maps to the bottom-center prime slot (`Math.floor(maxSeats / 2)` for 7 seats -> slot `3`; for 6 seats -> center-foreground focus slot), keeping neighbors in relative clockwise seating order around the arc (`Q21`). When `localSeatIndex === null` (spectator), maps `serverSeatIndex` directly.
    - Export `computeSeatAnchor(visualSlot: number, isLocalSeat: boolean, maxSeats: number)` and `computeSeatCardTransform(params: { visualSlot: number; isLocalSeat: boolean; maxSeats: number; handIndex: number; handCount: number; cardIndex: number; cardCount: number; isActiveHand: boolean })`:
      - Local seat uses full card scale (`1.0`) at the prime foreground position (`PLAYER_HAND_Z`) with clear split-hand layout (active hand centered, waiting split hands neatly scaled & tucked without overlapping neighbor seats).
      - Neighbor seats sit along the felt arc (`TABLE_ARC_CENTRE_Z`, `SPOT_ARC_RADIUS`, `SPOT_ANGLE_STEP` adjusted cleanly for 6 or 7 seats) at compact scale (e.g., `0.52`–`0.58`) with tighter card fan offset so a 3-card or 4-card neighbor hand fits within the `1.45`-unit inter-spot spacing without overlapping adjacent neighbors!
      - Neighbor split hands collapse into a compact indicator stack beside the neighbor's primary hand (with an explicit bounding anchor for tap-to-expand).
    - Export `computeCardFootprint2D(transform)` helper for overlap assertions.
  - **Tests:** Verify cyclic rotation puts local seat at center for every `localSeatIndex` (`0..6` for 7 seats, `0..5` for 6 seats) while preserving neighbor order; verify zero 2D bounding-box overlap between adjacent 3-card neighbor hands at both `maxSeats = 7` and `maxSeats = 6`; verify local 4-hand split layout stays clear of adjacent neighbor seats and inside the table rail (`RAIL_INNER_RADIUS`).
  - **Done when:** All client gates pass and every geometric non-overlap assertion passes in Jest.
- [x] **MP8. Build `TableEngine` seat lifecycle, betting window, and idle/empty timers. [senior] [agent]**
  Depends on: `MP6`, `MP7`. Read: `MULTIPLAYER.md` ("How an open table would play" items 1, 2, 5, 6), `src/multiplayer/TableTypes.ts`.
  - **Files:** create `src/multiplayer/TableEngine.ts` and `src/multiplayer/__tests__/TableEngine.test.ts`.
  - **Spec:** Pure synchronous state-machine methods operating on `TableRecord` + `nowMs` + `getGuestBalanceHalfChips(guestId)` (NO `setTimeout`; returns `nextDeadlineMs` so either tests or `TableActor` drive deadlines):
    - `seatGuest(table, guestId, connectionId, nowMs)`: if guest already occupies/reserves a seat at this table, reconnect them in place (clearing disconnect grace, returning previous `connectionId` if replaced); otherwise reserve lowest free `seatIndex`, cancel any pending `emptyCloseTimerId`, assign `seatId`, and if table is `Empty` or `Idle`, immediately open a `Betting` window (`phaseDeadlineMs = nowMs + config.bettingWindowMs`) with fresh `roundId` and per-seat `betDecisionId`. If round is already in progress, seat enters as `isSittingOut = true` ("watching until next round").
    - `placeBet(table, guestId, seatId, decisionId, betChips, balanceHalfChips, nowMs)`: validates phase is `Betting`, seat belongs to `guestId`, `decisionId` matches seat's current `betDecisionId` (so another player's bet cannot invalidate yours), `betChips` is an integer `>= config.minBetChips`, and `balanceHalfChips >= chipsToHalfChips(betChips)`. Deducts via `LedgerDelta` (`kind: "bet"`), sets `missedBetWindows = 0`, `lastBetChips = betChips`. If every occupied seat has now bet or passed, closes betting early and hands off to round start callback/hook.
    - `passBet(table, guestId, seatId, decisionId, nowMs)`: marks seat `passedThisRound = true` (does NOT count as a timeout strike, or count? Follow `MULTIPLAYER.md`: "Skip anyone who passes or times out... Release an idle seat after two consecutive missed windows" — passing explicitly resets or increments? Treat explicit Pass as active participation `missedBetWindows = 0`; only unanswered timeouts increment `missedBetWindows`!). If all seats bet/passed, closes betting early.
    - `requestLeave(table, guestId, seatId, nowMs)`: if seat has NO live wager in the round, releases the seat immediately (starting 60s empty timer if no occupied/reserved seats remain). If seat HAS a live wager, sets `status = "leaving"` and keeps seat committed until settlement (no refund!).
    - `markDisconnected(table, guestId, connectionId, nowMs)`: ignores stale `connectionId`; otherwise marks seat `status = "disconnected"`, sets `disconnectedAtMs = nowMs`, reserves seat for `config.disconnectGraceMs` (30s) while normal phase deadlines continue.
    - `advanceTimers(table, nowMs, callbacks)`: processes expired `Betting` deadline (increments `missedBetWindows` for seats that neither bet nor passed; releases any seat reaching `idleMissedWindowsLimit = 2` with no live wager; if 0 bettors remain, transitions to `Idle` if occupied or starts 60s empty timer if 0 seats), expired 30s disconnect graces (uncommitted seats released; committed seats transition to auto-finish mode), and expired 60s empty-table close timer (rechecks occupancy AND `emptyCloseTimerId` before returning `shouldCloseTable: true`).
  - **Tests:** Simulated clock tests for 15s betting timeout, early close when all bet/pass, 0 bets deals nothing, 2 consecutive missed windows evicts idle seat, explicit Pass does not evict, deliberate leave uncommitted vs committed (never refunds), 30s disconnect grace, and 60s empty timer cancelled when a guest joins at t=59s.
  - **Done when:** All gates pass and every seat/timer invariant in `MULTIPLAYER.md` items 1, 2, 5, 6 is verified.
- [x] **MP15. Implement `GuestRepository` (guests, sessions, hashed recovery codes, 5-min chip reset). [junior] [agent]**
  Depends on: `MP14`. Read: `MULTIPLAYER.md` ("Returning guests"), `ROADMAP.md` D17 & Q24.
  - **Files:** create `server/src/db/GuestRepository.ts` and `server/src/db/__tests__/GuestRepository.test.ts`.
  - **Spec:** Uses `node:crypto` (`randomBytes`, `createHash("sha256")`, `timingSafeEqual`) and an injectable `now(): number` clock:
    - `createGuestWithSession(startingHalfChips: number)`: creates UUID `guest_id`, grants `startingHalfChips` once, creates 256-bit random session token, stores ONLY its SHA-256 hash in `sessions`, returns `{ guest, rawSessionToken, expiresAtMs }`.
    - `validateAndRenewSession(rawSessionToken: string)`: hashes token, looks up active non-revoked non-expired session, performs sliding renewal when past half TTL, updates `last_seen_at`, returns `{ guest, renewedExpiresAtMs }` or `null`.
    - `generateRecoveryCode(guestId: string)`: generates a high-entropy 256-bit random code formatted in readable Crockford/Base32 groups (e.g., `XXXX-XXXX-XXXX-XXXX-...`), stores ONLY its SHA-256 hash in `recovery_codes` (upserting/rotating any prior code), returns the raw code ONCE.
    - `redeemRecoveryCode(rawCode: string)`: normalizes & hashes code, runs in a single atomic transaction: locates owning `guest_id`, revokes ALL existing sessions for that guest (`revoked_at = now`), issues a brand-new session token, rotates to a fresh recovery code (storing only its new hash), and returns `{ guest, rawSessionToken, expiresAtMs, newRecoveryCode }` (or `null` if invalid).
    - `resetBrokeGuestChips(guestId: string, opts: { minBetHalfChips: number; resetToHalfChips: number; cooldownMs: number; hasActiveWager: boolean })`: default `cooldownMs = 5 * 60 * 1000` (5 minutes, `Q24`). Inside one atomic transaction: rejects if `hasActiveWager`, rejects if `balance_half_chips >= minBetHalfChips`, rejects with `cooldownEndsAtMs` if `last_chip_reset_at !== null && now - last_chip_reset_at < cooldownMs`; otherwise updates `balance_half_chips = resetToHalfChips` and `last_chip_reset_at = now`.
  - **Tests:** Guest creation, session validation/expiry/sliding renewal, recovery code stored only as hash (raw never in DB), redemption restores exact balance + invalidates all old sessions + invalidates old code + issues fresh code, chip reset rejects above `MIN_BET`, rejects during active wager, enforces 5-minute cooldown with simulated clock, and succeeds after 5 minutes.
  - **Done when:** All server gates pass.
- [x] **MP9. Build `TableRoundFlow` dealing, shared insurance, turns, splits, and settlement. [senior] [agent]**
  Depends on: `MP1`, `MP2`, `MP8`. Read: `MULTIPLAYER.md` ("How an open table would play" items 3–4, "What DSB can reuse"), `src/game/rules/` (`HandEvaluator`, `SplitRules`, `DealerRules`, `InsuranceRules`, `HandOutcome`, `Payouts`).
  - **Files:** create `src/multiplayer/TableRoundFlow.ts` and `src/multiplayer/__tests__/TableRoundFlow.test.ts`; edit `src/multiplayer/TableEngine.ts` to wire round flow transitions and timer expirations.
  - **Spec:** Pure synchronous round execution using the exact modules in `src/game/rules/` (`D2`):
    - **Start deal (`startRoundDeal`):** Lock participating bettors (ordered by `seatIndex`). Call `table.shoe.ensureCapacityForRound(bettors.length)` (emitting `shoe_reshuffled` if reshuffled). Deal cards in exact seat order: dealer hole card (face down, opaque ID like `c-1`), 1st face-up card to each bettor, dealer upcard (face up), 2nd face-up card to each bettor. Transition to `Dealing` for short deal interval (`dealIntervalMs = totalCardsDealt * config.dealCadenceMs + config.dealBufferMs`) so all clients get the same brief deal pace before the first decision clock starts.
    - **Post-deal transition (`finishDealInterval`):** Mark any bettor with a 2-card 21 (`HandEvaluator.isBlackjack`) as `isBlackjack = true`, `isResolved = true`, `canHit = false`, **WITHOUT revealing the dealer hole card and WITHOUT crediting yet** (defers settlement until dealer reveal so dealer blackjack is never leaked).
      - Check `InsuranceRules.isInsuranceEligible` per bettor when dealer upcard is Ace. If >= 1 seat is eligible (and not already `disconnected`/`leaving`), enter `Insurance` phase for `config.insuranceWindowMs` (10s). Silence on timeout = decline. Close `Insurance` early as soon as all eligible seats decide. Keep no-peek rule!
      - Otherwise advance directly to `PlayerTurns` (or `DealerTurn` if every bettor already resolved, e.g. all naturals).
    - **Insurance actions (`takeInsurance`, `declineInsurance`):** Validate `Insurance` phase, seat eligibility, sufficient `balanceHalfChips >= calculateInsuranceHalfChips(betChips)`. Deduct insurance via `LedgerDelta` (`kind: "insurance"`).
    - **Turn progression (`advanceToNextTurnOrDealer`):** Scan seats in `seatIndex` order and hands in hand order for the next unresolved hand.
      - If a split hand has only 1 card, automatically draw its 2nd card (mandatory draw) and apply `SplitRules.shouldAutoStandAfterSplit` / 21 / bust rules EVEN IF the seat is `disconnected` or `leaving`.
      - If the acting seat is `leaving` or past its 30s disconnect grace, automatically stand remaining open choices immediately.
      - Otherwise set `actingSeatIndex`, `actingHandId`, `phaseDeadlineMs = nowMs + config.turnTimeoutMs` (15s). Timeout on `advanceTimers` auto-stands the acting hand!
    - **Player actions (`playerHit`, `playerStand`, `playerDouble`, `playerSplit`):** Validate `PlayerTurns`, `roundId`, `seatId`, `handId`, active owner, and rule legality via `SplitRules`. Deduct extra stake (`double`/`split`) as whole chips via `LedgerDelta`. On `split`, move 2nd card to new hand (consuming NO extra table seat), deal replacement card to current hand, auto-stand split Aces, and keep 2nd hand at 1 card until its turn (matching solo `PlayerActions.playerSplit`).
    - **Dealer turn & atomic settlement (`runDealerAndSettle`):** Reveal dealer hole card once (`faceUp = true`, emit `dealer_hole_revealed`). Determine whether dealer needs to draw: if any seat has a non-busted, non-natural hand still needing comparison (or if dealer has no natural and any non-busted hand exists; note a dealer natural with 2 cards stops immediately per `DealerRules` / blackjack rules; if ALL hands busted or ALL hands are naturals, dealer reveals hole card and draws NO extra cards, matching `U4`). Otherwise draw until `!DealerRules.shouldDealerHit(score, isSoft, config.rules)`.
      - Settle every bettor's hands and insurance stakes in one atomic list of `LedgerDelta`s using `evaluateHandOutcome`, `calculateHandPayoutHalfChips`, and `calculateInsurancePayoutHalfChips` (each `entryId` unique per `(tableId, roundId, seatId, handId, kind)`). A natural pushes against a dealer natural; a busted hand stays lost even if dealer busts.
      - Release any seats that were `leaving` or exceeded disconnect grace once settled. Enter `Settlement` phase for `config.settlementDisplayMs` (5s), after which `advanceTimers` opens the next `Betting` window (or `Idle` / 60s empty timer).
  - **Tests:** Fixed-draw tests covering: 1-player deal order matches solo; 7-player seat-order deal; player natural stays hidden while seat 2 acts; shared 10s insurance window (take, decline, timeout silence, early close); Hit/Stand/21 auto-stand/bust; Double (including DAS and insufficient funds rejection); Split up to 4 hands & Split Aces (1 card, auto-stand, 1:1 on 21); 15s turn timeout auto-stand; mandatory split draw for disconnected/leaving player; dealer soft-17 stand; dealer bust does not revive busted hand; all-naturals does not draw extra dealer cards; atomic settlement deltas match `Payouts` exactly.
  - **Done when:** All gates pass and every gameplay rule in `MULTIPLAYER.md` is proven with fixed draws and simulated clocks.
- [x] **MP10. Build `TableSerializer` for full private table state round-trips. [junior] [agent]**
  Depends on: `MP9`. Read: `MULTIPLAYER.md` ("Save before acknowledging"), `src/multiplayer/TableTypes.ts`, `src/multiplayer/ServerShoe.ts`.
  - **Files:** create `src/multiplayer/TableSerializer.ts` and `src/multiplayer/__tests__/TableSerializer.test.ts`.
  - **Spec:** Export `SERIALIZED_TABLE_VERSION = 1`, `serializeTable(table: TableRecord): string`, and `deserializeTable(json: string, randomInt: RandomIntFn): TableRecord`.
    - Preserves: `tableId`, `config`, `seq`, `phase`, `roundId`, `roundNumber`, `phaseDeadlineMs`, `emptyCloseTimerId`, `emptyCloseDeadlineMs`, `shoe.serialize()`, `dealerCards` (including exact face-down hole card suit/rank/id), `seats` (all reservations, statuses, bets, hands, insurance decisions, `betDecisionId`, `missedBetWindows`, `lastBetChips`), `actingSeatIndex`, `actingHandId`, and sequence counters.
    - Rejects unknown schema versions or corrupt payloads with a descriptive error.
    - Add helper `prepareRestoredTableForReconnect(table: TableRecord, restartNowMs: number): void` that marks all previously `occupied` seats as `disconnected` with `disconnectedAtMs = restartNowMs` and extends any active `phaseDeadlineMs` by at least `config.disconnectGraceMs` so players get a clean reconnect window after a server restart.
  - **Tests:** Round-trip a table mid-`Betting`, mid-`Insurance`, mid-`PlayerTurns` (with splits), and in `Settlement`; verify continuing play on the deserialized table draws the exact same cards and produces the exact same payouts as the uninterrupted table; verify `prepareRestoredTableForReconnect` grants reconnect grace without losing wagers or cards.
  - **Done when:** All gates pass and round-trip fidelity is 100% tested.
- [x] **MP11. Build site-wide `SeatRegistry` (multi-table routing, capacity limit, second-tab takeover). [junior] [agent]**
  Depends on: `MP8`, `MP9`. Read: `MULTIPLAYER.md` ("How an open table would play" item 1, "Give each table one writer").
  - **Files:** create `src/multiplayer/SeatRegistry.ts` and `src/multiplayer/__tests__/SeatRegistry.test.ts`.
  - **Spec:** Export `class SeatRegistry` (pure in-memory coordinator; server wraps persistence around its mutations):
    - Config: `maxTables: number`, `tableConfig: TableConfig`, `createShoe: () => ServerShoe`.
    - Maintains `tables: Map<string, TableRecord>` and `guestToTable: Map<string, string>` (single source of truth enforcing one guest cannot sit or bet at two tables simultaneously).
    - `joinOrReconnect(guestId: string, connectionId: string, nowMs: number)`:
      1. If `guestToTable.has(guestId)`, route to that existing table first (`seatGuest` reconnects in place and reports any `replacedConnectionId` for second-tab takeover).
      2. Otherwise find the **fullest table with an open seat** (deterministic tie-break by lowest `tableId` creation order), and reserve the seat atomically in the same synchronous step so concurrent joins cannot double-book the last seat.
      3. If no table has room: if `tables.size >= maxTables`, return `{ ok: false, code: "TABLE_BUSY" }`; otherwise create a new table (1 player can play immediately without waiting) and seat the guest.
    - `hasActiveWager(guestId: string): boolean` — used by broke-player chip reset to guarantee no live bet exists anywhere.
    - `restoreTable(table: TableRecord): void` — rebuilds `tables` and `guestToTable` index at startup before accepting joins.
    - `retireTableIfEmpty(tableId: string, nowMs: number): boolean` — removes table only if `advanceTimers` confirmed empty + matching timer ID and no guests mapped to it.
  - **Tests:** 20 simultaneous arrivals fill Table A (7), Table B (7), Table C (6); Player 8 opens Table B; leaving Table A lets Player 9 fill Table A's vacancy; never merges tables; reconnecting guest returns to existing seat; second tab returns `replacedConnectionId`; guest blocked from joining a second table; `maxTables` cap returns `TABLE_BUSY`; empty table retirement returns site to 0 tables.
  - **Done when:** All gates pass and all routing/race/capacity cases are covered.
- [x] **MP12. Implement the `MULTIPLAYER.md` end-to-end correctness and zero-leak test suite. [junior] [agent]**
  Depends on: `MP9`, `MP10`, `MP11`. Read: `MULTIPLAYER.md` ("Correctness test").
  - **Files:** create `src/multiplayer/__tests__/MultiplayerCorrectness.test.ts`.
  - **Spec:** Implement verbatim the scenario specified in `MULTIPLAYER.md`:
    1. Two guests start with `1000` chips (`2000` half-chips) and bet `20` each against dealer Ace upcard.
    2. Guest 1 is dealt a natural (`A + K`); Guest 2 is dealt `11` (`6 + 5`).
    3. Guest 2 buys insurance for `10` (`20` half-chips) and doubles down for another `20` (`40` half-chips).
    4. Run A uses dealer hole card `10` (dealer natural); Run B uses dealer hole card `4` (non-natural).
    5. **Zero-leak assertion:** at every step before dealer reveal (post-deal, during insurance, after Guest 2 buys insurance, during Guest 2 turn, right after Guest 2 doubles), strip only non-semantic IDs/timestamps and assert `PublicTableSnapshot` and BOTH guests' `PrivatePlayerState` are **identical** between Run A and Run B!
    6. **Exact payout assertion (Run A):** dealer reveals natural -> Guest 1 pushes and gets `20` back (finishes at `1000`, net `0`); Guest 2 loses `40` on the hand and receives `30` from insurance (finishes at `980`, net `-20`).
    7. **Disconnect & restart replay:** repeat Run A with Guest 2 disconnecting immediately after doubling (verify auto-completion and identical final balances `1000` and `980`), and repeat with `TableSerializer` round-trip immediately after settlement (verify no double credit and exact balances).
  - **Done when:** All gates pass and `MultiplayerCorrectness.test.ts` is green.
- [x] **MP16. Implement atomic `TablePersistence` (save-before-ack, unique settlement credits, crash restore). [senior] [agent]**
  Depends on: `MP10`, `MP14`, `MP15`. Read: `MULTIPLAYER.md` ("Save before acknowledging"), `src/multiplayer/TableSerializer.ts`.
  - **Files:** create `server/src/db/TablePersistence.ts` and `server/src/db/__tests__/TablePersistence.test.ts`.
  - **Spec:** Provides atomic SQLite commit helpers wrapping `TableEngine` / `TableRoundFlow` mutations BEFORE any WebSocket ack or broadcast is sent:
    - `getProcessedRequest(requestId: string, guestId: string): string | null` — returns previously recorded JSON ack if `requestId` was already committed by this guest (idempotent replay!).
    - `commitTableMutation(params: { table: TableRecord; ledgerDeltas: readonly LedgerDelta[]; processedRequest?: { requestId: string; guestId: string; responseJson: string }; deleteTable?: boolean; nowMs: number }): { updatedBalances: Map<string, number> }` — runs in ONE `better-sqlite3` transaction:
      1. If `processedRequest`, inserts into `processed_requests` (fail-safe against race).
      2. For each `delta` in `ledgerDeltas`, inserts into `ledger_entries` (unique `entry_id` guarantees a hand or insurance stake is NEVER charged or credited twice) and updates `guests.balance_half_chips = balance_half_chips + delta.deltaHalfChips` (enforcing `>= 0` CHECK).
      3. Upserts `tables(table_id, state_json, seq, updated_at)` using `serializeTable(table)` — OR deletes the row if `deleteTable` is true.
      4. Returns refreshed `balance_half_chips` for every affected `guestId`.
    - `loadAllTables(randomInt: RandomIntFn): TableRecord[]` — reads all rows from `tables` and deserializes via `deserializeTable`.
    - `pruneOldProcessedRequests(olderThanMs: number): number` — bounds table growth (e.g., 24h retention).
  - **Tests:** Verify atomic rollback if any delta causes negative balance (table state AND ledger remain untouched); verify duplicate `entry_id` aborts without double-credit; verify duplicate `request_id` replays exact stored response without modifying balances; verify `loadAllTables` restores exact shoe & state after reopening DB file.
  - **Done when:** All server gates pass.
- [x] **MP17. Build HTTP API server, OWASP session cookies, and rate limiter. [junior] [agent]**
  Depends on: `MP15`. Read: `MULTIPLAYER.md` ("Returning guests", "Hosting test"), `server/src/db/GuestRepository.ts`.
  - **Files:** create `server/src/http/SessionCookie.ts`, `server/src/http/RateLimiter.ts`, `server/src/http/HttpServer.ts`, and `server/src/http/__tests__/HttpServer.test.ts`.
  - **Spec:** Built directly on Node's `node:http` (`Q19`):
    - `SessionCookie.ts`: cookie name `dsb_session` (no `Domain` attribute -> host-only), flags `HttpOnly; SameSite=Strict; Path=/` plus `Secure` whenever `config.cookieSecure` is true, `Max-Age` matching `SESSION_TTL_DAYS`. Pure parse/format helpers.
    - `RateLimiter.ts`: injectable-clock sliding-window/token-bucket rate limiter keyed by client IP (respecting single trusted proxy hop only when configured) and route category (strict limit for `/api/recovery/redeem`, e.g. 5 attempts / 15 min per IP + global cap).
    - `HttpServer.ts` endpoints (all API responses set `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, reject bodies > 4 KB with `413`, and validate `Origin` header on state-changing `POST` routes against `config.allowedOrigins` returning `403` on mismatch):
      - `GET /healthz` -> `200 { status: "ok", protocolVersion, activeTables }`
      - `POST /api/session` -> validates existing `dsb_session` cookie (renewing if needed) or creates a new guest + sets cookie; returns `{ guestId, balanceHalfChips, hasRecoveryCode, protocolVersion, maxSeats }`.
      - `POST /api/recovery/generate` -> requires valid session cookie; returns `{ recoveryCode }` ONCE.
      - `POST /api/recovery/redeem` -> rate-limited (`429` with `Retry-After` on limit); body `{ recoveryCode }`; sets new session cookie for restored guest and returns `{ guestId, balanceHalfChips, newRecoveryCode }`.
      - `POST /api/chips/reset` -> requires valid session cookie; checks `hasActiveWager(guestId)` callback + 5-min cooldown; returns `200 { balanceHalfChips }` or `409`/`429` with clear reason & `cooldownEndsAtMs`.
  - **Tests:** Supertest-free `node:http` integration tests against ephemeral port `0` covering cookie attributes, session persistence across requests, recovery generate + redeem revoking old cookie, rate-limit `429`, bad `Origin` `403`, oversized body `413`, `Cache-Control: no-store`, and chip reset rules.
  - **Done when:** All server gates pass.
- [x] **MP18. Build single-writer `TableActor`, WebSocket gateway (`WsServer`), and server entry point. [senior] [agent]**
  Depends on: `MP11`, `MP16`, `MP17`. Read: `MULTIPLAYER.md` ("Keeping the game and the chips consistent", "Hosting test"), `src/multiplayer/SeatRegistry.ts`, `server/src/db/TablePersistence.ts`.
  - **Files:** create `server/src/ws/TableActor.ts`, `server/src/ws/WsServer.ts`, `server/src/index.ts`, and `server/src/ws/__tests__/TableActor.test.ts`.
  - **Spec:**
    - `TableActor.ts`: wraps one `TableRecord` + `TablePersistence` + real timer handle. Every operation (`join`, `clientAction`, `leave`, `disconnect`, `timerTick`) executes sequentially through a per-table serialized queue so actions, joins, and deadlines NEVER interleave.
      - Checks `getProcessedRequest(requestId, guestId)` first; if found, re-sends cached `action_ack` immediately without re-executing.
      - Runs pure `TableEngine`/`TableRoundFlow` mutation; on `ok: true`, commits via `TablePersistence.commitTableMutation` **BEFORE** sending `action_ack`, broadcasting ordered `TableEvent`s (`seq`), or sending per-owner `private_state`!
      - Schedules a single `setTimeout` (`.unref()`-safe) for `nextDeadlineMs` (re-arming on every state change).
    - `WsServer.ts` (using `ws` attached to `HttpServer` `upgrade` event on `/ws`):
      - Validates `Origin` against `config.allowedOrigins` and validates `dsb_session` cookie BEFORE completing WebSocket handshake (`401`/`403` on failure).
      - Enforces `maxPayload: MAX_WS_PAYLOAD_BYTES` (4 KB) and per-connection message rate limit.
      - Requires client `hello` with `protocolVersion`; if mismatch, sends `version_mismatch` and closes cleanly (`4001`).
      - Routes join through `SeatRegistry.joinOrReconnect` (serialized with table actors); on `TABLE_BUSY`, sends `table_busy` and closes cleanly. On second-tab takeover, sends `session_replaced` to old socket and closes it.
      - Runs ping/pong heartbeat interval (e.g. ping every 15s, terminate socket if no pong before next ping) -> socket close immediately triggers `markDisconnected` (30s grace).
      - On `request_snapshot` or initial welcome, sends `buildPublicSnapshot` + owner's `buildPrivatePlayerState`.
    - `server/src/index.ts`: boots DB, restores persisted tables via `TablePersistence.loadAllTables(crypto.randomInt)` calling `prepareRestoredTableForReconnect` and registering them in `SeatRegistry` + `TableActor` BEFORE opening HTTP/WS listener; handles `SIGINT`/`SIGTERM` graceful shutdown (stops accepting connections, flushes actors, closes DB).
  - **Tests:** `TableActor.test.ts` verifying strict serialization, save-before-broadcast ordering (spy asserts DB commit happens before socket send), duplicate `requestId` cache replay, and timer reschedule accuracy.
  - **Done when:** All server gates pass and `node dist/index.js` boots cleanly against a temp SQLite path.
- [x] **MP19. Add server end-to-end WebSocket, restart-recovery, and OWASP security tests. [senior] [agent]**
  Depends on: `MP12`, `MP18`. Read: `MULTIPLAYER.md` ("Correctness test", "Hosting test").
  - **Files:** create `server/src/__tests__/MultiplayerServer.e2e.test.ts` and `server/src/__tests__/Security.test.ts`.
  - **Spec:** Spins up real `HttpServer` + `WsServer` + file-backed temp SQLite DB + injectable fixed shoe (for deterministic e2e scenarios):
    - `MultiplayerServer.e2e.test.ts`:
      1. Two WS clients bootstrap sessions via `POST /api/session`, connect to `/ws`, bet, hit, stand, complete dealer turn, and verify exact DB balances and ordered `seq` events.
      2. Eighth client connects while 7 are seated on Table A -> automatically seated on new Table B; one guest leaves A -> 9th guest fills A.
      3. Second browser tab for Guest 1 connects -> old tab receives `session_replaced` and closes; new tab receives live snapshot and finishes hand.
      4. Exact `MULTIPLAYER.md` 2-guest scenario (bet 20 vs Ace, natural + insurance + double + dealer natural) with duplicate `requestId` retry after double -> exact balances (`1000` and `980`).
      5. **Hard restart recovery:** shut down server immediately after Guest 2's double (and in a second test, immediately after settlement), start a fresh server instance against the same SQLite file, reconnect both clients -> verify exact remaining shoe cards, hands, and final balances with zero double charges or double credits.
    - `Security.test.ts`:
      1. WebSocket upgrade with disallowed `Origin` -> rejected `403`.
      2. WebSocket upgrade without cookie or with revoked/expired cookie -> rejected `401`.
      3. Client A sends `hit` targeting Client B's `seatId`/`handId` -> rejected (`NOT_SEAT_OWNER`), state unchanged.
      4. Oversized WS message (> 4 KB) -> rejected/closed without crashing server.
      5. Rapid WS spam exceeds connection rate limit -> throttled/rejected cleanly.
      6. Stale `protocolVersion` in `hello` -> receives `version_mismatch`.
      7. Dead client ignoring pings -> dropped on heartbeat expiry, entering 30s grace.
      8. Recovery brute-force -> blocked with `429`.
      9. Captured log stream across the run contains zero session tokens, zero raw recovery codes, and zero hidden hole-card ranks/suits.
  - **Done when:** Both suites pass reliably in under 15 seconds and all server gates pass.
- [x] **MP22. Build `MultiSeatCardVisualizer` with staggered deals, catch-up skip, and split inspection. [senior]**
  Depends on: `X1`, `MP20`, `MP21`. Read: `MULTIPLAYER.md` ("Seven seats need a layout and pacing test"), `src/scenes/components/CardAnimator.ts` (from `X1`), `src/scenes/components/SeatArcLayout.ts`, `src/scenes/components/FeltTexture.ts`.
  - **Files:** create `src/scenes/components/MultiSeatCardVisualizer.ts`; edit `src/scenes/components/FeltTexture.ts` (accept optional `spotCount = SPOT_COUNT` in `createFeltTexture` / `paintSpots` and paint spot `i` at `SeatArcLayout.seatSlotAngleRadians(i)`, so a 6-seat table paints slots 0–5 with the local spot still centred, `ROADMAP.md` Q25).
  - **Spec:**
    - Consumes `PublicTableSnapshot` (full reconcile / snap-to-pose on join, reconnect, `seq` gap, or returning from a background tab via `document.visibilityState`) and ordered `TableEvent`s (local non-blocking animations!).
    - Staggered deal pacing: when multiple `card_dealt` events arrive during an opening deal, start each flying card at `DEAL_CADENCE_MS = 120` ms intervals using `sampleDealMotion` so a 16-card 7-seat deal completes in ~2.3 seconds instead of 8.3 seconds.
    - Catch-up skip: if a new phase/turn starts or queued animations exceed a short lag threshold (e.g., `> 600 ms` behind server clock or tab was hidden), immediately snap older animations to their final poses so a slow device or background tab NEVER delays play.
    - Uses `CardMeshFactory.createHiddenCardMesh` for `{ kind: "hidden" }` dealer cards and `applyRevealedFaceToMesh` + flip animation on `dealer_hole_revealed`.
    - Tracks disposable materials cleanly (no leak across rounds or quality changes, honoring `U14`).
    - Supports expanding a neighbor seat's split hands on pointer tap/click (e.g., exposing `toggleExpandedNeighborSeat(seatIndex: number | null)` or mesh picking) so all hands of a split neighbor can be inspected on demand.
  - **Done when:** All client gates pass and **[needs human]** visual verification is recorded via `MP23`.
- [x] **MP23. Build scripted 7-seat / 6-seat layout prototype harness (First Decision Point). [junior]**
  Depends on: `MP22`. Read: `MULTIPLAYER.md` ("First decision point", "Seven seats need a layout and pacing test"), `ROADMAP.md` Q23 & Q25.
  - **Files:** create `src/debug/MultiSeatPreview.ts`; edit `src/debug/DebugManager.ts` (add `previewMultiSeatTable(seatCount?: 6 | 7)` dev command and `help()` entry) and `src/scenes/GameScene.ts` (support dev-only `?previewSeats=7` or `?previewSeats=6` query param when `NODE_ENV !== "production"`).
  - **Spec:** Builds a deterministic scripted `PublicTableSnapshot` + staggered deal playback showing:
    - All 7 (or 6) seats occupied, labeled `"Seat 1"`–`"Seat 7"` with `"You"` on the bottom-center local seat.
    - Local player holding 2–4 split hands alongside the active betting panel toggle, neighbor seats holding 2–3 fanned cards (plus one neighbor with split hands), per-seat total/bet badges, active-turn seat highlight, and a dealer Ace + hidden hole card.
    - Logs measured staggered deal duration and FPS sample in console.
  - **Done when:** **[needs human]** tested on a real landscape phone (e.g., 844×390 or equivalent) and desktop at both 7 seats and 6 seats, checking card legibility, local split hands, active-seat highlight, neighbor spacing, and betting panel clearance; record result in `TASKS.md` section V and record the 7-vs-6 decision in `ROADMAP.md` open question 25.
- [x] **MP25. Define mode-agnostic `TableSession` interface and `SoloTableSession` adapter. [senior] [agent]**
  Depends on: `MP24` (same lane). Read: `MULTIPLAYER.md` ("What DSB can reuse"), `CONTEXT.md` section 5, `src/ui/GameUI.ts`, `src/ui/StatusUI.ts`, `src/ui/NavigationUI.ts`, `src/ui/BettingUI.ts`, `src/ui/GameActionUI.ts`, `src/game/BlackjackGame.ts`.
  - **Files:** create `src/game/TableSession.ts`, `src/game/SoloTableSession.ts`, and `src/game/__tests__/SoloTableSession.test.ts`; edit `src/ui/GameUI.ts`, `src/ui/StatusUI.ts`, `src/ui/NavigationUI.ts`, `src/ui/BettingUI.ts`, `src/ui/GameActionUI.ts`, `src/scenes/GameScene.ts`.
  - **Spec:** Decouple `src/ui/` from solo-only `BlackjackGame.getGameActions()` so one UI layer drives both Solo and Online (`MULTIPLAYER.md`):
    - `TableSession` interface exposes:
      - `readonly mode: "solo" | "online"`
      - Read-only view queries: `getGameState()`, `getGameResult()`, `getPlayerFunds()`, `getCurrentBet()`, `getLastBet()`, `getPlayerHands()`, `getActivePlayerHandIndex()`, `getActivePlayerHandInfo()`, `getDealerHand()`, `getDealerScore()`, `getDealerFullScore()`, `canHit()`, `canStand()`, `canDoubleDown()`, `canSplit()`, `isInsuranceOfferOpen()`, `getInsuranceBetAmount()`, `getInsuranceResultMessage()`, `isActionInProgress()`, `isWholeChipBettingOnly()`.
      - Optional online-view metadata (`getOnlineTableView(): OnlineHudState | null` returning seat badges, acting seat, phase deadline countdown ms, watching-until-next-round flag, connection status, `canPass`, `canResetOnlineChips`, `resetCooldownEndsAtMs`, `leaveRequiresWarning`).
      - Actions: `sitDown()`, `confirmBet(amount)`, `passBet()`, `sameBet()`, `changeBet()`, `hit()`, `stand()`, `doubleDown()`, `split()`, `takeInsurance()`, `declineInsurance()`, `leaveTable()`, `requestOnlineChipReset()`.
    - `SoloTableSession`: thin zero-overhead adapter over `BlackjackGame` preserving 100% of existing solo behavior, `localStorage` persistence, and `AnimationSink` awaiting.
    - Migrate `GameUI` and its 4 sub-panels (`StatusUI`, `NavigationUI`, `BettingUI`, `GameActionUI`) to take `TableSession` instead of `BlackjackGame`. Keep `GameScene.getBlackjackGame()` working in solo mode for `DebugManager`.
  - **Tests:** `SoloTableSession.test.ts` plays a full solo round (bet, hit, double, split, insurance, leave, same bet) through `TableSession` and asserts exact parity with `BlackjackGame`; all existing solo tests pass unchanged.
  - **Done when:** All client gates pass and `src/ui/` has zero calls to `getGameActions()`.
- [x] **MP26. Build browser `OnlineClient` and `OnlineTableSession`. [senior] [agent]**
  Depends on: `MP5`, `MP24`, `MP25`. Read: `MULTIPLAYER.md` ("Keeping the game and the chips consistent", "What the website owner runs"), `src/multiplayer/Protocol.ts`, `src/game/TableSession.ts`.
  - **Files:** create `src/multiplayer/OnlineClient.ts`, `src/multiplayer/OnlineTableSession.ts`, `src/multiplayer/__tests__/OnlineClient.test.ts`, and `src/multiplayer/__tests__/OnlineTableSession.test.ts`.
  - **Spec:**
    - `OnlineClient.ts` (injectable `fetchFn`, `webSocketFactory`, and timer functions for pure Node Jest tests!):
      - Connection states: `"disconnected" | "connecting" | "connected" | "reconnecting" | "version_mismatch" | "table_busy" | "session_replaced" | "offline"`.
      - `connect()`: calls `POST /api/session` (`credentials: "include"`), opens WebSocket to `/ws`, sends `hello { protocolVersion: PROTOCOL_VERSION }`, stores latest `PublicTableSnapshot` and `PrivatePlayerState`.
      - Tracks `lastSeq`; if an incoming `TableEvent` has `event.seq !== lastSeq + 1`, immediately sends `request_snapshot` and replaces local view from the fresh snapshot.
      - Generates unique `requestId` (`crypto.randomUUID()` with fallback) per action, tracks pending request timeout/retry (retrying the SAME `requestId` on transient reconnect), never queues offline bets.
      - Exponential backoff reconnect (`1s -> 2s -> 4s -> max 15s` with jitter); stops reconnecting on deliberate `disconnect()`, `session_replaced`, or `version_mismatch`.
      - Exposes HTTP helpers: `generateRecoveryCode()`, `redeemRecoveryCode(code)`, `requestChipReset()`.
      - Emits typed callbacks `onSnapshot`, `onEvent`, `onPrivateState`, `onConnectionStateChanged`, `onActionError`.
    - `OnlineTableSession.ts`: implements `TableSession` (`mode = "online"`, `isWholeChipBettingOnly() = true`) over `OnlineClient`:
      - Maps `PublicTableSnapshot` + `PrivatePlayerState` into `TableSession` queries (converting half-chips to display amounts via `halfChipsToChips`).
      - Maps `confirmBet(amount)` -> `place_bet` with current `betDecisionId`; `sameBet()` -> `place_bet(lastBetChips)` during the `Betting` window only; `passBet()` -> `pass_bet`; `hit`/`stand`/`doubleDown`/`split`/`takeInsurance`/`declineInsurance` -> matching `ClientMessage` with `roundId`, `seatId`, `handId`.
      - Exposes `getOnlineTableView()` with live remaining seconds computed from `phaseDeadlineMs` adjusted by `serverNowMs` clock offset.
  - **Tests:** Mocked `fetch` + fake `WebSocket` tests covering session bootstrap, `hello` + snapshot, ordered `seq` events, `seq` gap -> automatic `request_snapshot`, reconnect with backoff, `version_mismatch` / `table_busy` / `session_replaced` handling, `sameBet` only active in `Betting`, and `OnlineTableSession` legal-action mapping.
  - **Done when:** All client gates pass (including `MultiplayerBoundary.test.ts` — keep `OnlineClient` browser-safe with zero Babylon/Node-only imports).
- [x] **MP27. Wire mode selection and persistent `OnlineClient` above `GameScene` in `src/index.ts`. [junior]**
  Depends on: `MP22`, `MP25`, `MP26`. Read: `MULTIPLAYER.md` ("What DSB can reuse" GameScene row), `CONTEXT.md` section 5 ("Boot and scene switching"), `src/index.ts`, `src/scenes/GameScene.ts`.
  - **Files:** edit `src/index.ts` and `src/scenes/GameScene.ts`; create `src/scenes/components/OnlineGameController.ts`.
  - **Spec:**
    - In `src/index.ts` (`Game`), hold `activeMode: "solo" | "online" = "solo"` and `onlineClient: OnlineClient | null = null` **above `GameScene`**.
    - Opening `SettingsScene` disposes `GameScene` as today, while keeping `this.onlineClient` connected in `Game`! Returning from `SettingsScene` constructs a fresh `GameScene` attached to the existing `OnlineTableSession`, which immediately redraws the latest server snapshot on `scene.executeWhenReady` with zero dropped connection.
    - Add `switchMode("solo" | "online")` on `Game`: switching to `"online"` lazily creates/connects `OnlineClient` and recreates `GameScene` in online mode; leaving online mode cleanly calls `onlineClient.disconnect()` and returns to `"solo"` with local solo saves untouched.
    - In `GameScene.ts`: accept `session: TableSession` + optional `onlineClient` + `onJoinOnline` / `onReturnToSolo` callbacks. When `session.mode === "solo"`, instantiate `CardVisualizer` + `GameController` (unchanged!). When `session.mode === "online"`, instantiate `MultiSeatCardVisualizer` + `OnlineGameController` (which subscribes to `OnlineClient` snapshots/events, drives `MultiSeatCardVisualizer`, and refreshes `GameUI` + countdown tick).
    - Do NOT mount `DebugManager` in online mode (keeps solo debug commands completely separate from online tables, per `MULTIPLAYER.md`).
  - **Done when:** All client gates pass and **[needs human]** verified in browser: opening Settings mid-online-hand and clicking Back to Game keeps the WebSocket open and redraws the live table; solo mode & solo reload restoration are unchanged.
- [x] **MP28. Add online entry, seat HUD, countdowns, Pass/Same Bet, and status banners to `GameUI`. [junior]**
  Depends on: `MP25`, `MP26`, `MP27`. Read: `MULTIPLAYER.md` ("What the website owner runs", "How an open table would play"), `ROADMAP.md` Q20, Q23, Q24, `src/ui/NavigationUI.ts`, `src/ui/BettingUI.ts`, `src/ui/StatusUI.ts`, `src/ui/GameActionUI.ts`.
  - **Files:** edit `src/ui/NavigationUI.ts`, `src/ui/BettingUI.ts`, `src/ui/StatusUI.ts`, `src/ui/GameActionUI.ts`, `src/ui/GameUI.ts`; create `src/ui/SeatHudUI.ts` (keeps `StatusUI` well under 800 lines!).
  - **Spec:**
    - `NavigationUI`: when `getMultiplayerServiceUrl()` is non-null and in `solo` `Initial` state, show **Join an open table** button beside **Sit Down** (solo). When `getMultiplayerServiceUrl()` is `null`, hide it completely.
    - `BettingUI`: when `session.isWholeChipBettingOnly()` is true, use `addWholeChip` so fractional `.5` balances cannot create invalid bets; show a **Pass** button and a **Same Bet** shortcut (when `lastBet` is affordable) during the online `Betting` window; show the live betting countdown (`15s`); when broke (`canResetOnlineChips` or balance `< MIN_BET` online), show **Reset Chips** button (or remaining cooldown text if within the 5-minute cooldown) separate from solo's Settings message.
    - `SeatHudUI` (rendered in online mode only): draws compact per-seat badges anchored to `SeatArcLayout` screen projections showing `"Seat 1"`–`"Seat 7"` (with `"You"` badge on local seat), current bet, visible hand total, status pill (`Betting`, `Acting`, `Stood`, `Bust`, `Blackjack`, `Away`, `Disconnected`), and a clear glowing highlight on the acting seat.
    - `StatusUI`: in online mode, show live countdown timer during `Betting` / `Insurance` / `PlayerTurns`, show `"Waiting for Seat N..."` when another seat acts, `"Watching until next round"` when seated mid-round, and non-blocking banner states for `Reconnecting...`, `Table Busy (try again or play Solo)`, `Update Required (reload app)`, `Session Moved to Another Tab`, and `Offline — Solo Play Available` (with one-click return to Solo).
    - `GameActionUI`: in online mode, allow Leave at any time — immediately when uncommitted, or via `ConfirmDialog` warning `"You have an active bet. Leaving will stand your remaining hands without refunding your bet."` when `leaveRequiresWarning` is true. Disable actions cleanly while a server request is in flight.
  - **Done when:** All client gates pass and **[needs human]** two-browser + landscape-phone playtest verifies Join, Bet/Pass/Same Bet, Hit/Stand/Double/Split, Insurance, countdowns, seat HUD, Leave warning, Reconnect banner, and Solo fallback when service is stopped.
- [x] **MP29. Add Online Guest Recovery UI in `SettingsScene` and isolate solo Reset Funds. [junior]**
  Depends on: `MP26`, `MP27`. Read: `MULTIPLAYER.md` ("Returning guests"), `ROADMAP.md` D17, `src/scenes/SettingsScene.ts`, `src/ui/factories/DialogFactory.ts`.
  - **Files:** edit `src/scenes/SettingsScene.ts`, `src/index.ts`; create `src/ui/factories/RecoveryDialog.ts` (styled with `DialogStyles.ts` & `Theme.ts`).
  - **Spec:**
    - Pass active mode (`"solo" | "online"`) and optional online recovery handlers (`onGenerateRecoveryCode`, `onRedeemRecoveryCode`) into `SettingsScene`.
    - In `solo` mode: keep existing **Reset Funds** button unchanged (affecting only local solo `GameStorage`).
    - In `online` mode: hide solo **Reset Funds** (so players never confuse local solo funds with online chips) and show an **Online Guest Recovery** section with two buttons:
      1. **Get Recovery Code**: calls `onGenerateRecoveryCode()`, opens `RecoveryDialog` displaying the one-time code in monospace with a **Copy** button and explicit warning: `"Save this code privately. Anyone with this code can claim your online chip balance. It will not be shown again."`
      2. **Redeem Recovery Code**: opens `RecoveryDialog` input prompt; submits to `onRedeemRecoveryCode(code)`, shows clear error feedback on invalid/rate-limited code, and on success displays the newly rotated recovery code once while refreshing the restored online balance.
  - **Done when:** All client gates pass and **[needs human]** tested across two clean browser profiles: generating a code in Profile A and redeeming it in Profile B transfers the exact online chip balance, invalidates Profile A's session, and leaves solo saves untouched.
- [x] **MP30. Add `server/` CI job and browser bundle isolation check. [intern] [agent]**
  Depends on: `MP19`, `MP24`. Read: `.github/workflows/ci.yml`, `ENGINEERING.md` section 1, `MULTIPLAYER.md` ("What DSB can reuse").
  - **Files:** edit `.github/workflows/ci.yml`; create `DamnSimple-Blackjack/scripts/check-multiplayer-isolation.js` (or integrate into `scripts/check-bundle.js` if `G5` has landed).
  - **Spec:**
    - Add a `server-build-and-test` job to `.github/workflows/ci.yml` (working directory `server`, Node from `DamnSimple-Blackjack/.nvmrc`) running `npm ci`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build`.
    - Add a browser bundle isolation check running after `npm run build` in `DamnSimple-Blackjack/` verifying `dist/bundle.js` does NOT contain `better-sqlite3`, `better_sqlite3.node`, `ws/lib/websocket-server`, or `server/src/`.
  - **Done when:** Both CI jobs pass locally and in GitHub Actions, and deliberately importing a `server/` module from `src/` fails the check.
- [x] **MP31. Containerize the multiplayer service (`Dockerfile` and `docker-compose.example.yml`). [junior] [agent]**
  Depends on: `MP19`. Read: `MULTIPLAYER.md` ("What the website owner runs"), `server/package.json`.
  - **Files:** create `server/Dockerfile`, `server/.dockerignore`, and `server/docker-compose.example.yml`.
  - **Spec:**
    - Multi-stage `Dockerfile` (context at Git root so it can copy `DamnSimple-Blackjack/src/game/rules/`, `DamnSimple-Blackjack/src/game/Card.ts`, `DamnSimple-Blackjack/src/game/GameState.ts`, `DamnSimple-Blackjack/src/Constants.ts`, `DamnSimple-Blackjack/src/utils/Logger.ts`, `DamnSimple-Blackjack/src/multiplayer/`, and `server/`):
      - Builder stage: `node:24-slim` (with build tools for `better-sqlite3`), runs `npm ci` + `npm run build`, prunes devDependencies.
      - Runtime stage: `node:24-slim`, non-root `node` user, `ENV NODE_ENV=production PORT=3001 HOST=0.0.0.0 DB_PATH=/data/dsb-multiplayer.sqlite`, `VOLUME /data`, `EXPOSE 3001`, `HEALTHCHECK` calling `http://127.0.0.1:3001/healthz`.
    - `docker-compose.example.yml`: mounts host volume `./data:/data`, sets `ALLOWED_ORIGINS`, `COOKIE_SECURE=true`, `MAX_TABLES=50`, `restart: unless-stopped`, with inline comments showing Nginx/Caddy HTTPS + WSS reverse-proxy headers (`Upgrade`, `Connection`, `Origin`, `Host`).
  - **Done when:** `docker build -f server/Dockerfile .` succeeds (or verified on host with Docker) and container starts cleanly and reports healthy on `/healthz`.
- [x] **MP32. Add safe SQLite online backup script and restore verification test. [intern] [agent]**
  Depends on: `MP16`. Read: `MULTIPLAYER.md` ("What the website owner runs").
  - **Files:** create `server/scripts/backup-db.ts` and `server/src/__tests__/BackupRestore.test.ts`; edit `server/package.json` (add `"backup"` script).
  - **Spec:**
    - `backup-db.ts`: accepts `--db <sourcePath>` (default `process.env.DB_PATH`) and `--out <destPath>`; uses `better-sqlite3`'s native online `.backup(destPath)` API (safe while WAL server is live — never copies raw `.sqlite`/`.wal` files directly!). Verifies `PRAGMA integrity_check` on the backup file before exiting `0`.
    - `BackupRestore.test.ts`: writes guests, sessions, recovery codes, ledger entries, and a live mid-round table to a temp WAL database, runs the backup helper while the DB connection stays open and active, opens the backup file in a fresh `Database` + `TablePersistence` + `GuestRepository`, and asserts `integrity_check === "ok"` and 100% identical balances and deserialized table state/shoe.
  - **Done when:** All server gates pass and `BackupRestore.test.ts` proves zero-loss online backup and restore.
- [x] **MP35. Harden table serialization, disconnect-grace insurance, and early betting close. [junior] [agent]**
  Read: `MULTIPLAYER.md` ("How an open table would play", "Correctness test"), `TableSerializer.ts`, `TableRoundFlow.ts`, `TableEngine.ts`.
  - **Files:** edit `DamnSimple-Blackjack/src/multiplayer/TableSerializer.ts`, `TableRoundFlow.ts`, `TableEngine.ts`, and `__tests__/TableSerializer.test.ts`, `TableRoundFlow.test.ts`, `TableEngine.test.ts`, `MultiplayerCorrectness.test.ts`.
  - **Spec:**
    - `TableSerializer.deserializeTable`: validate that `config.maxSeats` is a supported seat count (`6` or `7`), `seats.length === config.maxSeats`, and each `seats[i].seatIndex === i`, throwing a descriptive snapshot error on mismatch.
    - `TableSerializer.prepareRestoredTableForReconnect`: extend `phaseDeadlineMs` to at least `restartNowMs + config.disconnectGraceMs` only in interactive phases (`Betting`, `Insurance`, `PlayerTurns`), leaving non-interactive `Dealing` and `Settlement` display deadlines unstretched.
    - `TableRoundFlow.finishDealInterval`: keep an insurance-eligible bettor whose status is `"disconnected"` within `disconnectGraceMs` (`!seatForfeitsTurns(table, seat, nowMs)`) at `insuranceDecision = "pending"` and open the shared `Insurance` window so a within-grace reconnect can still decide (`closeInsurance` already declines on deadline).
    - `TableEngine.maybeCloseBettingEarly`: when `decidingSeats.length === 0` and at least one seated player (`leaving` or `disconnected`) already placed `betChips > 0`, close betting immediately instead of stalling until `phaseDeadlineMs`.
    - `MultiplayerCorrectness.test.ts`: add a mid-round disconnect test where a player disconnects with unresolved hands still pending (the existing Run A disconnect test calls `disconnect` after `Settlement` has already completed).
  - **Done when:** unit and correctness tests fail without each fix and all client and server gates pass.
- [x] **L12. Let a deployed build update. [1.0] [junior]**
  `src/sw.js` serves cache-first under a fixed `CACHE_NAME`, so a new bundle never
  reaches a returning player, and a deploy-time `<meta name="dsb-multiplayer-url">`
  edit in `index.html` (`ROADMAP.md` `Q20`) stays hidden behind cached HTML. Use
  `CACHE_NAME = "ds-blackjack-__BUILD_ID__"`. In `webpack.common.js`, give the
  `sw.js` copy pattern a `transform` that replaces `__BUILD_ID__` with a build
  timestamp. In `install`, fetch the app shell with
  `new Request(url, { cache: "reload" })` so the HTTP cache cannot serve old files,
  and serve navigation/`index.html` requests network-first (updating the cache and
  falling back to cached `index.html` when offline).
  - Done when: **[needs human]** serve a build, load it, rebuild (or edit
    `index.html`), reload, and the updated HTML and bundle are live with no old
    cache left. Offline still works.
- [x] **L11. Keep the debug manager out of production. [1.0] [junior] [agent]**
  Depends on `L9`. `GameScene` always builds `DebugManager`, which sets `window`
  globals, and `index.ts` sets `window.engine`. Give `GameController` an
  `onDebugRefresh: () => void` callback in place of the `DebugManager` it holds.
  Build `DebugManager` only when `process.env.NODE_ENV !== "production"`.
  - Done when: in a production build `window.debug` and `window.game` are undefined
    and `dist/bundle.js` does not contain `debugStartSplitHand`. If webpack keeps
    that code, stop and ask. Under `npm start`, `debug.help()` still works.
- [x] **MP36. Scope `processed_requests` per guest and prune expired server state. [junior] [agent]**
  Read: `server/src/db/migrations.ts`, `TablePersistence.ts`, `GuestRepository.ts`, `RateLimiter.ts`.
  - **Files:** edit `server/src/db/migrations.ts`, `server/src/db/TablePersistence.ts`, `server/src/db/GuestRepository.ts`, `server/src/http/RateLimiter.ts`, `server/src/index.ts`, and `server/src/db/__tests__/Database.test.ts`, `TablePersistence.test.ts`, `GuestRepository.test.ts`, `server/src/http/__tests__/RateLimiter.test.ts`, `server/src/ws/__tests__/TableActor.test.ts`.
  - **Spec:**
    - Add forward migration `version: 2` in `migrations.ts` rebuilding `processed_requests` with composite `PRIMARY KEY (guest_id, request_id)` (never edit migration `version: 1`) so Guest B reusing a `requestId` previously sent by Guest A cannot hit a primary-key collision and roll back Guest B's action.
    - Add pruning methods for expired/revoked `sessions` rows in `GuestRepository` and expired empty buckets in `RateLimiter`, and schedule periodic cleanup (`.unref()`, cleared on `shutdown()`) alongside `TablePersistence.pruneOldProcessedRequests` in `startMultiplayerServer`.
    - Test v1-to-v2 schema migration, cross-guest identical `requestId` commits (`"req-1"` from two guests), and pruning of expired vs. live entries.
  - **Done when:** all server gates pass and cross-guest `requestId` reuse succeeds without rollback.
- [x] **MP37. Revoke live WebSockets on recovery redemption and make table joins atomic. [senior] [agent]**
  Depends on: `MP36`. Read: `MULTIPLAYER.md` ("Returning guests", "Keeping the game and the chips consistent"), `HttpServer.ts`, `WsServer.ts`, `TableActor.ts`.
  - **Files:** edit `server/src/http/HttpServer.ts`, `server/src/ws/WsServer.ts`, `server/src/ws/TableActor.ts`, `server/src/index.ts`, `server/src/__tests__/Security.test.ts`, `server/src/ws/__tests__/TableActor.test.ts`.
  - **Spec:**
    - Add `onSessionsRevoked?: (guestId: string) => void` to `HttpServerDependencies` and wire it in `startMultiplayerServer` to `WsServer` so a successful `POST /api/recovery/redeem` immediately sends `session_replaced` and closes (`CLOSE_SESSION_REPLACED`, `4000`) every open WebSocket belonging to that `guestId`, even before the redeeming browser connects over WebSocket.
    - Wrap `SeatRegistry.joinOrReconnect` and `TableActor.onJoined` persistence in one rollback boundary: if `commitTableMutation` throws during a join, restore both the in-memory `TableRecord` and `SeatRegistry.guestToTable` so no unpersisted `"occupied"` ghost seat remains.
    - Add a `Security.test.ts` case verifying Browser A's live WebSocket is terminated immediately when Browser B redeems the recovery code over HTTP and cannot place a bet, plus a `TableActor.test.ts` case verifying join rollback on commit failure.
  - **Done when:** all server gates pass and both regression tests fail without the fix.
- [x] **MP38. Wire `TRUST_PROXY` in server configuration and fix reverse-proxy examples. [intern] [agent]**
  Depends on: `MP37`. Read: `server/src/config.ts`, `HttpServer.ts`, `server/docker-compose.example.yml`, `ROADMAP.md` `Q32`.
  - **Files:** edit `server/src/config.ts`, `server/src/index.ts`, `server/docker-compose.example.yml`, `server/src/__tests__/ConfigAndLogger.test.ts`, `server/src/__tests__/Security.test.ts`.
  - **Spec:**
    - Add `TRUST_PROXY` (`boolean`, default `false`) to `ServerConfig` (`trustProxy`) and `loadConfig` in `server/src/config.ts`, and pass `options.trustProxy ?? config.trustProxy` into `HttpServer` in `startMultiplayerServer`.
    - Update `server/docker-compose.example.yml` to set `TRUST_PROXY: "true"` behind the loopback host proxy and fix the Nginx/Caddy snippets to serve static game assets alongside proxied `/api/` and `/ws` (plus subpath prefix stripping per `ROADMAP.md` `Q32`) instead of sending all of `location /` to port `3001`.
    - Test `TRUST_PROXY=true` and `TRUST_PROXY=false` end-to-end through `loadConfig` + `startMultiplayerServer` with distinct `X-Forwarded-For` addresses.
  - **Done when:** distinct proxied IPs get separate recovery-redeem rate-limit buckets when `TRUST_PROXY=true`, and all server gates pass.
- [x] **MP39. Align 6-seat felt spots with `SeatArcLayout` and update felt on `maxSeats`. [junior] [agent]**
  Read: `FeltTexture.ts`, `SeatArcLayout.ts`, `TableEnvironment.ts`, `GameScene.ts`, `ROADMAP.md` `Q25`.
  - **Files:** edit `DamnSimple-Blackjack/src/scenes/components/FeltTexture.ts`, `TableEnvironment.ts`, `OnlineGameController.ts`, `DamnSimple-Blackjack/src/scenes/GameScene.ts`; create `DamnSimple-Blackjack/src/scenes/components/__tests__/FeltSpotAlignment.test.ts`.
  - **Spec:**
    - Fix horizontal spot placement in `FeltTexture.paintSpots` to account for `feltUvAt`'s `1 - u` horizontal mirror (`+X` in 3D world space maps to screen-left / `canvasX < cx`), so a 6-seat table omits the same screen-left spot (`visualSlot = 6`) on the felt as `SeatArcLayout` omits for cards and badges.
    - Expose a pure helper returning the painted spot centers so Node tests can verify UV alignment without a browser canvas.
    - Let `TableEnvironment` rebuild or update the felt texture when `spotCount` (`6` vs `7`) changes; trigger it in `OnlineGameController` when `snapshot.maxSeats` arrives or changes, and in `GameScene.showMultiSeatPreview(seatCount)` so `?previewSeats=6` renders 6 circles.
    - Add `FeltSpotAlignment.test.ts` asserting for both `6` and `7` seats that every `computeSeatAnchor` projects via `feltUvAt` onto a painted spot circle center and no extra circle is painted at the omitted 7th slot for 6 seats.
  - **Done when:** `FeltSpotAlignment.test.ts` and all client gates pass, and **[needs human]** `?previewSeats=6` and a `MAX_SEATS=6` online table show 6 circles aligned under the 6 seats.
- [x] **MP41. Fix online `StatusUI`, `SeatHudUI`, and `BettingUI` readouts outside the active turn. [junior] [agent]**
  Read: `OnlineTableSession.ts`, `StatusUI.ts`, `SeatHudUI.ts`, `BettingUI.ts`, `ROADMAP.md` `Q31`.
  - **Files:** edit `DamnSimple-Blackjack/src/multiplayer/OnlineTableSession.ts`, `DamnSimple-Blackjack/src/game/TableSession.ts`, `DamnSimple-Blackjack/src/ui/StatusUI.ts`, `SeatHudUI.ts`, `BettingUI.ts`, `DamnSimple-Blackjack/src/multiplayer/__tests__/OnlineTableSession.test.ts`.
  - **Spec:**
    - In `OnlineTableSession`, return a valid fallback display hand index (`0` or last active hand) whenever `seat.hands.length > 0` and `seat.activeHandId === null`, so `StatusUI` displays the local player's score during `Dealing`, `Insurance`, neighbors' `PlayerTurns`, `DealerTurn`, and `Settlement` instead of `"--"`, and never renders `"HAND 0 OF 2"`.
    - Report total committed hand stakes (`seat.hands` sum when hands exist, falling back to `seat.betChips`) so doubled and split bets do not drop back to the initial stake once the turn advances.
    - Add server-clock-adjusted `resetCooldownRemainingMs` on `OnlineHudState` (computed with `client.getServerNowMs()`) and use it in `BettingUI` instead of local `Date.now()`.
    - In `SeatHudUI` and `buildSeatBadge`, show `"Win"` / `"Push"` / `"Lost"` (or a concise split summary when hand results differ) during `Settlement` instead of `"Stood"`, and mark a split seat `"Bust"` only when all of its hands busted.
    - Expand `OnlineTableSession.test.ts` to cover `Dealing`, `Insurance`, neighbor `PlayerTurns`, `DealerTurn`, and `Settlement` for natural, doubled, and split hands, plus clock-skewed chip-reset cooldowns.
  - **Done when:** all client gates pass and `OnlineTableSession.test.ts` covers every phase readout.
- [x] **MP42. Guard WebSocket handshake failures, allow Solo recovery redemption, and harden subpath SW bypass. [senior] [agent]**
  Depends on: `MP41`. Read: `ROADMAP.md` `Q30`, `Q32`, `ENGINEERING.md` section 2 (800-line split rule), `OnlineClient.ts`, `SettingsScene.ts`, `RecoveryDialog.ts`, `src/index.ts`, `src/sw.js`.
  - **Files:** edit `DamnSimple-Blackjack/src/multiplayer/OnlineClient.ts` (splitting HTTP session/recovery helpers into a small companion module so every file stays under 800 lines), `DamnSimple-Blackjack/src/index.ts`, `DamnSimple-Blackjack/src/scenes/SettingsScene.ts`, `DamnSimple-Blackjack/src/ui/factories/RecoveryDialog.ts`, `DamnSimple-Blackjack/src/sw.js`, and `OnlineClient.test.ts`, `ServiceWorker.test.ts`.
  - **Spec:**
    - `OnlineClient`: set status to `"connected"` only when `"welcome"` arrives, and cap consecutive pre-`welcome` WebSocket failures (where `POST /api/session` returned `200` but the WS closed before `"welcome"`, as when cookies are blocked) by stopping automatic retries and entering `"offline"` instead of looping `/api/session` and minting orphan guests.
    - Per `ROADMAP.md` `Q30`, show **Online Guest Recovery** in `SettingsScene` whenever `getMultiplayerServiceUrl() !== null`: allow **Redeem Recovery Code** directly from Solo mode over HTTP (saving the host-only session cookie so **Join an open table** seats the recovered guest directly without creating a throwaway guest or 30-second disconnected ghost seat), and enable **Get Recovery Code** once an online session is active. Export and call a dialog cleanup helper from `RecoveryDialog.ts` in `SettingsScene.dispose()`.
    - Per `ROADMAP.md` `Q32`, update `src/sw.js` (and `ServiceWorker.test.ts`) so same-origin subpath multiplayer routes (`pathname.includes("/api/")`, `pathname === "/ws"`, `pathname.endsWith("/ws")`, or `pathname.includes("/ws/")`) also bypass the offline cache.
    - Add `OnlineClient.test.ts` cases for `redeemRecoveryCode` when `guestId` changes (`"guest-2"` to `"guest-1"`, exercising `forceReconnect`) and for pre-`welcome` handshake rejection transitioning cleanly to `"offline"`.
  - **Done when:** all client gates pass, every non-test file touched is under 800 lines, and **[needs human]** redeeming a recovery code from Solo Settings in a clean browser profile (`MP29`) joins directly as the recovered guest with no ghost seat.
- [x] **MP40. Pace mid-round and dealer card animations locally without `phase_changed` snapping. [senior] [agent]**
  Depends on: `MP39`. Read: `ROADMAP.md` `Q29`, `MULTIPLAYER.md` ("Seven seats need a layout and pacing test"), `MultiSeatCardVisualizer.ts`, `OnlineGameController.ts`.
  - **Files:** edit `DamnSimple-Blackjack/src/scenes/components/MultiSeatCardVisualizer.ts`, `OnlineGameController.ts` (and extract a pure event-pacing helper if needed); add unit tests under `DamnSimple-Blackjack/src/scenes/components/__tests__/`.
  - **Spec:**
    - Per `ROADMAP.md` `Q29`, keep server settlement immediate and stop `MultiSeatCardVisualizer.applyEvent` from snapping active animations on routine mid-round `phase_changed` events (`Insurance`, `PlayerTurns`, `DealerTurn`, `Settlement`). Snap only when `document.visibilityState === "hidden"`, on `applySnapshot`, when clearing for a new round (`Betting`, `Idle`, `Empty`), or when backlog exceeds catch-up lag.
    - Stagger `dealer_hole_revealed` and subsequent dealer `card_dealt` events locally before applying `round_settled` / `Settlement` to the HUD so players see the hole-card flip and dealer draws animate before the final win/loss banner appears (cancelling and snapping immediately if a new round starts or the tab is hidden).
    - Add a Node unit test replaying the exact synchronous event bursts emitted by `TableRoundFlow` for `playerHit`, `playerDouble`, `playerSplit`, and `runDealerAndSettle`, verifying that deal and flip animations are scheduled/run rather than cancelled at 0 ms.
  - **Done when:** all client gates pass and **[needs human]** online Hit, Double, Split, Hole-Card Reveal, and Dealer Draws animate smoothly in two browsers.
- [x] **MP43. Split browser online adapters out of shared `src/multiplayer/` and tighten boundary tests. [junior] [agent]**
  Depends on: `MP35`, `MP42`. Read: `ROADMAP.md` `D14`, `ENGINEERING.md` section 3, `MultiplayerBoundary.test.ts`, `server/tsconfig.json`, `server/Dockerfile`.
  - **Files:** move browser-only modules (`ClientConfig.ts`, `OnlineClient.ts` and any companion HTTP module, `OnlineTableSession.ts`, and their tests) into `DamnSimple-Blackjack/src/online/` (or `src/multiplayer/client/`), keeping pure shared modules in `src/multiplayer/`; update imports, `MultiplayerBoundary.test.ts`, `server/tsconfig.json`, and `server/Dockerfile`.
  - **Spec:**
    - Keep pure shared modules free of DOM globals (`document`, `WebSocket`, `fetch`, `location`) and `BlackjackGame` / `TableSession` imports, and enforce that rule in `MultiplayerBoundary.test.ts`.
    - Replace the cherry-picked `src/multiplayer/*.ts` file list in `server/tsconfig.json` with a directory glob over the pure shared folder.
  - **Done when:** client and server typechecks, tests, builds, and `check-multiplayer-isolation.js` pass.
- [x] **MP44. Gate `server/` test coverage, test type-checking, and Docker build in CI. [intern] [agent]**
  Depends on: `MP38`, `MP43`. Read: `.github/workflows/ci.yml`, `server/jest.config.js`, `server/Dockerfile`, `ENGINEERING.md` section 1.
  - **Files:** edit `server/jest.config.js`, `server/package.json`, `.github/workflows/ci.yml`.
  - **Spec:**
    - Add `collectCoverageFrom` (`src/**/*.ts`, `scripts/**/*.ts`, `!**/__tests__/**`) and `coverageThreshold` (set to measured baseline rounded down) in `server/jest.config.js`, plus `"test:coverage": "jest --coverage"` in `server/package.json`.
    - In `.github/workflows/ci.yml` (`server-build-and-test`), add `npx tsc -p tsconfig.jest.json --noEmit` (because `server/tsconfig.json` excludes `src/**/__tests__/**`), run `npm run test:coverage` in place of `npm test`, and run `docker build -f server/Dockerfile .` from the Git root so manual `COPY` drift in `server/Dockerfile` fails CI immediately.
  - **Done when:** all `server/` gates, coverage thresholds, test type-check, and `docker build` pass locally and in CI.

- [x] **G5. Check the bundle in CI. [1.0] [junior] [agent]**
  Depends on `L10`, `L11`. D10 asks for a size and content check. Add
  `scripts/check-bundle.js`: fail if `dist/bundle.js` is over a budget set 10%
  above the measured size, or contains `debugStartSplitHand`. Babylon has its own
  `console.` calls, so do not grep for that. Run it in CI after the build.
  - Done when: CI fails on a deliberately oversized bundle, tried once locally.

- [x] **MP45. Prevent `tableId` reuse and `ledger_entries` collisions across retirements and restarts. [junior] [agent]**
  Depends on: `MP37`, `MP43`. Read: `src/multiplayer/SeatRegistry.ts`, `src/multiplayer/TableTypes.ts` (`buildLedgerEntryId`), `server/src/db/TablePersistence.ts`, `server/src/index.ts`.
  - **Files:** edit `DamnSimple-Blackjack/src/multiplayer/SeatRegistry.ts`, `DamnSimple-Blackjack/src/multiplayer/__tests__/SeatRegistry.test.ts`, `server/src/db/TablePersistence.ts`, `server/src/index.ts`, `server/src/__tests__/MultiplayerServer.e2e.test.ts`.
  - **Spec:**
    - `SeatRegistry` initializes `nextTableNumber = 1` and only advances past active rows loaded from `tables`. Once `table-1` empties and retires (`DELETE FROM tables`), a server restart reopens `table-1` (`r-1`, `s-1`) and fails on `UNIQUE constraint failed: ledger_entries.entry_id` when the next bet commits.
    - Query the highest numeric `table-<n>` suffix recorded in SQLite across both `tables` and `ledger_entries` in `TablePersistence` at startup, and seed `SeatRegistry` above that high-water mark so a retired `tableId` is never reissued after a restart.
    - Add a unit test in `SeatRegistry.test.ts` and an E2E regression test in `MultiplayerServer.e2e.test.ts` covering: play round -> settle -> leave -> expire empty-table close timer (`0` tables) -> restart server -> join and settle a new round's bets without error.
  - **Done when:** the retirement + restart E2E regression test and all client and server gates pass.

- [x] **L14. Stop solo dealer drawing after all insured hands bust. [1.0] [junior] [agent]**
  In `GameActions.playDealerPhase`, a busted table with an insurance stake
  (`!anyPlayerHandStillInPlay && insuranceBetAmount > 0`) currently calls
  `executeDealerTurn()` whenever the dealer has no natural, drawing cards to 17+
  even though insurance depends only on the opening two-card hand. Per
  `ROADMAP.md` `Q44`, align solo with `TableRoundFlow.dealerMustDraw`: reveal the
  hole card, resolve insurance, and call `roundSettlement.finishRound()` without
  drawing when no player hand remains `InProgress` (and drop the redundant
  `&& this.insuranceBetAmount === 0` check on `dealerHasBlackjack`, since
  `determineWinnerForAllHands()` already calls `resolveInsurance()`). Update
  `SplitRound.test.ts`, add insured-bust and `DealerTurn` reload coverage in
  `Insurance.test.ts` and `ReloadMidAnimation.test.ts`, and update `CONTEXT.md`
  section 4 (`GameActions` step 4).
  - Done when: an insured solo round where every player hand busts reveals the
    dealer's hole card, settles insurance, and ends at two dealer cards both live
    and across a `DealerTurn` reload, and all gates pass.

- [x] **MP46. Rate-limit new guest creation on `POST /api/session`. [junior] [agent]**
  Depends on: `MP45`. Read: `server/src/http/HttpServer.ts` (`handleSession`), `server/src/http/RateLimiter.ts`, `ROADMAP.md` `Q45`.
  - **Files:** edit `server/src/http/RateLimiter.ts`, `server/src/http/HttpServer.ts`, `server/src/index.ts`, `server/src/http/__tests__/HttpServer.test.ts`, `server/src/__tests__/Security.test.ts`.
  - **Spec:**
    - In `HttpServer.handleSession`, validate any existing `dsb_session` cookie first (`authenticateRequest`) so returning and reconnecting guests renew unimpeded without consuming the creation budget.
    - When no valid session exists, enforce dedicated per-IP and global new-guest creation categories in `RateLimiter` (sized generously enough for shared NATs, with `StartOptions` override support for load testing in `MP33`), returning `429 RATE_LIMITED` with `Retry-After` before calling `guests.createGuestWithSession`.
    - Keep `MP46` scoped to rate limiting only; do not auto-delete `guests` rows in background cleanup (`ROADMAP.md` `Q45`).
  - **Done when:** valid session cookies renew normally under load, cookie-less `POST /api/session` floods receive `429` with `Retry-After` per IP and globally, and all server gates pass.

- [x] **MP33. Build multiplayer load-test and capacity measurement harness. [junior] [agent]**
  Depends on: `MP37`, `MP45`, `MP46`. See the [hosting checks](LOCAL-MULTIPLAYER-TESTING.md#hosting-checks).
  - **Files:** create `server/scripts/load-test.ts` and edit `server/package.json` (add `"load-test"` script).
  - **Spec:** Configurable CLI script (`--clients 35 --rounds 5 --max-tables 10 --disconnect-rate 0.15`) that starts an in-process or target server and drives automated WebSocket bot clients in waves (joining, betting, hitting/standing/doubling/splitting, occasional disconnects + reconnects, and leaving):
    - Measures and outputs a JSON + table summary: 50th/95th/99th percentile action ack latency, SQLite transaction write duration, peak RSS memory & estimated MB per active table, total tables opened, `TABLE_BUSY` rejection check when exceeding `max-tables`, and confirms active table count returns cleanly to `0` after the empty-table timer expires.
    - Exits non-zero if any balance invariant fails (total chips conserved against payouts) or any unhandled server error occurs.
  - **Done when:** `npm run load-test` in `server/` completes cleanly locally with 35+ concurrent clients, zero balance drift, and clean return to 0 tables.

- [x] **MP34. Write self-hosting guide (`docs/HOSTING.md`) and update project docs & manual matrix. [intern]**
  Depends on: `MP38`, `MP42`, `MP44`, `MP45`, `MP46`, `MP33`. Read: `ENGINEERING.md` section 7, [hosting checks](LOCAL-MULTIPLAYER-TESTING.md#hosting-checks), `ROADMAP.md` `Q32`, `docs/CONTEXT.md`, `docs/TOOLS.md`, `readme.md`.
  - **Files:** create `docs/HOSTING.md`; edit `docs/CONTEXT.md`, `docs/TOOLS.md`, `docs/ENGINEERING.md` (add `docs/HOSTING.md` to doc index), `docs/TASKS.md`, `readme.md`.
  - **Spec:**
    - `docs/HOSTING.md`: step-by-step operator guide covering single-container Docker deployment, setting `<meta name="dsb-multiplayer-url">` on the static site, same-site static + API reverse-proxy HTTPS + WSS configuration (Nginx & Caddy examples, including subpath prefix stripping per `ROADMAP.md` `Q32`) required by host-only `SameSite=Strict` cookies, environment variables (`ALLOWED_ORIGINS`, `TRUST_PROXY`, `COOKIE_SECURE`, `MAX_TABLES`, `MAX_SEATS`, `SESSION_TTL_DAYS`, `DB_PATH`), safe online backup & restore procedure (`MP32`), upgrade procedure (protocol version mismatch behavior), OWASP security checklist, and capacity sizing with `MP33`.
    - Update `docs/CONTEXT.md`, `docs/TOOLS.md` (add local dev commands for running client + `server/` together), and `readme.md` (document optional open tables & recovery codes).
  - **Done when:** Every link resolves, no code lists are duplicated in prose (`ENGINEERING.md` section 7), and a fresh operator can follow `docs/HOSTING.md` end-to-end.

- [x] **G4. Add the license and third-party notices. [1.0] [intern]**
  `readme.md` says no `LICENSE` file exists, and `package.json` has no author. Add
  an MIT `LICENSE`; the maintainer supplies the copyright name. Add
  `THIRD_PARTY_NOTICES.md` covering `elements.cardmeister.full.js` and the Babylon
  packages. The CardMeister file has no license header, so find its upstream
  license. If you cannot confirm it allows redistribution, stop and tell the
  maintainer: that blocks the release.
  - Done when: every file we ship has a known license.

- [x] **G11. Make the repository public. [1.0] [maintainer]**
  Do this before `G7`. The license is in place (`G4`). The full git history goes
  public, including old branches, and cannot be recalled. First scan
  every branch for secrets and personal data, for example with `gitleaks`, and
  delete any stale remote branch you do not want published. Enable GitHub Secret
  Scanning and Push Protection once the repository is public.
  - `gitleaks` found nothing in all branches on 2026-12-21. Repeat it if anything
    lands first.
  - Also turn on private vulnerability reporting, which `SECURITY.md` relies on,
    and approval for workflow runs from outside contributors.
  - Make the `damn-simple-blackjack` package public. Its visibility is separate
    from the repository's, and `HOSTING.md` expects no sign-in.
  - Done when: the scan is clean, the repository is public, and GitHub push
    protection is enabled.

- [x] **T8. Enforce `src/game/` and `src/game/rules/` import boundaries in Jest. [junior] [agent]**
  `ENGINEERING.md` section 3 forbids `src/game/` from importing `@babylonjs/*`,
  `scenes/`, or `ui/`, and restricts `src/game/rules/` to `Card`, `Constants`,
  and other rule modules, yet only `CoreBoundary.test.ts` and
  `MultiplayerBoundary.test.ts` exist. Add a dynamic directory-scanning boundary
  test for `src/game/` and `src/game/rules/`, and upgrade `CoreBoundary.test.ts`
  to match `MultiplayerBoundary.test.ts` (catching `require()`, dynamic
  `import()`, and side-effect `import "..."`).
  - Done when: adding a forbidden import in `src/game/` or `src/game/rules/`
    fails Jest, and all gates pass.

- [x] **T6. Lock down old save shapes. [1.0] [junior] [agent]**
  D6 is a promise with thin tests. Add fixtures of old saves: the legacy `playerHand`
  key, `insuranceTaken` with no `insuranceOfferResolved`, and a hand with no
  `isSplitHand`. Load each through `BlackjackGame`.
  - Done when: each loads into a playable state without clearing a key.

- [x] **L13. Harden round restoration against corrupt saves and non-finite funds. [1.0] [junior] [agent]**
  Depends on `T6`. `GameStorage.loadGameState` currently checks only
  `Array.isArray(h.cards)` on `playerHands`, so a null or malformed card or hand
  field inside `damnSimpleBlackjack_playerHands` passes `GameStorage` and throws
  an uncaught exception inside `GameActions.loadGameState` during
  `new BlackjackGame()`, blocking startup. Invalid `currentBet` and `gameResult`
  branches also return `emptyState` without calling `clearRoundData()`, and
  `PlayerFunds` accepts `NaN` or `Infinity`. Validate every serialized card
  (`Suit`, `Rank`, boolean `faceUp`) and hand field (finite non-negative `bet`,
  valid `GameResult`, boolean flags with legacy defaults matching `T6`), call
  `clearRoundData()` on any corrupt active-round snapshot while preserving `funds`
  and settings, guard `GameActions.loadGameState` so a bad round key never throws
  out of `BlackjackGame`, and reject non-finite amounts in `PlayerFunds` and
  `GameStorage.loadFunds`.
  - Done when: all `T6` legacy fixtures still load without clearing a key, corrupt
    card/hand/bet/result snapshots clear only `ROUND_KEYS` and start cleanly in
    `Initial` with funds and settings intact, and `PlayerFunds` rejects `NaN` and
    `Infinity`.

- [x] **K7. Decouple `src/core/` primitives from Blackjack storage and constants and enforce transitive purity. [junior] [agent]**
  Depends on `T8`, `L13`. `src/core/index.ts` re-exports `PlayerFunds` and `Deck`,
  which currently import `GameStorage` (pulling in `GameState` and
  `BlackjackGame` types) and `Constants` (`ROADMAP.md` `D12`), and
  `KeyValueStorage`'s default `backendProvider` probes `typeof localStorage` in
  Node 24, triggering an `ExperimentalWarning` when `--localstorage-file` is
  unset. Remove the `GameStorage` and `Constants` imports from `PlayerFunds` and
  `Deck` (give them game-agnostic defaults and pass `GameStorage`,
  `Constants.DEFAULT_FUNDS`, and `Constants.MIN_CARDS_BEFORE_SHUFFLE` from
  `BlackjackGame` / `HandManager`), guard `KeyValueStorage`'s default provider so
  Node's unconfigured `localStorage` getter is not tripped unless a browser
  `window` or test descriptor is present, and upgrade `CoreBoundary.test.ts` to
  walk the full transitive `ts.preProcessFile` dependency graph from
  `src/core/index.ts`.
  - Done when: zero Blackjack modules (`GameStorage`, `GameState`, `BlackjackGame`,
    `GameActions`, `Constants`, `rules/`, `multiplayer/`, `online/`) or rendering
    modules are transitively reachable from `src/core/index.ts`, `npm test` emits
    no Node `localStorage` `ExperimentalWarning`, and all gates pass.

- [x] **CS1. Upgrade shared money precision to integer cents and migrate solo/server wallets. [senior] [agent]**
  Depends on: `K7`, `L13`, `T6`. Read: `src/multiplayer/Chips.ts`, `src/game/PlayerFunds.ts`, `src/game/GameStorage.ts`, `server/src/db/migrations.ts`, `server/src/db/GuestRepository.ts`, `server/src/db/TablePersistence.ts`, `ROADMAP.md` `D6`, `D20`, `Q58`.
  - Introduce integer-cent money helpers (`CENTS_PER_CHIP = 100`) supporting exact 3:2 Blackjack, 19:20 Baccarat Banker commissions, and odd-cent poker pot remainders.
  - Add `CasinoWalletStorage` reading and migrating legacy `damnSimpleBlackjack_funds` without deleting or breaking existing Blackjack round snapshots (`D6`), while namespacing per-game active round state (`dsCasino_round_<gameId>`).
  - Add a forward-only SQLite migration converting `guests.balance_half_chips` and `ledger_entries.delta_half_chips` (`× 50` cents per half-chip) into integer-cent columns with compatibility tests.
  - Done when: unit and DB migration tests prove exact conversion of legacy solo saves and SQLite rows (including half-dollar balances), and all client and server gates pass.

- [x] **CS6. Enforce `src/casino/` and `src/games/*/` import boundaries in Jest. [junior] [agent]**
  Depends on: `T8`. Read: `src/core/__tests__/CoreBoundary.test.ts`, `src/multiplayer/__tests__/MultiplayerBoundary.test.ts`.
  - Extend AST import boundary tests so `src/casino/floor/` and every `src/games/<id>/rules/` package stay free of `@babylonjs/*`, DOM globals, scenes, UI, `server/`, and cross-game rule imports.
  - Done when: boundary tests fail on any forbidden import or browser global and all gates pass.

- [x] **CS7. Build pure 2D floor layout, analytical collision, and station trigger math (`src/casino/floor/`). [junior] [agent]**
  Depends on: `CS6`. Read: `ROADMAP.md` `D21`, `Q52`, `Q53`.
  - Define pure data structures for the **Central Concierge Rotunda** and four modular wings (**Card Pit**, **Slots Alley**, **Dice & Wheel Lounge**, **Poker Room**): walkable bounds, circle-vs-capsule/AABB sliding obstacle resolution, click-to-walk waypoint clamping, and station proximity/facing triggers.
  - Done when: Jest tests in `node` prove zero snag/out-of-bounds traps across every aisle, wing threshold, table footprint, and Concierge counter.

- [x] **CS13. Implement pure 3-reel classic and 5-reel video Googie Slots rules (`src/games/slots/rules/`). [junior] [agent]**
  Depends on: `CS1`, `CS6`. Read: `ROADMAP.md` `D24`, `Q56`.
  - Implement pure reel strips, payline evaluators, scatter/wild rules, denomination multipliers, and injectable-RNG spin resolvers for a 3-reel Googie Classic cabinet and a 5-reel Atomic Video cabinet, with analytical/Monte-Carlo RTP verification tests.
  - Done when: Node unit tests verify every paytable combination and edge case, and that each cabinet returns 94–96% (`Q62`).

- [x] **CS17. Implement pure Sic Bo and Cho-Han dice rules and deterministic keyframe 3D dice trajectories. [junior] [agent]**
  Depends on: `CS1`, `CS6`. Read: `src/scenes/components/DealMotion.ts`, `ROADMAP.md` `D24`, `Q56`.
  - Implement pure `src/games/dice/rules/` covering Macau 3-dice **Sic Bo** (Small/Big, Totals, Singles, Doubles, Specific/Any Triples with house-triple rule) and Japanese 2-dice **Cho-Han** (Even/Odd with a configurable house commission, 5% of winnings by default, `Q63`).
  - Build a pure Babylon-free `DiceMotion.ts` sampler that takes a pre-determined die face outcome `(1..6)` and generates deterministic bounce and rotation keyframes landing square on that top face with zero physics engine.
  - Done when: Node unit tests verify every Sic Bo and Cho-Han payout and assert final quaternion/orientation accuracy for all 6 target die faces.

- [x] **CS19. Implement pure 7-card Hold'em hand evaluator and multi-way `PotManager` (`src/games/holdem/rules/`). [senior] [agent]**
  Depends on: `CS1`, `CS6`. Read: `ROADMAP.md` `D24`, `Q58`, `Q59`.
  - Implement a fast, allocation-light 5-card and 7-card evaluator (`SevenCardEvaluator`) ranking all hand categories with exact kicker ordering and board-tie detection, plus `PotManager` computing main and multi-way all-in side pots and deterministic odd-cent distribution (first active seat left of the button).
  - Done when: exhaustive equivalence, split-pot, triple-all-in side-pot, and property-based chip-conservation tests run in Node in under 2 seconds.

- [x] **K2. Delete commented-out code in `CardVisualizer`. [intern] [agent]**
  Keep any comment that explains why. Do not change code in the same commit.
  - Done when: `rg "^\s*// ?console\." src/scenes/components/CardVisualizer.ts` is
    empty.
  - Closed 2026-12-22 with no code change: `X1` had already removed the last of it
    when it split up the card renderer.

- [x] **K6. Fix `CardVisualizer` `alphaIndex` draw ordering and replace `any`. [1.0] [junior] [agent]**
  ESLint reported 17 `no-explicit-any` warnings on 2026-12-20: 11 in
  `DebugManager`, 5 in `CardVisualizer`, and 1 in `index.ts`. The 5 casts in
  `CardVisualizer` (and 4 reads in `DebugManager.logSceneRenderOrder`) access
  `mesh.renderPriority`, which Babylon `AbstractMesh` does not define; transparent
  draw order within a `renderingGroupId` is `mesh.alphaIndex` (keeping
  `TableStatusDisplay` at `alphaIndex = 0`). Replace those `renderPriority`
  accesses with `mesh.alphaIndex`, declare proper types for the dev `window`
  globals in `DebugManager` and `index.ts`, make
  `@typescript-eslint/no-explicit-any` an `"error"` in `eslint.config.js`, and add
  a **[needs human]** card and dimmed/busted overlay stacking check to section V.
  - Done when: `npm run lint` reports zero warnings with `no-explicit-any` as an
    error, all gates pass, and section V records the visual stacking check.

- [x] **U14. Fix card material, texture, DOM, and async load lifecycle. [1.0] [junior]**
  Depends on `K2`, `K6`. `CardVisualizer.clearTable` and `setQualityLevel` clear
  `cardFaceMaterials` and `svgTextureCache` without disposing them (64 materials
  with 7 card meshes after 12 rounds), `CardMeshFactory.disposeSharedMaterials`
  disposes `cardBackMaterial` without `forceDisposeTextures = true` (leaking
  `dynamicCardBackTexture`), `CardVisualizer` lacks `dispose()` so
  `GameScene.dispose()` orphans `#cardmeister-internal-temp-container` in
  `document.body`, and `CardTextureCache.getCardFaceMaterial` caches a placeholder
  material before its async SVG texture finishes (racing duplicate cards and
  quality changes or disposal mid-load). Keep `CardTextureCache` and shared
  card materials warm across `clearTable()` at the same quality level; dispose
  them via `disposeCaches()` on quality changes and in a new
  `CardVisualizer.dispose()` called by `GameScene.dispose()` (passing
  `dispose(false, true)` for materials that own dedicated `DynamicTexture`s and
  removing the off-screen DOM container); deduplicate in-flight loads per cache
  key (`Map<string, Promise<StandardMaterial>>`) with a generation/disposed guard
  so late async completions dispose their temporary texture instead of mutating
  live caches; and add unit tests for duplicate-card deduplication and post-dispose
  completion.
  - Done when: unit tests pass and **[needs human]** `scene.materials.length`,
    `scene.textures.length`, and
    `document.querySelectorAll("#cardmeister-internal-temp-container").length`
    (`1` while active, `0` after dispose) stay flat across 12 rounds and repeated
    Settings switches, and card faces still draw after a quality change.

- [x] **U3. Remove the Leave button that does nothing. [1.0] [intern]**
  `GameActionUI.update` shows and enables Leave during `PlayerTurn`, but
  `GameUI.onLeaveTable` refuses it. Stop showing it in that branch and remove
  `PlayerTurn` from `canLeave`.
  - Done when: **[needs human]** Leave and the Q key work in `Betting` and
    `GameOver`, and Leave is hidden during a hand.

- [x] **U15. Add keyboard-only playability and `aria-live` status announcements. [1.0] [junior]**
  Depends on `U3`. `GameActionUI` maps `W/S/A/E/F/D/Q` during play, but a
  keyboard-only player cannot sit down on the welcome sign or build and confirm a
  bet on `BettingUI`, and screen readers see only an unlabelled `<canvas>` (`F-43`,
  `ROADMAP.md` `Q46`). Add a shared focus/dialog guard so shortcuts do nothing
  while an HTML form field or modal dialog is open. Wire `Enter`/`Space` for Sit
  Down (and `J` for Join an open table when shown) in `NavigationUI`; wire `1`–`4`
  to add `BET_CHIPS` denominations, `Shift+1`–`4` (and `-`) to remove them,
  `Backspace`/`Delete` for Clear, `Enter` for Confirm Bet, and online `P` / `R`
  for Pass / Same Bet in `BettingUI`, keeping `Q` working for Leave in `Betting`
  and `GameOver`. Add an `aria-label` on `#renderCanvas` and a visually hidden
  `aria-live="polite"` status region in `src/index.html` updated from `StatusUI`
  on state, score, and outcome transitions (omitting per-second countdown ticks).
  Also switch `DynamicDialog.makeDraggable` in `DialogFactory.ts` from
  `onmousedown` / `document.onmousemove` to Pointer Events with pointer capture,
  and update `readme.md` ("Controls").
  - Done when: unit tests cover pure shortcut routing and `aria-live` message
    filtering, and **[needs human]** a full round from page load through Sit Down,
    betting, play, and Leave works by keyboard alone with polite screen-reader
    announcements.

- [x] **U16. Eliminate redundant per-frame HUD projections and idle chip lerps, and disable production `preserveDrawingBuffer`. [junior]**
  Depends on `U15`. `SeatHudUI.updateProjectedLayout` runs `Vector3.Project`
  across every seat badge on every frame even though the assigned seat stays fixed,
  `NavigationUI.positionJoinButton` runs every frame while hidden,
  `BetVisualizer.followBets` recomputes `layoutHandBets` every frame and never
  snaps `glide()` at rest, and `src/index.ts` enables `preserveDrawingBuffer: true`
  in production. Add a viewport/scale/seat signature guard to
  `SeatHudUI.updateProjectedLayout` (matching `GameActionUI.syncLayout`), skip
  `NavigationUI.positionJoinButton` when the button is hidden, cache chip
  placements per `BetGroup` and snap `BetVisualizer.glide` within epsilon, and set
  `preserveDrawingBuffer: process.env.NODE_ENV !== "production"` in `src/index.ts`.
  - Done when: all gates and Playwright E2E pass, and **[needs human]** seat
    badges, chip glides, and the join button position and resize cleanly on
    desktop and landscape-phone viewports.

- [x] **U17. Measure fullscreen GUI texture cost and consolidate `BaseUI` layers if beneficial. [senior]**
  Depends on `U16`. Each `BaseUI` subclass (`StatusUI`, `NavigationUI`,
  `BettingUI`, `GameActionUI`, and online `SeatHudUI`) creates its own
  `AdvancedDynamicTexture.CreateFullscreenUI`. Measure canvas/WebGL memory and
  frame time in Solo and Online at desktop and high-DPR landscape-phone viewports
  first. If consolidating onto one root `AdvancedDynamicTexture` owned by `GameUI`
  (with ordered per-panel `Container` layers) measurably reduces memory or frame
  cost without z-order, modal scrim, or hit-test regressions, refactor `BaseUI`
  to accept a shared host layer; otherwise record the measurements in the commit
  and close without churn.
  - Done when: before/after memory and frame measurements are recorded and, if
    consolidated, **[needs human]** every HUD panel, dialog scrim, and E2E test
    behaves identically across all four UI scales.

- [x] **U2. Hide the language buttons until they work. [1.0] [intern]**
  English, Spanish, and French do nothing. Remove the section from `SettingsScene`,
  the `onLanguageChange` parameter, and `Game.changeLanguage`. F-17 stays open.
  - Done when: **[needs human]** Settings has no dead buttons and still fits on
    screen.

- [x] **X12. Replace `SettingsScene` teardown with a non-destructive Settings overlay. [senior]**
  Opening Settings currently disposes `GameScene` and rebuilds the 3D table,
  procedural textures, and restored round on return. `ROADMAP.md` `Q50` and
  `D21` lock a non-destructive modal Settings overlay so opening Settings never
  tears down an active table or the persistent 3D casino floor (`M13`). Implement
  this design, reviewed with the maintainer on 2026-12-22, before `CS2`:
  - Settings is a layer on the table's GUI root over a dimmed table. Back,
    Escape and a click outside close it. Table shortcuts are off meanwhile.
  - It has tabs that each fit a landscape phone at X-Large (`Q67`), with room for
    sound and rules (`X6`, `U7`).
  - Solo saves keep their shape. Reset Funds sets the live balance and the save
    together, and a hand in progress keeps its bet.
  - Online, the `OnlineClient` and session are left alone (`MP27`), and the
    table's message and countdown show above the panel (`Q68`).
  - UI scale and currency apply at once. A quality change waits for moving cards
    to land. (Built without the wait: card faces change in place.)
  - Done when: Settings opens and applies quality, UI scale, currency, Reset
    Funds, and recovery-code actions as a modal overlay without disposing the
    active 3D scene, all gates and E2E suites pass, and **[needs human]**
    desktop and landscape-phone checks pass across all four UI scales.

- [x] **K4. Remove dead public methods. [intern] [agent]**
  Candidates checked on 2026-11-01 and 2026-12-20: `GameController.startNewGame`,
  `Game.getCurrencySign`, `TableEnvironment.getDeckPosition`, and `@deprecated`
  `Card.getRankValueForTexture` (removing its dedicated test block in
  `Card.test.ts` once `rg` confirms no non-test caller remains). Confirm each with
  `rg`, then delete it.
  - Done when: each is gone and the gates pass.

- [x] **K5. Import Babylon by path. [junior] [agent]**
  Importing from the `@babylonjs/core` root pulls in the whole engine (21.6 MiB of
  source on 2026-11-01). Change one file at a time to deep imports, such as
  `@babylonjs/core/scene`. Some features need a side-effect import; a missing one
  fails at runtime, so run the game after each file.
  - Done when: no file imports the root, and the commit records the new bundle size.

- [x] **CS27. Find a walking route round tables and through doorways (`src/casino/floor/`). [junior] [agent]**
  Depends on: `CS7`. Read: `src/casino/floor/`, `ROADMAP.md` `Q65`.
  - Add a pure route finder that returns the waypoints from where a player stands to where they clicked. `walkToward` in `FloorMovement` follows them one at a time, and today stops at an obstacle squarely in the way.
  - Done when: Jest tests walk from the entrance to every station, and between random points on the floor, arriving every time and never entering a wall or table; and finding one route takes a few milliseconds.

- [x] **CS2. Consolidate HUD onto one root GUI host and wire the modal Settings overlay. [senior]**
  Depends on: `U17`, `X12`. Read: `src/index.ts`, `src/ui/BaseUI.ts`, `src/ui/GameUI.ts`, `src/ui/SettingsUI.ts`, `ROADMAP.md` `Q50`.
  - `U17` and `X12` already did this for the Blackjack table. Its `GuiRoot` belongs to `GameUI`, so move it to an owner that outlives a station.
  - Mount casino chrome, station panels, and the non-destructive Settings modal overlay onto a single shared `AdvancedDynamicTexture` layer stack so opening Settings or switching stations never disposes the 3D scene or leaks fullscreen GUI textures.
  - Done when: unit/E2E checks pass with one fullscreen GUI texture active across floor/table/Settings transitions, and **[needs human]** z-order, modal scrims, and all four UI scales render cleanly on desktop and landscape phone.

- [x] **CS3. Parent `TableEnvironment` and card/bet visualizers to a local-space `stationRoot` and add 3D pedestals. [senior]**
  Depends on: `U14`. Read: `src/scenes/components/TableEnvironment.ts`, `TableGeometry.ts`, `CardLayout.ts`, `SeatArcLayout.ts`, `BetVisualizer.ts`, `DeckVisual.ts`, `Constants.ts`, `ROADMAP.md` `D21`.
  - Parent every Blackjack table mesh, light, card anchor, chip stack, and `SeatCamera` / overhead target under an injected `stationRoot: TransformNode` so a station works identically at arbitrary world `(x, y, z, rotationY)` on the casino floor.
  - Add walnut/brass table pedestals between `y = 0` and `FLOOR_Y` plus eye-level-safe side walls and outward triangle winding (`TableGeometry.ts`) so tables look solid when approached at eye height.
  - Done when: pure layout tests verify world-transform invariance, `U14` material/texture counts stay flat across repeated mount/dispose cycles, and **[needs human]** the table reads cleanly from both eye-level floor angles and docked playing views.

- [x] **CS4. Extract data-driven `CasinoStationSession`, `StationActionDescriptor`, and `BetZoneDescriptor`. [senior] [agent]**
  Depends on: `CS1`, `CS2`. Read: `src/game/TableSession.ts`, `src/game/SoloTableSession.ts`, `src/online/OnlineTableSession.ts`, `src/ui/GameUI.ts`, `src/ui/GameActionUI.ts`, `src/ui/BettingUI.ts`, `ROADMAP.md` `D24`.
  - Replace Blackjack-hardcoded `GameActionUI` button fields with a dynamic `ActionColumnUI` driven by `StationActionDescriptor[]` (id, label, shortcut key, theme tone, enabled state, optional raise range) and generalize `BettingUI` over `BetZoneDescriptor[]`.
  - Adapt `SoloTableSession` and `OnlineTableSession` to implement the Blackjack station plugin over `CasinoStationSession` with zero behavior change.
  - Done when: Blackjack Solo and Online play identically through `CasinoStationSession` descriptors and all unit and Playwright E2E suites pass.

- [x] **G12. Gate commits with local git hooks and secret scanning. [1.0] [junior] [agent]**
  No local git hooks exist (`.git/hooks/` holds only sample scripts and
  `core.hooksPath` is unset), and nothing scans staged files for secrets or API
  keys before a commit. Add versioned hooks wired per `ROADMAP.md` open question
  27 that work on Windows even when PowerShell disables `.ps1` scripts. Include a
  zero-dependency secret scanner blocking private keys, common API-key/token
  patterns, and sensitive filenames (`.env*`, `*.pem`, `*.key`), plus optional
  `gitleaks protect --staged` when installed, and tighten `.gitignore` for
  `.env.*` (allowing `!.env.example`), `*.pem`, and `*.key`. Document setup in
  `TOOLS.md` and `CONTRIBUTING.md`.
  - Done when: committing a synthetic API key or `.env.production` file is
    rejected locally, normal commits run the agreed checks, and all gates pass.

- [x] **G14. Deduplicate `sw.js` route helper and lint repository JavaScript. [1.0] [intern] [agent]**
  Depends on `K6`, `G13`. `src/sw.js` defines `isMultiplayerRoute` twice in a row,
  which slipped past CI because `eslint.config.js` ignores `src/sw.js` and
  `package.json` lints only TypeScript files. Delete the duplicate function in
  `src/sw.js`, remove `src/sw.js` from `ignores` in `eslint.config.js`, add JS
  lint blocks for `src/sw.js` (Service Worker globals) and `scripts/**/*.js`
  (Node globals), and include both in `npm run lint` and `npm run format:check`.
  - Done when: `npm run lint`, `npm run format:check`, and `ServiceWorker.test.ts`
    pass with zero warnings, and a duplicate function in `src/sw.js` fails
    `npm run lint`.

- [x] **G13. Add CI secret scanning and tighten CI checks. [1.0] [intern] [agent]**
  `.github/workflows/ci.yml` has no automated secret scan (so `--no-verify` could
  push secrets into a PR), runs Jest twice (`npm test` then
  `npm run test:coverage`), and `npx tsc --noEmit` skips `src/**/__tests__/**`
  because `tsconfig.json` excludes tests. Add a secret-scanning step (running the
  repo secret scanner, `node scripts/secret-scan.js --all`, and/or `gitleaks`), add `npx tsc -p tsconfig.jest.json --noEmit`
  to type-check test files, and replace the duplicate Jest steps with
  `npm run test:coverage`.
  - Done when: CI is green, a deliberate test-file type error fails CI, and a
    synthetic secret in a test branch fails the secret-scan step.

- [x] **CS5. Split game stations into lazy webpack chunks and cache chunks in `sw.js` for offline PWA play. [junior] [agent]**
  Depends on: `K5`, `G14`, `CS4`. Read: `webpack.common.js`, `src/sw.js`, `scripts/check-bundle.js`, `ROADMAP.md` `D10`, `D13`, `D21`.
  - Babylon's own lazy files stay inside the bundle (`dynamicImportMode` in `webpack.common.js`), so only our chunks need caching.
  - Configure named content-hashed chunks in `webpack.common.js` and generate a build-stamped chunk manifest for `sw.js` so per-game station modules (`src/games/<id>/`) load lazily on Sit Down online and stay pre-cached/available offline after PWA install while keeping the initial boot bundle under `check-bundle.js` limits.
  - Done when: production build emits separate game chunks, `check-bundle.js` and `check-multiplayer-isolation.js` pass, and offline reload + station entry pass in headless browser tests.

- [x] **CS8. Build `CasinoFloorScene`, eye-level walk controls, LOD prop shells, and smooth camera docking. [senior]**
  Depends on: `U15`, `CS2`, `CS3`, `CS5`, `CS7`, `CS27`. Read: `src/scenes/GameScene.ts`, `src/scenes/components/TableEnvironment.ts`, `src/scenes/components/CarpetTexture.ts`, `src/ui/factories/WelcomeSign.ts`, `ROADMAP.md` `D21`, `Q51`–`Q53`.
  - Three pull requests (`Q79`). **Done: the room to look at** (`CasinoFloorScene`, `src/scenes/floor/`), open with `?floor=1` under `npm start` (`Q78`). **Done: walking** (`FloorWalker`, `FloorTap`, `WalkControls`), where tapping a table ends at its `approach`. **Done: docking into Blackjack and standing up** (`CameraGlide`, `SeatMemory`, `FloorUI`). The graphics quality levels apply to the table; the floor looks the same at every level, because nothing measured so far needs less.
  - Mount the floor on the shared scene and `HudHost`, as `GameScene` does.
  - Draw the room in scene units, and place each table with `placeTable` (`StationPlacement`). Pass `TableEnvironment` the floor's height below the table top, which is `-TABLE_TOP_HEIGHT * SCENE_UNITS_PER_METRE`.
  - A table draws its own carpet and room light. Leave both out on the floor. Its shadow ends in a straight line on the dealer's side, which shows from behind.
  - Render the procedural Googie Rotunda and four wing shells (tiled carpet, walnut/brass architectural trim, warm hanging pool lamps, animated neon wing signs, thin-instanced chairs and inactive station shells).
  - Wire first-person eye-level navigation (`UniversalCamera` click/tap-to-walk with starburst floor target, `WASD`/Arrows, drag-to-look, mobile landscape touch gesture) and `CubicEase` camera docking/undocking into any station's `stationRoot` (instant under `prefers-reduced-motion`), switching keyboard shortcuts cleanly between Floor Mode and Docked Station Mode.
  - Done when: all gates pass and **[needs human]** walking, tapping signs to approach, docking into Blackjack, standing up (`Q` / `Leave`), and frame rate on desktop and a real landscape phone feel smooth at all quality levels.

- [x] **CS50. Move the floor into one map file. [senior]**
  Depends on: `CS8`. Read: `src/casino/floor/FloorLayout.ts`, `src/scenes/floor/`, `ROADMAP.md` `D26`, `Q83`, `Q88`.
  - Describe the casino as versioned JSON: rooms, doorways, stations, the entrance, and each room's colours and lights (today `ROOM_LOOKS`). Leave a named place for looks, props and music that a season can later replace.
  - Build `FloorLayout` from the file. Refuse a broken file with a message that names the room or table and what is wrong. The server must be able to read the same file.
  - Start the catalogue with today's station kinds, replacing the lists in `StationShells`.
  - Done when: the floor built from the file equals today's floor in a test, pictures of all six rooms are unchanged, and tests cover broken and older files.

- [x] **CS51. Let rooms take any shape. [senior]**
  Depends on: `CS50`. Read: `src/casino/floor/FloorGeometry.ts`, `FloorMovement.ts`, `FloorRoute.ts`, `FloorTap.ts`, `FloorSurfaces.ts`, `ROADMAP.md` `Q82`.
  - A room is an outline of straight and curved sides. A doorway can sit on any side, at any angle. Cut carpet and ceiling to the outline, and give the Rotunda a really round wall.
  - A room can be outdoors, with sky instead of a ceiling and fences or hedges instead of walls.
  - Done when: the walking, route and tap tests pass on round, angled and outdoor rooms, a route is still found in a few milliseconds, and **[needs human]** the round Rotunda looks right.

- [x] **CS52. Check a map and explain what is wrong. [junior] [agent]**
  Depends on: `CS51`. Read: `src/casino/floor/__tests__/CasinoFloor.test.ts`.
  - Write one pure function that returns every problem with its place on the map, in plain words: a table nobody can reach, rooms or tables that overlap, a doorway that is too narrow or leads nowhere, a blocked entrance, a repeated id, and too much to draw in one view.
  - Separate what must be fixed from what is only worth a look. The tests, the editor and the server use the same function.
  - Done when: a test map shows each problem once, and the real map has none.

- [x] **CS53. Build the editor with its plan and 3D views. [senior]**
  Depends on: `CS52`. Read: `src/index.ts`, `webpack.dev.js`, `src/scenes/CasinoFloorScene.ts`, `ROADMAP.md` `Q84`, `Q86`.
  - `?editor=1` on the dev server shows a plan from above beside the live casino. Pan, zoom, fly, or walk as a player. Selecting something in one view selects it in the other.
  - Every change is a small command that can be undone and redone. Keep an unsaved draft in the browser, so that a crash or reload loses nothing.
  - Save writes the map file through the dev server, which accepts only this page on this computer, only a map that can be read, and only that one file. Warn before overwriting a file that changed since it was opened.
  - Done when: a browser test moves a table, undoes it, saves, reloads and finds the change, a production build holds no editor, and **[needs human]** finding your way round both views feels easy.

- [x] **CS54. Edit rooms, doors and tables. [senior]**
  Depends on: `CS53`.
  - Draw a room, and move, bend, split or delete its sides. Slide doorways along walls. Place, turn, copy and delete stations. Snap to walls, to a grid and to other things, and type exact sizes when needed.
  - Rebuild only what changed, so the 3D view keeps up with a drag. List the problems from `CS52` as they appear, and go to each with a click.
  - Done when: browser tests build a new round room with a doorway and a Blackjack table that a player can walk to, and **[needs human]** laying out a room feels quick.

- [x] **CS55. Edit colours and lights. [junior]**
  Depends on: `CS53`.
  - Choose a room's wallpaper colours and pattern, carpet, neon, ceiling, brightness and light colour. Offer the theme's colours first, then any colour. Copy a look from one room to another.
  - Warn when a sign is hard to read against its background.
  - Done when: a changed look shows at once in 3D and survives a save, and **[needs human]** the panel is pleasant to use.

- [x] **T5. Measure round flow. [1.0] [junior] [agent]**
  Add `BlackjackGame.ts`, `GameActions.ts`, and `actions/**` to `collectCoverageFrom`
  in `jest.config.js`. Set each threshold to the new measured value, rounded down.
  - Done when: `npm run test:coverage` passes with them included.

- [x] **T9. Expand coverage config to `src/multiplayer/` and pure layout modules. [intern] [agent]**
  Depends on `T5`, `MP43`. `jest.config.js` omits `src/multiplayer/**`,
  `SoloTableSession`, and tested pure UI/scene modules (`BetChips`, `BetLayout`,
  `CarpetLayout`, `DealMotion`, `DeckStack`, `FeltLegend`, `MultiSeatModel`,
  `SeatArcLayout`, `SvgDataUri`, `WelcomeSignLayout`), and `SeededRandom.ts`
  has no direct unit tests. Add those pure modules to
  `collectCoverageFrom`, add direct tests for `SeededRandom`,
  and keep `coverageThreshold` accurate.
  - Done when: `npm run test:coverage` passes with those modules included.

- [x] **T7. Play thousands of rounds in a test. [junior] [agent]**
  Add a test that seeds `Math.random` and has a simple bot play thousands of rounds
  through a no-op sink, choosing randomly among legal actions. Assert after every
  round: state reaches `GameOver`, funds never go negative, the funds change equals
  the sum of payouts minus stakes, and split-aces hands hold two cards.
  - Done when: it runs in under ten seconds. Record anything it finds.

- [x] **AD20. Inject `RulesConfig` into the solo round flow. [senior] [agent]**
  Depends on: `L14`. Read: `src/game/rules/RulesConfig.ts`, `src/game/BlackjackGame.ts`, `src/game/GameActions.ts`, `src/game/SoloTableSession.ts`, `src/game/actions/`, `src/game/rules/__tests__/HouseRulesMatrix.test.ts`, `ROADMAP.md` `D3`, `Q42`.
  - **Files:** edit `src/game/BlackjackGame.ts`, `src/game/GameActions.ts`, `src/game/SoloTableSession.ts`, and `src/game/actions/` (`DealingSequencer.ts`, `PlayerActions.ts`, `DealerAI.ts`, `RoundSettlement.ts`); create `src/game/__tests__/SoloRulesConfig.test.ts`.
  - **Spec:**
    - No solo call site passes a `RulesConfig` today (`SoloTableSession.canTakeInsurance` also reads `Constants.INSURANCE_BET_RATIO` directly). Every rule call uses its default parameter, so another config cannot reach solo play.
    - `BlackjackGame` takes an optional `RulesConfig` (default `DEFAULT_RULES_CONFIG`), exposes `getRulesConfig()`, and passes it to every rule call in `BlackjackGame`, `GameActions`, `SoloTableSession` (via `calculateInsuranceCost`), and `src/game/actions/`.
    - The config is never saved. A restored round plays under the config the game was built with. The default config changes no behavior.
  - **Done when:** for each `RulesConfig` field a rule module reads, a test plays a solo round through `BlackjackGame` (and checks `SoloTableSession.canTakeInsurance`) and gets a different observable result when the field changes; existing suites pass unchanged; all gates pass.

- [x] **MP47. Record chip resets in the ledger. [junior] [agent]**
  Read: `server/src/db/GuestRepository.ts`, `server/scripts/loadtest/ServerUnderTest.ts`.
  `resetBrokeGuestChips` changes a balance without a `ledger_entries` row, so a guest who
  used Reset Chips no longer adds up. `findLedgerFailures` in the load test already expects
  every balance to be the starting chips plus the guest's entries, and the ledger view in
  `AD10` and `AD15` would show an unexplained jump.
  - Write a `chip_reset` row with the difference in the same transaction as the balance.
    Resets already made are not reconstructed, because their amounts were never kept.
  - Done when: tests show the row for each reset, none for a refused one, an unchanged
    balance when the row cannot be written, and no failure from `findLedgerFailures`
    after a reset.

- [x] **W7. Correct the task specs an outside review found wrong. [junior] [agent]**
  `U5` asked for a money formatter that `Money.ts` already has. `AD13` described chunk
  names from before `CS5` and would have failed the bundle check. `AD4` left out the
  `dsCasino_` keys. No task measured the casino code or split up `TableActor`.
  - Done when: each corrected spec matches the code, and the gaps have tasks.

- [x] **CS9. Add persistent top-bar `Floor Map / Quick Play` jump drawer and `?game=<id>` deep links. [junior]**
  Depends on: `U15`, `CS8`, `CS55`. Read: `ROADMAP.md` `D21`, `Q51`.
  - Add a compact Googie top-bar `Floor Map` pill (and `M` keyboard shortcut) listing the Concierge and every wing/station with live min-bet and online occupancy badges for one-click teleport/dock, plus `?game=<id>` URL deep-link entry and `aria-live` location announcements.
  - Done when: keyboard-only navigation (`Tab`/`Enter`) can jump between any station and the Concierge without 3D pointer input, URL deep links land directly at the requested game, and **[needs human]** HUD clearance passes at all four UI scales.

- [x] **L5. Point a broke player to Reset Funds. [1.0] [junior]**
  Depends on `L4`. Below `MIN_BET`, `BettingUI.updateBetDisplay` disables Confirm
  and nothing explains why. Add `BlackjackGame.isOutOfFunds()` with a test. When
  it is true, `BettingUI` shows "Out of chips. Use Reset Funds in Settings." There
  is no rebuy button (`ROADMAP.md` open question 12).
  - Done when: **[needs human]** `debug.setFunds(0)` shows the message, Settings
    still opens from the betting panel, and a round plays after Reset Funds.

- [x] **U7. Add a rules panel. [1.0] [junior]**
  Depends on `AD20`. Players cannot see the house rules. Add a pure
  `describeHouseRules(config)` in `src/game/rules/` that returns lines of text
  built from `RulesConfig`, so the words cannot drift from the code, with a test.
  `CS68` shows the same lines from the sign at a table. Show them on a Rules tab in Settings (`Q67`), reading the active `RulesConfig`
  from the session/game. State that the dealer does not peek, so a double can
  lose both stakes to a dealer blackjack (`ROADMAP.md` open question 11).
  - Done when: changing a `RulesConfig` value in the test changes the text, and
    **[needs human]** the panel is readable on a landscape phone.

- [x] **CS68. Give every game a sign that explains it. [1.0] [junior]**
  Depends on: `CS9`, `U7`. Read: `src/ui/FloorUI.ts` (`createCard`), `src/ui/StationOffer.ts`, `src/casino/floor/StationKinds.ts`, `src/ui/factories/WelcomeSign.ts`, `src/ui/Motifs.ts`, `ROADMAP.md` `Q107`.
  - Redraw the card at a station as a historic marker in the Googie style: a shaped plaque with a crest, a raised border and the game's name over a short text. Keep its colours in `Theme.ts`.
  - Every kind of station, the Concierge too, has a description of two or three plain sentences: what the game is, and how a player wins. Keep it with the kind, so that the compiler refuses a kind without one.
  - A game that can be played has **Sit Down** and **Rules**, and **Join Open Table** if online play is set up. Rules opens the game's rules in a dialog that scrolls and works by keyboard. Blackjack shows the lines from `describeHouseRules` (`U7`), so there is one copy.
  - A game that cannot be played keeps **Rules**, and has **Coming Soon** where Sit Down would be: striped like a construction barrier, and not a button to press or to reach by keyboard. The Concierge is not a game, so it has no Rules.
  - Say "Coming Soon" in the floor map and to screen readers too, in place of "Opening soon". A screen reader also hears the description.
  - Done when: tests check that every description fits its plaque, browser tests open and close Rules by keyboard and by tap and find nothing covered at 1440 × 810 and 844 × 390 at all four UI scales, and **[needs human]** the signs look right and are easy to read on a landscape phone.

- [x] **U18. Make the settings button large enough to tap on a phone. [1.0] [junior]**
  `createSettingsButton` in `src/ui/factories/ThemedControls.ts` makes a 46px button
  that shrinks with the interface, to about 20 CSS pixels on an 844 × 390 phone. Give
  it a minimum size there, as `floorMapButtonSize` in `src/ui/TopBarLayout.ts` does
  for the floor map button. Move the funds panel over by as much
  (`FUNDS_PANEL_RIGHT_OFFSET` in `StatusUI`), and check that both still clear the
  message sign online.
  - Done when: unit tests cover the size at all four UI scales, a browser test finds
    nothing covered at 1440 × 810 and 844 × 390, and **[needs human]** the button is
    easy to tap on a landscape phone.

- [x] **U8. Say it is play money. [1.0] [intern]**
  The readme carries the notice. Add "Play money only. No real gambling."
  under the Sit Down button on the welcome sign (`WELCOME_SIGN.slots` in
  `src/ui/WelcomeSignLayout.ts`, drawn by `src/ui/factories/WelcomeSign.ts`).
  - Done when: **[needs human]** it is visible before the first bet.

- [x] **U5. Show money consistently. [1.0] [junior]**
  Depends on `L7`. Funds can show `$37.5`. `formatCents` in `src/core/Money.ts` already
  leaves decimals off whole amounts and gives others two. Add a tested helper beside it
  that rounds a chip amount to cents and calls it, so there is one formatting rule. Use
  the helper in `StatusUI`, `BettingUI`, and the insurance message in `RoundSettlement`.
  - Done when: `rg '\$\{.*currencySign' src` finds only the helper's callers, and no
    UI string shows a one-decimal amount.

- [x] **CS14. Build 3D `Slots Alley` cabinets with moving reels, for solo play. [1.0] [senior]**
  Depends on: `CS5`, `CS8`, `CS13`. Read: `src/ui/factories/WelcomeSign.ts`, `src/games/GameFiles.ts`, `ROADMAP.md` `Q62`, `Q105`, `Q108`–`Q110`.
  - Follow `Q108` to `Q110` for the names, the Spin button and how much of the cabinet is in view.
  - Build procedural chrome, walnut, and chasing-bulb marquee 3D slot cabinets with `DynamicTexture` Googie symbol reels, staggered spin/stop motion (respecting `prefers-reduced-motion`), and solo persistence.
  - Settle every spin with `SlotSpin`. Take the stake and save the stops before the reels move, so that a reload in the middle neither loses nor repeats a spin.
  - Load the game in a chunk of its own through `GAME_LOADERS`, and add its budget to `scripts/check-bundle.js`.
  - Done when: browser tests play both machines and conserve exact integer-cent balances across reloads, and **[needs human]** reel motion, payline highlights, and cabinet framing pass on desktop and landscape phone.

- [x] **CS16. Build Punto Banco / Baccarat rules, engine and 3D table, for solo play. [1.0] [senior]**
  Depends on: `CS15`. Read: `src/game/Deck.ts`, `src/multiplayer/ServerShoe.ts`, `ROADMAP.md` `D24`, `Q56`, `Q58`, `Q105`.
  - Implement pure `src/games/baccarat/rules/` covering natural 8/9, the complete Player and Banker third-card drawing tableau, `Player` (`1:1`), `Banker` (`19:20` exact integer-cent 5% commission, plus optional No-Commission toggle in `RulesConfig`), `Tie` (`8:1`), and Player/Banker Pair side bets.
  - Build the lazy-loaded Baccarat 3D felt/station in the `Card Pit` (reusing `CardMeshFactory`, `DealMotion`, and `MultiSeatCardVisualizer` primitives) on a headless `BaccaratTableEngine` that already has room for several seats. Solo fills one.
  - A reload in the middle of a round brings it back with its bets, as in Blackjack.
  - Done when: exhaustive tableau and integer-cent commission tests, engine tests with one and several seats, and solo browser rounds with a reload pass, and **[needs human]** Baccarat felt layout, squeeze/reveal pacing, and road-history scoreboard read clearly.

- [x] **CS15. Add multi-zone 3D felt betting and multi-spot `BetVisualizer` chip placement. [1.0] [senior]**
  Depends on: `CS3`, `CS4`. Read: `src/scenes/components/BetVisualizer.ts`, `src/scenes/components/BetLayout.ts`, `src/ui/BettingUI.ts`, `ROADMAP.md` `D24`.
  - Enable clicking/tapping named 3D felt bet zones (and keyboard zone cycling per `U15`) to add/remove selected chip denominations across multiple simultaneous bets on one table, rendering distinct stake and payout chip stacks per zone.
  - Done when: pure multi-zone bet layout/math tests pass and **[needs human]** tapping, removing, clearing, and settling multiple simultaneous felt zones works cleanly on desktop and touch screens.

- [x] **CS67. Open the casino floor to players. [1.0] [senior]**
  Depends on: `CS9`, `CS14`, `CS16`, `CS68`, `L5`, `U8`, `U18`. Read: `ROADMAP.md` `Q51`, `Q104`, `Q106`, `src/index.ts`, `scripts/check-bundle.js`, `src/sw.js`.
  - Start every build at the casino entrance instead of the welcome sign. Players no longer pass that sign, so show the play-money notice from `U8` at the entrance.
  - A saved Blackjack round, solo or online, still opens at its table with its cards and bets.
  - Take `conciergeCanopy` off the forbidden list in `check-bundle.js`, and set budgets for the new files. The map editor stays out.
  - The service worker saves the floor and every game, so all three work offline after one load.
  - Bring the readme and the key list in `index.html` up to date with walking, the floor map and the keys of the slot machines and Baccarat (`slotShortcut`, `baccaratShortcut`).
  - Start the browser specs from the entrance.
  - Before merging, ask the maintainer whether the game's title and icon still say Blackjack.
  - Done when: a production build passes the browser specs and the offline check, old saves load, and **[needs human]** the floor runs smoothly on a real landscape phone and a desktop GPU.

- [x] **CS10. Build the 3D Concierge / Cashier Register, free chip grants, and Directive 3 online seat hold. [senior]**
  Depends on: `CS1`, `CS8`. Read: `server/src/http/HttpServer.ts`, `server/src/db/GuestRepository.ts`, `server/src/db/TablePersistence.ts`, `src/multiplayer/TableEngine.ts`, `ROADMAP.md` `D23`, `Q57`.
  - Build the central 3D Googie **Cashier & Concierge** booth with marquee signage, celebratory grant feedback, the multi-game Rules Compendium (`U7`), and Online Recovery Ticket generation/redemption (`D17`).
  - Implement free top-ups back to `1,000` chips (`DEFAULT_FUNDS`): instant whenever wallet `< 1,000` chips in Solo; online via `POST /api/concierge/grant` when total equity (`wallet + live table stakes/stacks`) `< 100` chips with a 2-minute cooldown and an atomic `kind = "concierge_grant"` row in `ledger_entries`.
  - Add an in-seat `"Call Chip Runner"` button when eligible at a table plus a 60-second `reserved` Cashier seat hold so walking to the Concierge never costs an online player their seat (`Directive 3`).
  - Done when: server integration and E2E tests verify eligibility, 2-minute cooldown, `concierge_grant` ledger persistence, and 60-second seat retention, and **[needs human]** the 3D Concierge booth and grant flow read clearly on desktop and phone.

- [x] **CS11. Add sharded server `LobbyActor`, floor presence protocol, and station occupancy summaries. [senior] [agent]**
  Depends on: `CS7`, `CS10`. Read: `src/multiplayer/Protocol.ts`, `src/multiplayer/SeatRegistry.ts`, `server/src/ws/WsServer.ts`, `server/scripts/load-test.ts`, `ROADMAP.md` `D22`, `Q54`, `Q55`, `Q123`, `Q124`.
  - Extend `Protocol.ts` and `WsServer` so connecting sockets enter a sharded `LobbyActor` floor room (capped at ~24–32 players per room, auto-spawning additional rooms) before sending `join_station` (`gameType`, `tableId` or auto-match).
  - Broadcast ~4–5 Hz quantized floor waypoints, preset emote IDs (`wave`, `cheers`, `lucky_star`), deterministic guest color/motif seeds (never raw guest/session IDs or free text), and live station occupancy/activity summaries (`seatedCount`, `maxSeats`, `phase`), and extend `server/scripts/load-test.ts` to measure combined lobby + table fan-out.
  - Connect as soon as the floor opens (`Q123`). Tie each online table on the floor to one server table in the player's room, and offer another when it is full (`Q124`).
  - Show the number of players seated at each table in the floor map (`Q100`).
  - Done when: protocol, boundary, security (rate-limit and zero free-text), and 35+ bot load tests pass.

- [x] **CS64. Split what every online table needs out of `TableActor`. [senior] [agent]**
  Depends on: `CS11`. Take it just before `CS66` or `CS26`, whichever comes first (`Q103`, `Q121`). Read: `server/src/ws/TableActor.ts`, `server/src/db/TablePersistence.ts`, `src/multiplayer/SeatRegistry.ts`, `src/multiplayer/TableSerializer.ts`, `ROADMAP.md` `D15`, `Q103`.
  - `TableActor` handles one message at a time, saves before it answers, undoes a failed save, answers a repeated request once and arms the timers. All of that is tied to Blackjack's `TableRecord` and actions. Separate it from the game, and let each game supply its actions, its snapshot and its views.
  - Let the needs of the next game decide the split. Slots have one player and need no table.
  - Save which game a table is for. A table saved before that is Blackjack, so an update keeps its seats and bets.
  - Done when: Blackjack runs on the split with its server and browser tests unchanged, a test restores a table saved before the split, and the shared part imports no game's rules.

- [x] **CS71. Write the rules of Craps, and the base for games with shared bets. [senior] [agent]**
  Depends on: `CS17`, `CS64`. Read: `src/games/baccarat/rules/BaccaratTableEngine.ts`, `src/games/baccarat/SoloBaccaratSession.ts`, `src/multiplayer/TableGame.ts`, `ROADMAP.md` `D24`, `Q105`, `Q125`–`Q135`.
  - Move what every dice game needs (`DieFace`, the sum and the roll of dice, `DiceMotion`) from `src/games/dice/rules/` to `src/core/dice/`, and add it to the shared modules in `CasinoBoundary.test.ts`. A game may not import another game's rules, and Craps needs these.
  - Write `src/games/craps/rules/` as pure functions, without time or balances, as in Baccarat: the table's state (the point, each seat's bets, the last roll), placing and taking down bets, and one roll that settles every seat. Each bet is one row of a table that says when it can be made, what decides it and what it pays.
  - **Rules players can change** (`D27`): write, once for all games, how a game lists its options. Each option has an id, its choices and a standard one, and a named version is a set of choices. An unknown or missing choice reads as the standard one. Give Craps its options, from published casino rules with a link to each, and give Baccarat its two ways to pay Banker.
  - The engine takes the rules with every call. A saved table keeps the rules its bets were made under, and a save without any has the standard rules. Rules change only while no bet is undecided.
  - Name what the engines of Craps and Baccarat have in common as one interface: start or read a state, place a seat's bets, play one round, and tell a seat's stake. Write the solo session for it once, with the page's wallet and saving, and run Baccarat on it without changing its saves.
  - A roll takes new stakes, settles and saves in one step. A crash between the two saves must never cost the player chips. A save that cannot be right gives back the stakes that can still be read.
  - Done when: a test counts all 36 rolls and works out the exact house edge of every bet: Pass 7/495, Don't Pass 3/220, Place 1/15, 1/25 and 1/66, Field 1/36, Any Craps 1/9, Any Seven 1/6, and Odds 0. The same count runs for every choice of rules, and no choice gives the player an edge. Thousands of random rounds conserve every cent, a reload with a point set continues the round, and Baccarat's tests pass unchanged.

- [x] **CS72. Run games with shared bets on the server. [senior] [agent]**
  Depends on: `CS71`. Read: `src/multiplayer/TableEngine.ts`, `server/src/ws/TableActor.ts`, `server/src/ws/__tests__/SecondGame.test.ts`, `AGENTS.md` Directive 3, `ROADMAP.md` `Q125`–`Q127`, `Q135`.
  - Write one `TableGame` for any engine with the interface of `CS71`: seats, time to bet, the reconnect grace, stakes and payouts in the ledger, saving and restoring. Craps adds its shooter to it. Leave Blackjack as it is.
  - **Between rolls:** 15 seconds to bet, less once everyone connected presses Ready. Bets are sent as they change, so what a player had down when their connection dropped still counts. With no bet on the table there is no throw, and betting opens again (`Q28`).
  - **The shooter:** the next seat with a bet gets the dice on a come-out roll, and keeps them until a seven ends the round or they leave. The point stays if they leave. After 10 seconds the dice are thrown for them, connected or not (`Q125`).
  - **A dropped player** keeps their seat for the usual 30 seconds, and after that for as long as a bet of theirs is undecided (`Q126`). If everyone has dropped, the rolls go on until the bets are settled.
  - **Leave** returns what may be taken down and frees the seat once the rest is settled, with wins paid (`Q127`). An idle player with chips in play is not idle.
  - **The toss:** new messages say that the shooter picked up the dice and threw them, with a direction and a strength in a few whole steps. The server draws the dice when the throw arrives, and never from the toss. It passes the toss on with the dice, so that everyone sees the same throw.
  - Each table keeps its rules with it and sends them in its snapshot, so that players can see them before they bet. All tables get the standard ones until `CS76`.
  - Give the protocol a snapshot, events and private state for these games, and refuse messages that belong to another game. Do not list Craps in `OnlineGames.ts` yet; tests pass it in, as `SecondGame.test.ts` does.
  - Done when: simulated-clock tests cover a slow, dropped and leaving shooter, a return during and after the grace, a full table, and a restart with a point set. The same random numbers give the same dice for every toss. Every cent is conserved, and bots in the load test play Craps.

- [x] **CS73. Build the 3D Craps table, and dice that players toss themselves. [senior]**
  Depends on: `CS71`. Read: `src/multiplayer/SharedBetProtocol.ts` (the steps of a toss), `src/scenes/BaccaratScene.ts`, `src/scenes/components/FeltBets.ts`, `src/core/dice/DiceMotion.ts`, `src/ui/PressGesture.ts`, `ROADMAP.md` `D24`, `Q129`–`Q134`.
  - Add the station kind, its sign and its rules, and a place on the map in the `Dice & Wheel Lounge` that passes `MapChecker`. Keep the loader out of production until `CS26`; on the dev server the table plays solo.
  - **The felt:** one side of a real Craps table, seen from above. Lay it out first, and test that each spot is at least 44 px high and wide on an 844 × 390 screen. A tap on a Pass or Come bet that has a number adds Odds. A line on the felt suggests the next step, such as "Bet the Pass Line to start". An ON and OFF puck marks the point.
  - **The toss** (`Q130`), for mouse and touch alike: press the dice and hold, move to shake them, then flick away from you and let go. Direction, strength and spin follow the hand; the numbers never do. Letting go without a flick puts the dice back, and so do a lost pointer, a second finger and a dialog that opens. Write the gesture as pure math that turns points and times into a toss or nothing.
  - A small Roll button and its key throw the dice too (`Q131`). Pressing again during the throw shows the result at once.
  - Dice are rounded and have painted pips. They hit the far wall and come back when thrown hard, never overlap, and stop clear of the chips. The camera holds still while the player shakes, leans in on the throw, and goes back (`Q129`). With reduced motion it stays still and the result shows at once.
  - **The rules picker** (`D27`), built from the options a game lists, so that the next game needs no new screen. It opens from Rules at a solo table: choose a named version or change single rules, with a line in plain words for each, and go back to the standard rules with one press. It waits while a bet is undecided, and says so. The choice is remembered for each game.
  - The felt, the sign and the rules in words follow the rules in play.
  - Make the hand, the gesture and the dice usable for Sic Bo and Cho-Han, where they shake a dome and a cup (`CS18`).
  - Done when: tests cover the gesture and the layout, and a browser test plays solo rounds by toss, touch, button and key with exact balances, reloads with a point set, and plays under changed rules after a reload. **[needs human]** The rules picker is easy to understand. The toss feels natural with a mouse and on a landscape phone, the spots are easy to read and tap, and the pace is right.

- [x] **CS26. Play Craps online, and open it to players. [senior]**
  Depends on: `CS11`, `CS72`, `CS73`. Read: `src/online/OnlineClient.ts`, `src/index.ts`, `src/multiplayer/OnlineGames.ts`, `ROADMAP.md` `D24`, `Q105`, `Q121`, `Q133`, `AGENTS.md` Directive 3.
  - The browser's online code knows only Blackjack. Separate the connection, repeated requests and reconnecting from it, and let each game read its own snapshots. Write the online session once for every game with shared bets, so that Baccarat (`CS66`), Sic Bo and Cho-Han (`CS18`) add only their table and controls.
  - Show the other players' chips, whose dice they are, the time left and Ready. While the shooter holds the dice, the others see them rattle; then everyone sees the same throw (`Q133`). A slow connection keeps the dice in the hand until the server answers.
  - Warn before Leave with undecided bets, and say which ones play on.
  - The server takes 30 messages in 5 seconds from one player, and each bet change sends the whole set of bets. Gather quick taps into one message, and send the last one before Ready.
  - Load-test bots pick any online station, so give each bot the stations of its own game once the floor has two. Let `--game craps` test a server that already runs.
  - List Craps in `OnlineGames.ts` and `ONLINE_GAMES`, then add its loader to `GameFiles.ts` last. Then allow `crapsCamera` in `scripts/check-bundle.js` with a budget for the new file, and add Craps to the readme and to the key list in `index.html`. A page from before this must ignore the new station.
  - Done when: solo and two-browser rounds check exact balances, including a reload with a point set and a shooter who drops, is thrown for, and returns with bets in play. Blackjack's online tests pass unchanged. **[needs human]** Two people play from different networks, one on a phone.

- [x] **CS43. Write the flat simulator for balls and discs (`src/casino/motion/`). [senior] [agent]**
  Depends on: `CS6`. Read: `src/casino/floor/`, `src/games/dice/rules/`, `ROADMAP.md` `D25`.
  - Pure code that moves round pieces on a flat surface with friction, cushions, pegs and pockets, and optional gravity for pachinko. Use fixed time steps, and only arithmetic that gives the same answer in every browser.
  - Done when: tests show that energy never grows, pieces never overlap or pass through a wall at any speed, and thousands of random shots match exactly between Node and each supported browser. A full pool break takes under 50 ms to work out.

- [x] **CS70. Turn the entrance into an elevator between floors. [senior]**
  Depends on: `CS67`. It is the next casual task (`Q145`). Read: `src/casino/floor/`, `src/scenes/CasinoFloorScene.ts`, `src/casino/editor/`, `ROADMAP.md` `D21`, `Q116`–`Q118`.
  - Make the small room at the entrance an elevator, with doors, a panel of floor buttons and a dial that shows the floor. A visit starts inside it, and its doors open on the main floor without a press.
  - Show all six floors of `Q118` on the panel. A floor with nothing to play says Coming Soon, and its button does not start a ride. The casual floor opens with darts (`CS78`).
  - Give each floor a map of its own, and keep only the current one in the scene. The closed doors hide the change. If a floor does not load, the doors open again where the player was, with a way to try again.
  - The floor map and `?game=` links still go straight to any station, on any floor. A saved hand or an online seat still opens at its table.
  - Keep the ride short. With reduced motion the doors do not slide and nothing shakes. The buttons work by mouse, touch and keyboard, and a screen reader hears each floor.
  - Done when: a browser test rides to a small second floor and back and leaves nothing behind in the scene, a seat on another floor survives a reload, every floor opens without a connection, and **[needs human]** the ride feels good on a desktop and a phone.

- [x] **CS45. Build the social games floor and its matches. [senior]**
  Depends on: `CS8`, `CS11`, `CS64`, `CS70`. Read: `AGENTS.md` Directive 3, `src/multiplayer/TableGame.ts`, `ROADMAP.md` `D28`, `Q72`, `Q117`.
  - Add the floor with a corner for each culture, and a match that people or the computer sit down to. Two players come first, but let a match hold up to four, since some later games need it.
  - The server works out each move. A match waits for a player who drops, and shows the others how long.
  - Done when: a test match of placeholder moves survives a dropped player, a reload and a server restart.

- [x] **CS78. Build darts. [senior]**
  Depends on: `CS45`. Read: `src/core/dice/Toss.ts`, `src/scenes/components/HandGrip.ts`, `ROADMAP.md` `Q146`, `Q147`.
  - Hold the dart, aim, flick and let go. A button or a key throws at a sight that drifts, so that timing is the skill. Both end in one throw, and one pure rule turns that into the spot it hits.
  - Unlike the dice, the throw decides the result. Online, the server applies the rule and the browsers show it.
  - Start with 501 and 301, ending on a double. Offer the other versions as rules.
  - Done when: rule tests cover every bed of the board, a bust and the finish, two browsers finish a match with one reconnect, and **[needs human]** both ways to throw feel good and neither has a clear advantage.

- [x] **CS46. Build pool. [senior]**
  Depends on: `CS43`, `CS45`. Take it after `CS78` (`Q146`). Read: `ROADMAP.md` `D25`, `Q148`, `Q149`.
  - Drag to aim, with a short guide line, then pull the cue back on a power bar and let go. Buttons and keys do the same. Write this control for every cue game.
  - Add simple spin to `src/casino/motion/`: follow, draw and side (`D25`). It has none yet.
  - Rack the balls with tiny gaps, drawn by chance on the server. Balls that touch exactly pass a hit on in the order they are listed, which favours one side.
  - Open with three games: American eight-ball under world rules, which is the standard, British blackball with its smaller table and red and yellow balls, and nine-ball.
  - Done when: rule tests cover the break, fouls and the end of a frame in all three, two browsers finish a match with one reconnect, and **[needs human]** aiming feels good on a desktop and a phone.

- [x] **CS47. Build crokinole. [senior]**
  Depends on: `CS43`, `CS45`. Carrom was part of this task and is now `CS93`.
  - Flick a disc across a round wooden board with pegs, scoring rings and a centre hole.
  - Done when: rule tests cover fouls, scoring and the end of a game, and **[needs human]** flicking feels good on a desktop and a phone.

- [x] **CS94. Play pool from the ground, with players who can be seen. [senior]**
  Depends on: `CS46`. Read: `ROADMAP.md` `Q158`–`Q165`, `src/scenes/pool/`, `src/scenes/cues/`, `src/scenes/matches/`.
  - Walk round the table in first or third person, lay the cue down, lean in, choose where the tip strikes, and pull back and push through. A look from above stays for studying.
  - Everyone at the table is a jointed mannequin with a cue. The computer walks to its shot. Online, players see each other live.
  - Keep the walk, the stance, the stroke and the pose apart from the drawing and from pool, so that snooker and billiards only bring their own table and rules.
  - Done when: tests cover the walk, the stance, the stroke, the figure's joints and the messages between players, two browsers finish a shot and see each other move, and **[needs human]** walking, aiming and the stroke feel good by mouse, touch and keys.

- [x] **CS95. Let a map hold large halls with nooks. [senior]**
  Depends on: `CS55`, `CS70`. Read: `src/casino/floor/`, `src/editor/`.
  - Give each room a ceiling height, and let a doorway be a wide, tall archway.
  - Add nooks: an area of a hall with a look of its own (carpet, lamps, ceiling, low dividers). It needs no walls or doorway. Draw and change nooks in the editor.
  - Have the checker report a game with less space than `Q175` asks for, a main way that is too narrow, and a view into a hall that is blocked.
  - Done when: older maps look the same as before, tests cover each new check, and a route across the largest floor is still found in a few milliseconds.

- [x] **CS102. Fix what the maintainer found on the first playtest. [senior]**
  Read: `ROADMAP.md` `Q179`–`Q187`.
  - Felt without a word on it in Firefox, elevator doors that stuck out of the walls of the car, a pool table that did not say what a shot potted, and empty slot stops that looked as if a picture were missing.
  - Done when: a browser test finds no text in a font under one pixel, tests cover the doors and the pool messages, and the felt was seen in Firefox.

- [x] **CS103. Let pool players call shots and find the spin. [senior]**
  Read: `src/games/pool/rules/`, `src/scenes/pool/PoolBoard.ts`, `src/ui/MatchUI.ts`, `ROADMAP.md` `Q185`, `Q187`.
  - Add a rule for which shots are called, with every shot as a choice. The computer calls its shots too.
  - Show where the cue strikes on a large cue ball that is labelled, can be dragged, and says what the spin will do.
  - A table that nobody plays at looks the same everywhere, and becomes the table of the chosen game.
  - Done when: rule tests cover called and uncalled balls, and **[needs human]** a new player finds the spin and draws a ball back without being told how.

- [x] **CS104. Let balls leave the cloth. [senior]**
  Depends on: `CS103`. Read: `src/casino/motion/`, `ROADMAP.md` `D25`, `Q186`.
  - Give the simulator height for balls: a hop, a bounce, a ball that flies over another or lands on it, and one that leaves the table. A shot without height gives the same result as today, to the last digit.
  - Let the player raise the back of the cue, and show it on their mannequin and in the guide line.
  - Add the fouls for balls that leave the table, and for jumps in blackball.
  - Done when: tests prove that flat shots did not change and that no energy comes from nowhere, and **[needs human]** a jump over a ball feels possible but not easy.

- [x] **CS105. Give the player a body on the floor. [senior]**
  Depends on: `CS94`. Read: `src/scenes/cues/`, `src/scenes/CasinoFloorScene.ts`, `src/casino/floor/FloorWalker.ts`, `ROADMAP.md` `Q179`.
  - Move the mannequin out of the cue games, and walk the floor with it: legs that step as far as the player walks, and arms that swing. Offer the view from behind, as in pool.
  - Show the other visitors of an online floor as the same figures.
  - Done when: it keeps to the drawing limit with 24 visitors, and **[needs human]** looking down shows one's own feet, and nothing flickers or gets in the way.

- [x] **CS106. Sit at the card tables with your own body. [senior]**
  Depends on: `CS105`. Read: `src/scenes/GameScene.ts`, `src/scenes/BaccaratScene.ts`, `ROADMAP.md` `Q180`.
  - See Blackjack and Baccarat with the player's own eyes, with their hands placing chips and asking for cards. A From Above button gives today's view.
  - Done when: every bet and action can be made in both views, and **[needs human]** cards and bets are readable on a landscape phone.

- [x] **CS107. Throw darts from the line. [senior]**
  Depends on: `CS105`. Read: `src/scenes/darts/`, `src/games/darts/`, `ROADMAP.md` `Q179`.
  - Players walk to a line at the real distance (2.37 m from the board) and throw from there with the mannequin's arm. The others stand to the side and watch.
  - Done when: two browsers see each other walk up and throw, and **[needs human]** the board is still easy to aim at from that far on a phone.

- [x] **CS113. Give bodies weight. [senior]**
  Depends on: `CS107`. Read: `src/scenes/figures/`, `ROADMAP.md` `Q188`.
  - One body for everybody, on the floor and at every table: planted feet, steps where the body needs them, hips that ride over the legs, a torso that leans with a change of speed, hips that turn after the eyes, arms that swing and hands that reach.
  - Players gather speed and brake, on the floor and round the tables.
  - Done when: tests prove that no planted foot slides and nothing jumps, and **[needs human]** a walk, a turn and a stop feel like a person with weight and not like a delay.

- [x] **CS114. Steer like the big open-world games. [senior]**
  Depends on: `CS113`. Read: `src/scenes/floor/WalkControls.ts`, `src/scenes/cues/CueHands.ts`, `ROADMAP.md` `Q189`.
  - Look round by moving the mouse, run with Shift, and act on what is in the middle of the view with a click. Dialogs and seated tables free the cursor, and the mouse is caught again after them.
  - Seen from behind, the camera goes round the figure, and the figure turns to where it walks.
  - Done when: a browser test looks round without a button held, runs, opens a dialog with the mouse free, and goes on afterwards, and **[needs human]** the speed of the mouse feels right.

- [x] **CS108. Finish the elevator car. [senior]**
  Read: `src/scenes/floor/Elevator.ts`, `src/scenes/CasinoFloorScene.ts`.
  - Brass walls, a floor of red velvet carpet and a moulded ceiling, the same on every floor.
  - Press the buttons on the panel with a click or a tap, and see the hand do it. The Elevator button and its key stay.
  - Done when: a browser test rides by pressing the panel, and **[needs human]** the buttons are easy to hit on a phone.

- [x] **CS109. Rebuild the Craps table and the throw. [senior]**
  Depends on: `CS105`. Read: `src/scenes/craps/`, `ROADMAP.md` `Q134`, `Q180`.
  - A long table with high padded sides, a rail for chips and the usual layout, with every spot named so that it can be read from where the player stands.
  - The mannequin takes the dice: hold the left button to pick them up, move to shake, let go to throw down the table. The dice stay pure chance.
  - Done when: two browsers see the same hand and the same throw, and **[needs human]** the throw feels natural by mouse and by finger.

- [x] **CS110. Rebuild both slot machines as analog ones. [senior]**
  Depends on: `CS105`. Read: `src/scenes/slots/`, `src/games/slots/rules/`, `ROADMAP.md` `Q182`, `Q184`.
  - Follow `Q182`: wheels with weight, a handle, chip buttons on the frame, the pay table on the glass, and lamps that chase, twinkle and celebrate.
  - Done when: a pull shows the drawn stops at any strength, every bet from 1 chip up can be built, and **[needs human]** the machine looks like a real one. Its sounds come with `X6`.

- [x] **CS111. Build the touch screen slot machine. [senior]**
  Read: `src/scenes/slots/`, `ROADMAP.md` `Q183`.
  - A new game with rules, odds that are tested like those of the other two, free spins that survive a reload, and a cabinet that is one tall screen with a single real button.
  - Done when: its return is computed exactly in a test, and **[needs human]** the screen is clear and lively on a desktop and a phone.

- [x] **CS119. Give every room a sign that stands out. [senior]**
  Read: `src/scenes/floor/NeonSigns.ts`, `src/scenes/floor/SignEmblems.ts`, `ROADMAP.md` `Q198`.
  - Two oversized cut-outs that stick out past the sign, a ring of bulbs all round it and words that flash. A room's look in the map names its cut-outs, and the map editor offers them.
  - No two signs share a shape, letters, colours and bulbs. This also uses the font that `U10` was going to remove.
  - Done when: tests prove that nothing flashes three times in a second and that every sign has the space it needs, and **[needs human]** each room can be told by its sign from across the hall.

- [x] **CS120. Tell testers when their page is stale. [senior]**
  Read: `src/debug/StaleBuildMark.ts`, `scripts/build-id-server.js`.
  - A development page asks the dev server for its newest build, and writes a faint note in the lower left corner once it runs an older one.
  - Done when: tests cover a newer build, a server that is away and two checks at once, and production builds leave it out.

- [x] **CS121. Look at the crokinole board from closer. [senior]**
  Read: `src/scenes/crokinole/CrokinoleTable.ts`, `ROADMAP.md` `Q199`.
  - The board has its regulation size, and now fills the space that the panels leave.
  - Done when: **[needs human]** the board no longer looks tiny, and discs in the ditch are still easy to see.

- [x] **CS122. Give players characters of their own. [senior]**
  Read: `src/scenes/figures/characters/`, `src/casino/cast/Cast.ts`, `ROADMAP.md` `Q200`.
  - Two starter characters on real skeletons, of different height and weight, one with a cigar that smokes.
  - Players choose under Settings, and others see the choice on the floor and at every table. Older servers and pages still work.
  - Done when: tests cover the height, the bones, the hands and the wire, and **[needs human]** they look right in every game.
- [x] **CS123. Give the casino a full cast of starter characters. [senior]**
  Read: `src/scenes/figures/characters/Person.ts` and the files in `people/`.
  - A character is one file of data: a body, a head, a face, hair, clothes and accessories.
  - The cast covers tall and short, lean and heavy, young and old. The Pit Boss is a man in a charcoal suit, and the woman with the cigar is the Card Shark.
  - Done when: every character passes the tests of `CS122`, and **[needs human]** they look right in every game.

- [x] **CS124. Close the fingers round the dice. [senior]**
  Read: `src/scenes/craps/DiceArm.ts`, `cup` in `src/scenes/figures/Skeleton.ts`.
  - The fingers of the hand clasp the dice as it takes them, and open as it lets them go.
  - The dice settle side by side in the hand and turn over with it, so that none passes through the palm.
  - Done when: tests prove that the fingers close round the dice and not into them, and **[needs human]** it looks natural.

- [x] **CS125. Lean over the pool table without a cue through the body. [senior]**
  Read: `src/scenes/cues/CueStance.ts`, `src/scenes/cues/FigurePose.ts`, `ROADMAP.md` `Q201`.
  - Players stand beside the line of the cue, on its left where there is room, and broad characters stand farther from it.
  - For a ball that is a little out of reach, a thigh goes up on the rail and the other foot stays on the floor.
  - Done when: tests cover shots in every direction for three bodies, and **[needs human]** it looks natural.
