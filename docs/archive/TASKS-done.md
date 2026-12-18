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
