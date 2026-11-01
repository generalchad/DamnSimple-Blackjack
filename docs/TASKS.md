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
| Round flow, bets, insurance, settlement | `src/game/GameActions.ts`, `src/game/actions/` (`DealingSequencer.ts`, `PlayerActions.ts`, `DealerAI.ts`, `RoundSettlement.ts`) |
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

## B. Code health (any contributor) — complete

All tasks in section B are archived in `archive/TASKS-done.md`.

## R. Rules integration (ROADMAP M1) — complete

All tasks in section R are archived in `archive/TASKS-done.md`.

## H. House rules (ROADMAP M2) — complete

All tasks in section H are archived in `archive/TASKS-done.md`.

## I. Insurance (ROADMAP M3) — complete

All tasks in section I are archived in `archive/TASKS-done.md`.

## A. Animation contract (ROADMAP M4) — complete

All tasks in section A are archived in `archive/TASKS-done.md`.

## S. Structural cleanup and tooling (ROADMAP M5) — complete

All tasks in section S are archived in `archive/TASKS-done.md`.

## C. Reusable "Damn Simple" core (ROADMAP M7) — complete

All tasks in section C are archived in `archive/TASKS-done.md`.

## P. Installable app and packaging (ROADMAP M8) — complete

All tasks in section P are archived in `archive/TASKS-done.md`.

## V. Awaiting manual check

Built but not confirmed on screen. Add a row when a **[needs human]** task
lands; record the date and result when someone checks it. A row here is not a
bug report; it is an unverified claim.

| Area | What to check | How | Status |
|------|---------------|-----|--------|
| Split 8-8 | Both hands animate fully before the next hand activates; the active hand is correct | `debug.debugStartSplitHand()`, play both hands | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Split A-A | Each Ace gets exactly one card and auto-stands; a 21 pays 1:1 | `debug.debugStartSplitHand()` with Aces, or set the deck | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Four hands | Split to four hands and play them through; no card is lost or duplicated | `debug.setDeckToTwos()`, split repeatedly | **FAIL 2026-11-01:** the fourth hand does not render |
| Double after split | A split hand can double under the confirmed rule; the stake and payout are correct | Split, then Double | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Insurance take | Offer appears only on a dealer Ace; taking deducts half the bet; a dealer blackjack pays 2:1 | `debug.debugStartInsuranceHand()`, take | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Insurance decline | Declining closes the offer for the round and does not move funds | Same scenario, decline | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Insurance forfeit | Dealer has no blackjack; the stake is lost and the loss is surfaced | Same scenario, dealer non-blackjack | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Insurance implicit close | Hit/Stand/Double/Split closes the offer; it does not reappear | Dealer Ace, then act | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Save/reload mid-hand | Funds, hands, dealer, active hand, and insurance state restore; no cards duplicate | Play, reload, continue | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Save/reload during the initial deal | No stale cards from the previous round; the game does not get stuck in `Dealing` | Start a hand, reload while the four cards deal | **FAIL 2026-11-01:** stuck in `Dealing` |
| Save/reload mid-offer | "Declined" does not become "never offered" after reload | Reload after declining insurance | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Settings round trip | Quality and UI scale survive leaving and returning to the table | Change both, leave, return | Not recorded |
| Production bundle | `dist/` runs from a static server; no debug console noise; size is reasonable | `npm run build`, serve `dist/` | **FAIL 2026-11-01:** debug output at boot |
| Action buttons during deal (B1) | Clicking Hit repeatedly while a deal animates does not queue extra hits | Start a hand, click Hit during card deal animation | Headless pass 2026-11-01 with the W key; pointer clicks not tried |
| Round settlement outcomes (R4) | One full round at each outcome (3:2 natural, win, loss, push, dealer bust, both blackjack) pays accurately | Play or force each outcome and verify funds delta | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Standalone & touch viewport (P3) | Long-press/pinch on mobile or touch screens does not select text or zoom the page | Open on mobile/touch device or DevTools touch emulation, long-press and pinch | Not recorded |
| Offline Service Worker (P2) | Serving `dist/` works offline after initial load | `npm run build`, serve `dist/`, toggle DevTools Application -> Offline, reload | Headless pass 2026-11-01 |

## Found while working

Note anything out of scope here instead of fixing it in the current task.
Include the file or symbol, what you saw, and why it matters.

- `.gitignore` ignores `package-lock.json`, so dependency resolution is not
  reproducible and CI cannot use `npm ci`. Consider tracking the lockfile and
  switching the install step; this is a tooling decision, not a docs change.

Release blockers, reproduced 2026-11-01 by playing the production build in
headless Edge. None has a task yet.

- `GameController` restoration handles `DealerTurn` and `PlayerTurn` but not
  `Dealing`. A refresh or a Settings round trip during the initial deal leaves
  the save stuck: no cards, no action buttons, bet gone, and reloading does not
  help. The Settings button stays enabled during the deal.
- `Game.resetFunds` in `src/index.ts` needs `gameScene`, which is null while
  Settings is open, so Reset Funds does nothing. A player under `MIN_BET` cannot
  bet or recover, so going broke ends the game for good.
- `CardVisualizer` sets `renderingGroupId` to the hand index plus one, and
  Babylon renders groups 0-3 (`RenderingManager.MAX_RENDERINGGROUPS`). The fourth
  split hand is invisible, even while the player is acting on it.
- `GameStorage.loadFunds` and the insurance stake load use `parseInt`. A $15
  natural pays $37.50, and reloading turned $1022.50 into $1022; a $7.50 stake
  became $7 and paid $2 short. Needs a decision: keep half-dollars or not.
- `src/sw.js` is cache-first under a fixed `CACHE_NAME`. A new bundle was still
  not served after two reloads, so a deployed player would never get an update.
  Fix before the first public deploy.
- `Logger.getDefaultLogLevel` checks `typeof process`, which is false in the
  browser, so production logs at Debug level. `src/index.ts` also imports the
  Babylon Inspector unconditionally, and `DebugManager` always sets its `window`
  globals. This fails the M6 finish line.

Lesser findings from the same run:

- After a player natural, `proceedToNextActionOrEndGame` still runs the dealer
  turn, so the dealer draws. The payout is correct but the table looks wrong.
- The Leave button is enabled during `PlayerTurn`, but `GameUI.onLeaveTable`
  refuses, so it does nothing.
- `NavigationUI` places the settings button over the funds panel in `StatusUI`,
  covering the funds text. Funds are unreadable on a landscape phone, and portrait
  phone layout is unusable.
- The dealer does not peek, so a player can double into a dealer blackjack and
  lose both stakes, and insurance settles only at the end of the round. No
  decision records this. Needs a decision.
- `CardVisualizer.clearTable` drops its face material and texture caches without
  disposing them: 64 materials with 7 card meshes after 12 rounds.

Docs that still describe removed code or wrong facts, so treat them with care
until corrected:

- `ENGINEERING.md` sections 1 and 6, `ROADMAP.md` sections 4 and 9, `CONTEXT.md`
  sections 3 and 5 and "Insurance today", and `TOOLS.md` section 4.
- `CONTRIBUTING.md` and this file point newcomers at section B, which is empty,
  and `CONTRIBUTING.md` still expects 4 passing suites.
- `CHANGELOG.md` names modules that do not exist and claims a 75% cut card;
  `Deck` reshuffles below `MIN_CARDS_BEFORE_SHUFFLE`.
- `AGENTS.md` says agents cannot see the WebGL scene. Headless Edge with
  SwiftShader over CDP renders and plays it, and its screenshots found the
  fourth-hand bug. The script is not yet in the repo (`ROADMAP.md` D11).
