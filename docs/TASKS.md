# TASKS

Concrete, self-contained work items. `ROADMAP.md` says *what* to build and in
what order; this file says *how*, one task per commit. Tasks are written so a
contributor (human or model) can do one without designing anything new.

Only open work lives here. Finished tasks are moved, verbatim, to
`archive/TASKS-done.md` (history only; its file pointers may predate later
splits). Work that is built but not confirmed on screen is listed in section V.

**Urgent first:** none open. A task marked **[urgent]** goes ahead of
everything else in its section.

**The release:** v1.0 is every task tagged **[1.0]**. Section L is the critical
path. Do `G1` first so CI checks everything after it.

**Pick a task** by the level in its title, then read "How to work a task":

| Level | Who | What to expect |
|-------|-----|----------------|
| **[intern]** | New to the code or to programming jobs | One or two files, no design, a clear finish line. Start with `T2`, `T3`, or section U |
| **[junior]** | Comfortable with TypeScript | Touches a few files or needs some care. The approach is stated; you do not design it |
| **[senior]** | Knows the round flow | Round-flow or architecture risk. Needs a careful review |
| **[maintainer]** | Repository owner | Needs access or a decision only the owner holds |

Do not start a task marked **[needs decision]** until its open question in
`ROADMAP.md` section 8 has an answer. A level is a floor, not a fence. Pair up
if you want to stretch.

**Claim it:** a task with an open pull request is taken. Open a draft pull request
with the task id in its title on the day you start (`CONTRIBUTING.md`).

**People and agents:** a task tagged **[agent]** has a finish line a test or tool
can prove, so it is first in line for a subagent (`AGENTS.md`). Everything else
needs eyes or judgment, or is kept for learning, so it is for people. A person may
take an **[agent]** task if no pull request has claimed it.

### Parallel work

Tasks in one lane change the same files. Take them in order, one open pull request
per lane, and anyone can work in different lanes at once. At most 3 agent pull
requests are open at a time.

| Lane | Tasks, in order | Shared files |
|------|-----------------|--------------|
| Round flow | `T1`, `L2`, `L3`, `U4` | `GameActions`, `actions/`, `GameController`, game tests |
| Debug and bundle | `L9`, `L10`, `L11` (after `L2`), `G5`, `K6` | `DialogFactory`, `DebugManager`, `index.ts`, `GameScene` |
| Storage | `L7`, `U13`, `T6`, `U6` | `GameStorage` and its test |
| Build | `G3`, `G6` | webpack configs, `ci.yml`, `package.json` |
| Service worker | `L12`, `U10`, `U11` | `sw.js` |
| Bootstrap and settings | `L4`, `L6`, `U2`, `U7`, `U12` | `index.ts`, `SettingsScene` |
| Table UI | `L1`, `U8`, `K1`, `L5`, `U5`, `U1`, `U3` | `NavigationUI`, `BettingUI`, `StatusUI` |
| Docs | `W1`, `W2`, `W3`, `W4`, `W5` | `docs/`, `CHANGELOG.md` |
| Coverage | `T4`, `T5`, `T7` | game tests, `jest.config.js` |
| Cleanup | `K2`, `U14`, `K4`, then `K5`, `K3` once section L is done | nearly everything |

`T2`, `T3`, and `L8` touch nothing shared. A task's own "Depends on" still applies.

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
| The shape and timing of a deal | `src/scenes/components/DealMotion.ts`, `src/Constants.ts` (`DEAL_*`) |
| Table, lights, camera | `src/scenes/components/TableEnvironment.ts` |
| The deck on the table and its height | `src/scenes/components/DeckVisual.ts`, `src/scenes/components/DeckStack.ts` |
| The card back design | `src/scenes/components/CardBackTexture.ts` |
| Model/view mediation, restoration | `src/scenes/components/GameController.ts` |
| Shared GUI helpers | `src/ui/BaseUI.ts` |
| Colors and look of panels, buttons, and dialogs | `src/ui/Theme.ts`, `src/ui/factories/ThemedControls.ts`, `src/ui/factories/DialogStyles.ts` |
| UI composition | `src/ui/GameUI.ts` |
| Funds, bet, scores, result text | `src/ui/StatusUI.ts` |
| Sit down, new game, settings, leave | `src/ui/NavigationUI.ts` |
| Bet chips, the bet, and confirm | `src/ui/BettingUI.ts`, `src/ui/BetChips.ts` |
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

## L. Launch blockers (ROADMAP M6)

Reproduced on 2026-11-01. Do these in order where a task names a dependency.
To reproduce a reload at the model level, build `new BlackjackGame()` over a
fake `localStorage`, hold an `AnimationSink` promise open, then build a second
`BlackjackGame` over the same storage; `AnimationSequencing.test.ts` has the
fake storage and sink. To build without wiping `dist/`, use
`npx webpack --config webpack.prod.js --output-path <another folder>`.

- [ ] **L1. Disable Settings while a round is moving. [1.0] [junior]**
  `NavigationUI.update` always enables `settingsButton`, and opening Settings
  disposes the scene while `GameActions` is still awaiting it. Pass the
  `isAnimating` flag from `GameUI.update` into `NavigationUI.update`. Disable and
  dim the button during `Dealing` and `DealerTurn`, while animating, and while
  `GameActions.isActionCurrentlyInProgress()` is true.
  - Done when: **[needs human]** Settings cannot be opened during a deal, a hit
    animation, or the dealer's turn, and still opens in `Betting`, `PlayerTurn`,
    and `GameOver`.

- [ ] **L2. Resume a round restored in `Dealing`. [1.0] [senior] [agent]**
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

- [ ] **L3. Save the card and the stake before awaiting the animation. [1.0] [senior] [agent]**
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

- [ ] **L4. Make Reset Funds work. [1.0] [junior]**
  `Game.resetFunds` needs `gameScene`, which is always null while Settings is
  open, so the button does nothing. Settings is the only caller. Write
  `GameStorage.saveFunds(Constants.DEFAULT_FUNDS)` instead; the game scene reloads
  funds from storage when Settings closes.
  - Done when: **[needs human]** Settings, Reset Funds, confirm, Back shows
    `DEFAULT_FUNDS`, and the value survives a reload.

- [ ] **L5. Point a broke player to Reset Funds. [1.0] [junior]**
  Depends on `L4`. Below `MIN_BET`, `BettingUI.updateBetDisplay` disables Confirm
  and nothing explains why. Add `BlackjackGame.isOutOfFunds()` with a test. When
  it is true, `BettingUI` shows "Out of chips. Use Reset Funds in Settings." There
  is no rebuy button (`ROADMAP.md` open question 12).
  - Done when: **[needs human]** `debug.setFunds(0)` shows the message, Settings
    still opens from the betting panel, and a round plays after Reset Funds.

- [ ] **L6. Render the fourth split hand. [1.0] [junior]**
  `CardVisualizer` uses `renderingGroupId = handDisplayIndex + 1`, and Babylon's
  `RenderingManager.MAX_RENDERINGGROUPS` defaults to 4, so groups stop at 3. Set
  it to `Constants.MAX_SPLIT_HANDS + 1` in `src/index.ts` before any `Scene` is
  created, with a comment saying why.
  - Done when: **[needs human]** `debug.setDeckToTwos()`, split to four hands, and
    all four render while active and while waiting. Section V's "Four hands" row
    is re-run.

- [ ] **L7. Stop cutting off half-dollars on load. [1.0] [junior] [agent]**
  `GameStorage.loadFunds`, the bet load, and the insurance stake load use
  `parseInt`, so $1022.50 reloads as $1022 and a $7.50 stake pays $2 short. Read
  these with `KeyValueStorage.getNumber`. Keep the existing invalid-value handling.
  - Done when: `GameStorage.test.ts` round-trips 1022.5 as funds and 7.5 as a
    stake, and an old whole-number save loads unchanged.

- [ ] **L8. Make production log at Warn. [1.0] [junior] [agent]**
  `getDefaultLogLevel` in `Logger.ts` checks `typeof process`, which webpack does
  not replace, so the browser always logs at Debug. Compare
  `process.env.NODE_ENV === "production"` directly; webpack replaces that exact
  expression and Node has it under Jest. Add a comment saying why the guard must
  not come back.
  - Done when: the production build prints nothing below Warn at boot, the dev
    build still logs Debug, and `Logger.test.ts` passes.

- [ ] **L9. Move the debug dialogs out of `DialogFactory`. [1.0] [junior] [agent]**
  `SettingsScene` imports `ConfirmDialog` from `DialogFactory.ts`, which imports
  `DebugManager`, so debug code reaches production through a settings button. Move
  `DebugHandDisplayDialog`, `DeckInspectorDialog`, `DebugMenuDialog`, and their
  shared base to `src/debug/DebugDialogs.ts`. `ConfirmDialog` and
  `CustomPromptDialog` stay. No behavior change.
  - Done when: `src/ui/` has no import from `src/debug/`, and both files are under
    the 800-line guideline or the commit says why not.

- [ ] **L10. Load the Babylon Inspector in development only. [1.0] [junior] [agent]**
  `src/index.ts` imports `@babylonjs/inspector` unconditionally, though it is a
  dev dependency. It and `gui-editor` were 41% of the bundle's source on
  2026-11-01. Remove the static import. In `DebugManager.toggleInspector`, guard
  `await import("@babylonjs/inspector")` with
  `process.env.NODE_ENV !== "production"`.
  - Done when: `dist/bundle.js` shrinks and the commit body records before and
    after (it was 11,880,100 bytes). `debug.toggleInspector()` works under
    `npm start`.

- [ ] **L11. Keep the debug manager out of production. [1.0] [junior] [agent]**
  Depends on `L9`. `GameScene` always builds `DebugManager`, which sets `window`
  globals, and `index.ts` sets `window.engine`. Give `GameController` an
  `onDebugRefresh: () => void` callback in place of the `DebugManager` it holds.
  Build `DebugManager` only when `process.env.NODE_ENV !== "production"`.
  - Done when: in a production build `window.debug` and `window.game` are undefined
    and `dist/bundle.js` does not contain `debugStartSplitHand`. If webpack keeps
    that code, stop and ask. Under `npm start`, `debug.help()` still works.

- [ ] **L12. Let a deployed build update. [1.0] [junior]**
  `src/sw.js` serves cache-first under a fixed `CACHE_NAME`, so a new bundle never
  reaches a returning player. Use `CACHE_NAME = "ds-blackjack-__BUILD_ID__"`. In
  `webpack.common.js`, give the `sw.js` copy pattern a `transform` that replaces
  `__BUILD_ID__` with a build timestamp. In `install`, fetch the app shell with
  `new Request(url, { cache: "reload" })` so the HTTP cache cannot serve old files.
  - Done when: **[needs human]** serve a build, load it, rebuild, reload twice, and
    the new bundle is live with no old cache left. Offline still works.

## G. Go-live pipeline (ROADMAP M6)

- [ ] **G1. Merge to `main` and run CI for the first time. [1.0] [maintainer]**
  `origin/main` is at 2026-08-18. Open a pull request from `finish-s9-prettier`,
  fix whatever CI finds, and merge. CI only runs on pushes to `main` and on pull
  requests.
  - Done when: a green CI run exists on `main`.

- [ ] **G3. Declare `webpack-merge`. [1.0] [intern] [agent]**
  `webpack.dev.js` and `webpack.prod.js` use it through a `try/catch`, and it is
  only installed because another package needs it. Add it to `devDependencies` and
  delete the fallback. Delete `webpack.config.js`, which no script uses, after
  checking that with `rg`.
  - Done when: `npm start`, `npm run build`, and `npm run build:dev` still work.

- [ ] **G4. Add the license and third-party notices. [1.0] [intern]**
  `readme.md` says no `LICENSE` file exists, and `package.json` has no author. Add
  an MIT `LICENSE`; the maintainer supplies the copyright name. Add
  `THIRD_PARTY_NOTICES.md` covering `elements.cardmeister.full.js` and the Babylon
  packages. The CardMeister file has no license header, so find its upstream
  license. If you cannot confirm it allows redistribution, stop and tell the
  maintainer: that blocks the release.
  - Done when: every file we ship has a known license.

- [ ] **G5. Check the bundle in CI. [1.0] [junior] [agent]**
  Depends on `L10`, `L11`. D10 asks for a size and content check. Add
  `scripts/check-bundle.js`: fail if `dist/bundle.js` is over a budget set 10%
  above the measured size, or contains `debugStartSplitHand`. Babylon has its own
  `console.` calls, so do not grep for that. Run it in CI after the build.
  - Done when: CI fails on a deliberately oversized bundle, tried once locally.

- [ ] **G6. Put the browser smoke test in the repo. [1.0] [senior] [agent]**
  D11 says a check that can be scripted gets a script. Add `@playwright/test`, with
  Chromium launched using `--use-angle=swiftshader --enable-unsafe-swiftshader`.
  Against `build:dev`: boot, sit down, bet, play a round through real button clicks
  (find a control with `tex.getControlByName` and click the centre of
  `_currentMeasure`), and reload mid-hand. Against the production build: boot with
  no `window.debug` and nothing below Warn in the console. Add it as a CI job.
  - Done when: the job is green, and it goes red if `L2` is reverted. Add the
    commands to `TOOLS.md`.

- [ ] **G7. Deploy on every push to `main`. [1.0] [junior]**
  Depends on `G11`. Add a deploy workflow that publishes `dist/` to GitHub Pages
  after CI passes. Pages serves over HTTPS, which service workers need, and from
  a subpath, which the relative asset paths already handle.
  - Done when: the public URL plays a round, then works offline after one load.

- [ ] **G8. Make `readme.md` true for a stranger. [1.0] [intern]**
  Replace `your-username` here and in `CHANGELOG.md` with the real repository.
  Replace "Screenshot placeholder" with a real screenshot, the live-demo section
  with the URL from `G7`, and the "no `LICENSE`" sentence from `G4`.
  - Done when: a new reader can follow the readme from clone to playing.

- [ ] **G9. Run the manual matrix on real hardware. [1.0] [intern]**
  Do this last, on the release candidate. Run every row in section V on a real GPU
  in Chrome, Edge, Firefox, and Safari if available, and on one real Android and
  one real iOS phone, installed as a PWA. Timing and feel are what headless runs
  cannot judge. Write the date, browser, and result in each row, and file a task
  for each failure.
  - Done when: every row has a result from a real device.

- [ ] **G10. Cut v1.0.0. [1.0] [maintainer]**
  Set the version in `package.json`, move the `CHANGELOG.md` entries under the new
  version, commit as `release:`, and tag `v1.0.0`.
  - Done when: ROADMAP M6's finish line is met from a clean clone.

- [ ] **G11. Make the repository public. [1.0] [maintainer]**
  Do this before `G7`, and after `G4` so the license is in place. The full git
  history goes public, including old branches, and cannot be recalled. First scan
  every branch for secrets and personal data, for example with `gitleaks`, and
  delete any stale remote branch you do not want published.
  - Done when: the scan is clean and the repository is public.

## U. Player-facing polish

- [ ] **U1. Stop the settings button covering the funds. [1.0] [intern]**
  `StatusUI` `fundsPanel` and `NavigationUI` `settingsButton` are both top-right at
  the same offset. Move `fundsPanel.left` clear of the 45px button.
  - Done when: **[needs human]** funds are readable at desktop and landscape-phone
    sizes.

- [ ] **U2. Hide the language buttons until they work. [1.0] [intern]**
  English, Spanish, and French do nothing. Remove the section from `SettingsScene`,
  the `onLanguageChange` parameter, and `Game.changeLanguage`. F-17 stays open.
  - Done when: **[needs human]** Settings has no dead buttons and still fits on
    screen.

- [ ] **U3. Remove the Leave button that does nothing. [1.0] [intern]**
  `GameActionUI.update` shows and enables Leave during `PlayerTurn`, but
  `GameUI.onLeaveTable` refuses it. Stop showing it in that branch and remove
  `PlayerTurn` from `canLeave`.
  - Done when: **[needs human]** Leave and the Q key work in `Betting` and
    `GameOver`, and Leave is hidden during a hand.

- [ ] **U4. Stop the dealer drawing after a player natural. [1.0] [junior] [agent]**
  `proceedToNextActionOrEndGame` counts `PlayerBlackjack` as still in play, so the
  dealer draws. The payout is right but the table looks wrong. Remove that check.
  The "no hands in play" branch never sets the overall result, so extract the
  summary from the end of `determineWinnerForAllHands` into one `RoundSettlement`
  method and call it from both places.
  - Done when: a fake-sink test shows a natural leaves the dealer at two cards, pays
    3:2, and `getGameResult()` is `PlayerBlackjack` or `PlayerWins` rather than
    `InProgress`.

- [ ] **U5. Show money consistently. [1.0] [junior]**
  Depends on `L7`. Funds can show `$37.5`. Add a pure `formatMoney(amount, sign)`
  with tests: whole amounts have no decimals, others have two. Use it in `StatusUI`,
  `BettingUI`, and the insurance message in `RoundSettlement`.
  - Done when: `rg '\$\{.*currencySign' src` finds only the helper's callers, and no
    UI string shows a one-decimal amount.

- [ ] **U6. Remember the currency sign. [intern]**
  `Game.currencySign` resets to `$` on reload. Follow "Recipe: a new persisted
  field". Mark the active button the way `updateQualityButtons` does, and add the
  new key to `clearAllGameData`.
  - Done when: `GameStorage.test.ts` round-trips it, and **[needs human]** the choice
    survives a reload.

- [ ] **U7. Add a rules panel. [1.0] [junior]**
  Players cannot see the house rules. Add a pure `describeHouseRules(config)` in
  `src/game/rules/` that returns lines of text built from `RulesConfig`, so the
  words cannot drift from the code, with a test. Show them in a panel opened from
  Settings. State that the dealer does not peek, so a double can lose both stakes
  to a dealer blackjack (`ROADMAP.md` open question 11).
  - Done when: changing a `RulesConfig` value in the test changes the text, and
    **[needs human]** the panel is readable on a landscape phone.

- [ ] **U8. Say it is play money. [1.0] [intern]**
  Add "Play money only. No real gambling." under the Sit Down button in
  `NavigationUI` and to the top of `readme.md`.
  - Done when: **[needs human]** it is visible before the first bet.

- [ ] **U9. Ask portrait phones to rotate. [1.0] [intern]**
  Portrait layout is unusable, and the manifest's `orientation` only applies once
  installed. Add a CSS-only overlay in `src/index.html` under
  `@media (orientation: portrait) and (max-width: 900px)`.
  - Done when: **[needs human]** a portrait phone sees the prompt, and landscape and
    desktop do not.

- [ ] **U10. Remove the unused font. [intern]**
  Nothing references `src/assets/font/Rye-Regular.ttf` (179 KB), but `sw.js` caches
  it. Confirm with `rg`, delete it, and remove it from `APP_SHELL`.
  - Done when: the offline check still passes.

- [ ] **U11. Add real app icons. [1.0] [intern]**
  The manifest has one SVG marked `any maskable`, and iOS needs a PNG. Add 192px and
  512px PNGs, a separate maskable icon with safe padding, and an `apple-touch-icon`
  link. Add them to `APP_SHELL`.
  - Done when: Chrome DevTools' Application > Manifest shows no icon warnings.

- [ ] **U12. Explain a missing WebGL. [intern]**
  `Game.showError` prints the raw engine error. When `Engine` fails, tell the player
  in plain words that their browser or device needs WebGL.
  - Done when: **[needs human]** a browser with WebGL disabled shows the message.

- [ ] **U13. Keep funds when a round save is corrupt. [1.0] [junior] [agent]**
  `GameStorage.loadGameState` calls `clearAllGameData` on an invalid round, which
  also wipes funds and settings. D6 says only an explicit user action may do that.
  Clear only the round keys and the saved state there.
  - Done when: a test corrupts `playerHands`, and funds and quality survive the load.

- [ ] **U14. Stop leaking card materials. [junior]**
  `CardVisualizer.clearTable` and `setQualityLevel` clear `cardFaceMaterials` and
  `svgTextureCache` without disposing them: 64 materials with 7 card meshes after 12
  rounds. Dispose each entry before clearing.
  - Done when: **[needs human]** `scene.materials.length` stays flat across 12 rounds,
    and card faces still draw after a quality change.

## T. Tests

Good first tasks: you read real code and cannot break the game. If a test finds a
bug, do not fix it in the same commit; note it under **Found while working**.

- [ ] **T1. Share the test helpers. [intern] [agent]**
  `MemoryStorage` is copied in `AnimationSequencing.test.ts` and `Insurance.test.ts`.
  Move it and `ControllableAnimationSink` to `src/game/__tests__/helpers.ts`, which
  `testMatch` will not run as a test.
  - Done when: `rg "class MemoryStorage" src` has one hit and all tests pass.

- [ ] **T2. Test `Deck`. [intern]**
  Coverage was 44% on 2026-11-01. Cover the card count for 1 and 6 decks, that a
  shuffle keeps the same cards, the reshuffle below `MIN_CARDS_BEFORE_SHUFFLE`,
  `findAndDrawCard`, and `setDeckToTwos`.
  - Done when: `Deck.ts` is above 90% lines.

- [ ] **T3. Test `Card` and `HandManager`. [intern]**
  Cover `flip` and its callback, `setFaceUp` not notifying, `toString`, flip fan-out
  to several listeners, `removeCardFlipCallback`, and `refreshDeckIfNeeded`.
  - Done when: both files are above 90% lines.

- [ ] **T4. Test every settlement outcome. [1.0] [junior]**
  Drive `RoundSettlement` through a table: win, loss, push, dealer bust, both
  blackjack, natural, split-aces 21, doubled hand, and insurance won and lost. Assert
  the exact funds change. Use a `BlackjackGame` and fake sink, as `Insurance.test.ts`
  does.
  - Done when: `RoundSettlement.ts` is above 90% lines once `T5` measures it.

- [ ] **T5. Measure round flow. [1.0] [junior] [agent]**
  Add `BlackjackGame.ts`, `GameActions.ts`, and `actions/**` to `collectCoverageFrom`
  in `jest.config.js`. Set each threshold to the new measured value, rounded down.
  - Done when: `npm run test:coverage` passes with them included.

- [ ] **T6. Lock down old save shapes. [1.0] [junior] [agent]**
  D6 is a promise with thin tests. Add fixtures of old saves: the legacy `playerHand`
  key, `insuranceTaken` with no `insuranceOfferResolved`, and a hand with no
  `isSplitHand`. Load each through `BlackjackGame`.
  - Done when: each loads into a playable state without clearing a key.

- [ ] **T7. Play thousands of rounds in a test. [junior] [agent]**
  Add a test that seeds `Math.random` and has a simple bot play thousands of rounds
  through a no-op sink, choosing randomly among legal actions. Assert after every
  round: state reaches `GameOver`, funds never go negative, the funds change equals
  the sum of payouts minus stakes, and split-aces hands hold two cards.
  - Done when: it runs in under ten seconds. Record anything it finds.

## K. Cleanup

One file per commit, no behavior change. Good for learning the code.

- [ ] **K1. Delete commented-out code in `NavigationUI`. [intern]**
  Also remove the `onNewGameRequest` constructor parameter it never uses, and its
  argument in `GameUI`.
  - Done when: the file has no commented-out code and the gates pass.

- [ ] **K2. Delete commented-out code in `CardVisualizer`. [intern] [agent]**
  Keep any comment that explains why. Do not change code in the same commit.
  - Done when: `rg "^\s*// ?console\." src/scenes/components/CardVisualizer.ts` is
    empty.

- [ ] **K3. Remove edit-history comments. [intern] [agent]**
  Delete `*** ADDED ***`-style markers (22 on 2026-11-01) and file headers such as
  "No changes needed here" or a wrong path like `// src/ui/navigationui-ts` (11
  files). Git holds the history (`ENGINEERING.md` section 4).
  - Done when: `rg '\*\*\* ?(ADDED|FIXED|NEW|USE|CORRECTED|IMPORT)' src` is empty.

- [ ] **K4. Remove dead public methods. [intern] [agent]**
  Candidates checked on 2026-11-01: `GameController.startNewGame`,
  `Game.getCurrencySign`, and `TableEnvironment.getDeckPosition`. Confirm each with
  `rg`, then delete it.
  - Done when: each is gone and the gates pass.

- [ ] **K5. Import Babylon by path. [junior] [agent]**
  Importing from the `@babylonjs/core` root pulls in the whole engine (21.6 MiB of
  source on 2026-11-01). Change one file at a time to deep imports, such as
  `@babylonjs/core/scene`. Some features need a side-effect import; a missing one
  fails at runtime, so run the game after each file.
  - Done when: no file imports the root, and the commit records the new bundle size.

- [ ] **K6. Replace `any`. [junior] [agent]**
  ESLint warned 22 times on 2026-11-01: `DebugManager`, `CardVisualizer`, and one in
  `index.ts`. Give each a real type, then make `no-explicit-any` an error in
  `eslint.config.js`.
  - Done when: `npm run lint` shows no warnings.

## W. Documentation fixes

Do these early: they mislead everyone who reads them. Check each sentence against
the code, then fix or delete it (`ENGINEERING.md` section 7).

- [ ] **W1. Fix `ENGINEERING.md`. [1.0] [intern] [agent]**
  Section 1 says lint and coverage are future and there is no CI. Section 2 names
  dead code that is gone. Section 6 lists gotchas for removed code:
  `LastAnimatedAction`, the global callback, `window.gameController`, four insurance
  fields, the deck-count mismatch, and the 70 MiB build.
  - Done when: every gotcha left is true today.

- [ ] **W2. Fix `CONTEXT.md`. [1.0] [intern] [agent]**
  Section 2's "no recorded manual pass", the section 3 diagram (`LastAnimatedAction`,
  rules "imported only by their tests"), section 5's `GameController` callbacks,
  "Insurance today", and the glossary's "target state" entries are all out of date.
  - Done when: a reader following the code finds no contradiction in sections 2 to 7.

- [ ] **W3. Fix `TOOLS.md`. [1.0] [intern] [agent]**
  Section 1 says scripts are future. Section 4 debugs a callback that no longer
  exists; rewrite it around `AnimationSink` and `activeAnimations`. Section 5's size
  note is out of date.
  - Done when: every command and symbol in the file exists.

- [ ] **W4. Fix `ROADMAP.md` leftovers and the `TASKS.md` recipes. [1.0] [intern] [agent]**
  In `ROADMAP.md`: section 9's risks about dead tests, the animation race, and the 70
  MiB build, and open question 7. In this file: the file-map row that mentions a new
  `RulesConfig.ts`, the "before M4" intro of the animation recipe, and M2 references
  in the recipes.
  - Done when: both are free of future tense about finished work.

- [ ] **W5. Fix `CHANGELOG.md`. [1.0] [intern]**
  It names modules that do not exist (`RoundFlow`, `DealerTurn`, `Settlement`) and
  claims a 75% cut card, while `Deck` reshuffles below `MIN_CARDS_BEFORE_SHUFFLE`.
  - Done when: every module and rule it names exists.

- [ ] **W6. Correct the WebGL line in `AGENTS.md`. [maintainer]**
  Depends on `G6`. It says agents cannot see the rendered scene, but headless Edge or
  Chromium with SwiftShader can. Point at the smoke test, and say real GPU and timing
  checks still need a human.
  - Done when: the brief matches what agents can do.

## X. After v1.0 (ROADMAP M9, M10)

Not part of the release. Do not start these before `G10` unless the maintainer asks.

- [ ] **X1. Split `CardVisualizer`. [senior]**
  At 1,548 lines it is past the 1,000-line finish line of M5, and M9 lands here.
  Split along its seams: textures and materials, layout, and animation. No behavior
  change, one seam per commit.
  - Done when: each file is under 800 lines and the smoke test is green.

- [ ] **X2. Build a better table. [junior]**
  The look is stylized, and the camera stays top-down (`ROADMAP.md` open question
  16). Replace the flat colors in `TableEnvironment.createTable` with stylized felt
  and a wood rail, using CC0 textures. Put it behind a new `QualitySettings` field
  so Low keeps today's look. Record asset licenses in `THIRD_PARTY_NOTICES.md`.
  - Done when: **[needs human]** High looks better and Low's frame rate is unchanged.

- [ ] **X3. Add card shadows. [junior]**
  Add a `ShadowGenerator` for card meshes, with a `shadows` field on `QualitySettings`
  rows, off at Low.
  - Done when: **[needs human]** cards cast shadows at High, with no flicker while
    dealing.

- [ ] **X4. Show chips on the table. [junior]**
  Add a view-only `BetVisualizer` in `src/scenes/components/` that reads each hand's
  `bet` and draws chip stacks by denomination. The denomination math is a pure
  function with a test.
  - Done when: **[needs human]** chips match the bet through double and split.

- [ ] **X5. Offer a card-back choice. [intern]**
  Add a few designs to `CardVisualizer`'s back material as a table of options, with a
  Settings row, persisted through "Recipe: a new persisted field".
  - Done when: **[needs human]** the choice applies and survives a reload.

- [ ] **X6. Add sound. [junior]**
  Add a `SoundPlayer` in `src/scenes/components/`. Trigger deal, flip, and win sounds
  from the `AnimationSink` adapter in `GameController`, so the model stays silent.
  Add a persisted mute setting that is respected from first load. Use CC0 assets.
  - Done when: **[needs human]** sounds match the animations and mute works.

- [ ] **X7. Add a dealer-peek toggle. [senior]**
  Follow "Recipe: a new house-rule toggle" for `DEALER_PEEKS`. When it is on and the
  upcard is an Ace or ten, check the hole card after insurance closes and before the
  player acts. This changes `checkInitialBlackjack` and the insurance timing.
  - Done when: fake-sink tests cover the toggle on and off, including insurance won
    before the player acts.

- [ ] **X8. Keep local stats. [junior]**
  Record rounds played, won, lost, pushed, blackjacks, and biggest win, updated from
  `RoundSettlement` and persisted through `GameStorage`. Show them in Settings.
  - Done when: a test covers the counters and old saves default to zero.

- [ ] **X9. Export and import a save. [junior]**
  Add `GameStorage.exportSave()` and `importSave(text)`, a versioned JSON string of
  all game keys. Settings offers copy and paste. Importing asks for confirmation and
  rejects bad input without touching the current save.
  - Done when: tests cover a round trip and rejected input.

- [ ] **X10. Inject the storage backend. [senior] [needs decision: Q15]**
  `GameStorage` is static. `KeyValueStorage` already takes a backend provider, and
  `PlayerFunds` a port. Make `GameStorage` injectable, and write a one-page design for
  a remote backend, which is asynchronous. Stop for review before changing call sites.
  - Done when: the design is agreed and local play is unchanged.

- [ ] **X11. Add optional sign-in and cloud save. [senior] [needs decision: Q15]**
  Depends on `X10`. Not designed yet: backend, identity provider, privacy policy, and
  how conflicting saves merge. The game must still play offline with no account.
  - Done when: broken into tasks after Q15 is answered.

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
| Save/reload during the initial deal | No stale cards from the previous round; the game does not get stuck in `Dealing` | Start a hand, reload while the four cards deal | **FAIL 2026-11-01:** stuck in `Dealing` (`L2`) |
| Save/reload during a double or split deal | The stake is kept and the round stays playable; a reload does not undo a hit | Double, split, or split Aces, then reload while the card moves | **FAIL 2026-11-01:** reproduced at the model level, not on screen (`L3`) |
| Save/reload mid-offer | "Declined" does not become "never offered" after reload | Reload after declining insurance | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Settings round trip | Quality and UI scale survive leaving and returning to the table | Change both, leave, return | Not recorded |
| Production bundle | `dist/` runs from a static server; no debug console noise; size is reasonable | `npm run build`, serve `dist/` | **FAIL 2026-11-01:** debug output at boot |
| Action buttons during deal (B1) | Clicking Hit repeatedly while a deal animates does not queue extra hits | Start a hand, click Hit during card deal animation | Headless pass 2026-11-01 with the W key; pointer clicks not tried |
| Round settlement outcomes (R4) | One full round at each outcome (3:2 natural, win, loss, push, dealer bust, both blackjack) pays accurately | Play or force each outcome and verify funds delta | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Standalone & touch viewport (P3) | Long-press/pinch on mobile or touch screens does not select text or zoom the page | Open on mobile/touch device or DevTools touch emulation, long-press and pinch | Not recorded |
| Offline Service Worker (P2) | Serving `dist/` works offline after initial load | `npm run build`, serve `dist/`, toggle DevTools Application -> Offline, reload | Headless pass 2026-11-01 |
| Bet chips | A click or tap adds a chip; a right-click or a long press takes one off without opening a menu or adding it back; Clear empties the bet; Confirm waits for the minimum | Betting panel, with a mouse and on a touch phone, at each UI scale | Headless pass 2026-11-16 at the default scale: values and enabled states only |
| Dialog theme | Settings, the reset-funds confirmation, the bet panel, and the debug windows are readable, unclipped, and consistent; Cancel, Escape, and a click outside all dismiss the confirmation | Settings at each UI scale, Reset Funds, `debug.setFunds()` | Headless pass 2026-11-14 at all four UI scales (1280x720) and at 844x390; real GPU and touch not tried |
| Deck stack | The deck sits fully on screen beside the dealer, reads as a stack of cards, and gets shorter as the shoe empties and taller after a reshuffle | Play several rounds, then `debug.forceReshuffle()` | Headless pass 2026-11-14 at 16:9 and 844x390; at 4:3 the deck is cut off at the left edge, as the old one was |
| Deal animation | A card leaves the top of the deck face down, arcs over the table, turns over in the air, and lands square; the pace feels right and nothing flickers | Deal, hit, double, split, and a dealer draw | Headless pass 2026-11-14 in slow motion: path, turn, and final pose only; feel and frame rate need eyes |

## Found while working

Note anything out of scope here instead of fixing it in the current task.
Include the file or symbol, what you saw, and why it matters.

Findings from the 2026-11-01 headless run and audit now have tasks in sections
L, G, U, and W. These do not, because none of them blocks v1.0:

- `GameStorage` does not save the shoe, so a reload reshuffles a full shoe while
  the restored hands keep their cards. `Deck.reset` also rebuilds every card
  while a round is in progress, so the same physical card can appear twice. This
  is harmless with play money, but a card-counting feature would need it fixed.
- `insuranceResultMessage` is not saved, so the insurance result text disappears
  if a player reloads on the `GameOver` screen. The money is correct.
