# TASKS

The [roadmap](ROADMAP.md#4-where-we-are) sets priorities. Each task here
describes one commit. Find completed tasks by ID in the
[archive](archive/TASKS-done.md). Record browser results in
[section V](#v-awaiting-manual-check).

**Urgent first:** none open. A task marked **[urgent]** goes ahead of
everything else in its section.

**The release:** v1.0 is every task tagged **[1.0]**. Section L is the critical
path. **Multiplayer (M11)** in [section MP](#mp-optional-multiplayer-open-tables-roadmap-m11)
is prioritized immediately alongside or ahead of remaining v1.0 polish
(`ROADMAP.md` open question 17); `X1` is unblocked ahead of `G10` as a
multiplayer renderer prerequisite.

**Pick a task** by the level in its title, then read "How to work a task":

- Prioritize the [launch blockers](#l-launch-blockers-roadmap-m6).
- For a first change, look for an unclaimed **[intern]** task under
  [tests](#t-tests) or [player-facing polish](#u-player-facing-polish).
  Check [parallel work](#parallel-work) and open pull requests before
  starting.
- For a browser check, choose a row in [section V](#v-awaiting-manual-check).
  Read the [diagnostics](TOOLS.md#2-browser-diagnostics) before forcing a hand.

| Level | Who | What to expect |
|-------|-----|----------------|
| **[intern]** | New to the code or to programming jobs | One or two files, no design, a clear finish line |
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
| Round flow | `U4` | `GameActions`, `actions/`, `GameController`, game tests |
| Debug and bundle | `L9`, `L10`, `L11` (after `L2`), `G5`, `K6` | `DialogFactory`, `DebugManager`, `index.ts`, `GameScene` |
| Storage | `U13`, `T6`, `U6` | `GameStorage` and its test |
| Build | `G3`, `G6` | webpack configs, `ci.yml`, `package.json` |
| Service worker | `L12`, `U10`, `U11` | `sw.js` |
| Bootstrap and settings | `U2`, `U7`, `U12` | `index.ts`, `SettingsScene` |
| Table UI | `U8`, `K1`, `L5`, `U5`, `U1`, `U3` | `NavigationUI`, `BettingUI`, `StatusUI` |
| Docs | `W5` | `docs/`, `CHANGELOG.md` |
| Coverage | `T4`, `T5`, `T7` | game tests, `jest.config.js` |
| Cleanup | `K2`, `U14`, `K4`, then `K5`, `K3` once section L is done | nearly everything |
| Rules extraction (M11) | `MP1`, `MP2` | `src/game/rules/`, `PlayerActions`, `RoundSettlement`, `DealingSequencer` |
| Shared multiplayer core (M11) | `MP3`, `MP4`, `MP5`, `MP6`, `MP7`, `MP8`, `MP9`, `MP10`, `MP11`, `MP12` | `src/multiplayer/`, `src/ui/BetChips.ts` |
| Multiplayer server (M11) | `MP13`, `MP14`, `MP15`, `MP16`, `MP17`, `MP18`, `MP19` | `server/` (sibling npm package at Git root) |
| 3D multi-seat visuals (M11) | `X1`, `MP20`, `MP21`, `MP22`, `MP23` | `src/scenes/components/Card*`, `SeatArcLayout`, `MultiSeatCardVisualizer`, `FeltTexture` |
| Client integration & UI (M11) | `MP24`, `MP25`, `MP26`, `MP27`, `MP28`, `MP29` | `src/index.ts`, `src/index.html`, `src/sw.js`, `src/game/TableSession*`, `src/ui/`, `GameScene`, `SettingsScene` |
| Ops, CI & hosting (M11) | `MP30`, `MP31`, `MP32`, `MP33`, `MP34` | `.github/workflows/ci.yml`, `server/Dockerfile`, `server/scripts/`, `docs/HOSTING.md` |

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
6. Meet the task's finish line and run the
   [required gates](ENGINEERING.md#1-setup-and-commands). Test new pure
   logic, update [CONTEXT](CONTEXT.md) for behavior changes and update the
   [feature index](ROADMAP.md#7-feature-index) when status changes.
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
| Payout or insurance math | `src/game/rules/Payouts.ts`, `src/game/rules/InsuranceRules.ts` (MP1), `src/game/rules/HandOutcome.ts` (MP2) |
| Dealer hit/stand decision | `src/game/rules/DealerRules.ts` |
| Rule toggles and their defaults | `src/Constants.ts` (`Constants`), `src/game/rules/RulesConfig.ts` |
| A card's identity and flip | `src/game/Card.ts` |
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
| Sit Down and Settings | `src/ui/NavigationUI.ts` |
| Bet chips, gestures and confirmation | `src/ui/BettingUI.ts`, `src/ui/BetChips.ts`, `src/ui/factories/ChipControl.ts` |
| Action buttons, keyboard, Leave and replay | `src/ui/GameActionUI.ts`, `src/ui/GameUI.ts` |
| Debug dialogs, prompt, confirm | `src/ui/factories/DialogFactory.ts` |
| Console commands, forced scenarios | `src/debug/DebugManager.ts` |
| Layout vectors (Babylon) | `src/scenes/LayoutConstants.ts` |
| Game rules tests | `src/game/rules/__tests__/` |
| Jest | `jest.config.js`, `tsconfig.jest.json` |
| TypeScript | `tsconfig.json` |
| Bundling and dev server | `webpack.common.js`, `webpack.dev.js`, `webpack.prod.js` |
| Scripts and dependencies | `package.json` |
| Animation contract and ordering tests | `src/game/animation.ts`, `src/game/__tests__/AnimationSequencing.test.ts` |
| Reusable core and raw storage | `src/core/index.ts`, `src/core/storage/KeyValueStorage.ts` |
| Offline assets and installation | `src/sw.js`, `src/manifest.webmanifest`, `src/index.html`, `webpack.common.js` |
| Mode-agnostic table session contract | `src/game/TableSession.ts`, `src/game/SoloTableSession.ts` (MP25) |
| Shared multiplayer protocol, chips, shoe & headless table engine | `src/multiplayer/` (`Chips.ts`, `ServerShoe.ts`, `Protocol.ts`, `TableTypes.ts`, `TableViewBuilder.ts`, `TableEngine.ts`, `TableRoundFlow.ts`, `TableSerializer.ts`, `SeatRegistry.ts`, `ClientConfig.ts`, `OnlineClient.ts`, `OnlineTableSession.ts`) |
| Multi-seat 3D layout & renderer | `src/scenes/components/SeatArcLayout.ts` (MP21), `src/scenes/components/MultiSeatCardVisualizer.ts` (MP22) |
| Self-hosted multiplayer Node service (sibling package at Git root) | `../server/` (`src/db/`, `src/http/`, `src/ws/`, `scripts/`, `Dockerfile`) |
| CI and documentation at Git root | [Workflow](../.github/workflows/ci.yml), [guide index](ENGINEERING.md#7-documentation), [multiplayer study](MULTIPLAYER.md), [screenshots](media/) |

Ids (`F-xx`, `Mx`, `Dx`, task ids): never renumber one.

### Recipe: a new pure rule

1. Add a function or a small class to the owning module in
   `src/game/rules/`. It takes values, returns a value, and imports no
   Babylon, DOM, storage, or scene module.
2. If the rule depends on a toggle, take `RulesConfig` as a parameter.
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
6. Exercise the rule in `HouseRulesMatrix.test.ts` and update the
   [player rules](../readme.md#house-rules) if play changes.

### Recipe: a new player action or button

1. Test any rule in `src/game/rules/`. Put the action in `PlayerActions`
   and expose it through `GameActions` and `BlackjackGame`.
2. Follow the neighboring actions for turn guards, insurance closure,
   persistence and any awaited visual work.
3. In `src/ui/GameActionUI.ts`, add a button descriptor and wire its
   visibility and enabled state in `update`. Map the unused shortcut in
   `setupKeyboardControls` to the same enabled button observable.
4. Update [Controls](../readme.md#controls). Test the model and record
   pointer and keyboard checks in section V.

### Recipe: a new persisted field

1. Use the `KEY_*` pattern in `GameStorage`. Give a missing value a safe
   default. Preserve existing keys and unrelated data.
2. For round data, update `LoadedGameState` and the save and restore
   paths in `GameActions`. For preferences, follow the quality setting
   through `GameStorage` and `src/index.ts`.
3. Test a round trip and an older save without the new field. Check the
   [restoration sequence](CONTEXT.md#7-persistence-and-round-restoration)
   and the D6 compatibility promise before changing reset behavior.

### Recipe: a new debug command

1. `src/debug/DebugManager.ts`: a public method with a short JSDoc.
2. Add it to `help()` in the same style as its neighbours.
3. If it belongs in the debug menu, add a button in
   `DebugMenuDialog` (`src/ui/factories/DialogFactory.ts`).
4. It may read or write the model directly; debug code is allowed to be
   impolite, but it must not become a second production path.
5. `TOOLS.md` section 2 only if the command is a recipe worth remembering.

### Recipe: a new visual animation step

1. Add the new promise-returning step to `AnimationSink` in
   `src/game/animation.ts`. Update the default sink and test fakes too.
2. Wire the adapter in `GameController` to `CardVisualizer`. Track the work
   in `activeAnimations` and resolve once all the affected cards arrive.
3. Await the sink from the relevant action. Check what a reload would
   restore at that point.
4. Hold the step open in `AnimationSequencing.test.ts` and check the model
   waits. Add the visual check to section V.

### Recipe: a rule test

1. Import from `../HandEvaluator`, `../SplitRules`, `../Payouts`, or
   `../DealerRules`; import `Card`, `Suit`, `Rank`.
2. Build the smallest hand that distinguishes the behavior. For a payout,
   pass a `HandForPayout` literal; do not construct `BlackjackGame`.
3. Assert both the value and, where relevant, the reason (`isSoft`, the
   payout total, the legal/illegal split).
4. If a test would pass with the branch deleted, it has no discriminating
   power. Change the inputs or override a rule as in `HouseRulesMatrix.test.ts`.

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
fake storage and sink. For a production build that preserves `dist/`, use
the [scratch build recipe](TOOLS.md#5-checking-the-production-bundle).

- [ ] **L5. Point a broke player to Reset Funds. [1.0] [junior]**
  Depends on `L4`. Below `MIN_BET`, `BettingUI.updateBetDisplay` disables Confirm
  and nothing explains why. Add `BlackjackGame.isOutOfFunds()` with a test. When
  it is true, `BettingUI` shows "Out of chips. Use Reset Funds in Settings." There
  is no rebuy button (`ROADMAP.md` open question 12).
  - Done when: **[needs human]** `debug.setFunds(0)` shows the message, Settings
    still opens from the betting panel, and a round plays after Reset Funds.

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
  The readme now has the clone URL and real game screenshots. Replace the
  placeholder repository links in `CHANGELOG.md`. Once G4 and G7 land,
  link the license and the deployed game from the readme.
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
  The "no hands in play" branch already calls `RoundSettlement.finishRound`.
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
  The readme carries the notice. Add "Play money only. No real gambling."
  under the Sit Down button in `NavigationUI`.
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

- [ ] **W5. Fix `CHANGELOG.md`. [1.0] [intern]**
  It names modules that do not exist (`RoundFlow`, `DealerTurn`, `Settlement`) and
  claims a 75% cut card, while `Deck` reshuffles below `MIN_CARDS_BEFORE_SHUFFLE`.
  - Done when: every module and rule it names exists.

- [ ] **W6. Correct the WebGL line in `AGENTS.md`. [maintainer]**
  Depends on `G6`. It says agents cannot see the rendered scene, but headless Edge or
  Chromium with SwiftShader can. Point at the smoke test, and say real GPU and timing
  checks still need a human.
  - Done when: the brief matches what agents can do.

## MP. Optional multiplayer open tables (ROADMAP M11)

Builds optional self-hosted open multiplayer tables alongside the untouched
offline solo game ([MULTIPLAYER.md](MULTIPLAYER.md), `ROADMAP.md` M11 and
decisions `D14`–`D17`, `Q17`–`Q25`). Keep solo saves, solo Reset Funds, and
offline play working with zero regressions.

**Package layout reminder (`D14`):** pure shared multiplayer modules live in
`DamnSimple-Blackjack/src/multiplayer/` (runnable under existing Jest `node`
environment; NEVER import Babylon, DOM, `ws`, `better-sqlite3`, or `node:*`).
The Node 24 server lives in a sibling `server/` package at the Git root with
its own `package.json`, `tsconfig.json`, Jest suite, lint, and `Dockerfile`.
Run client gates in `DamnSimple-Blackjack/` and server gates in `server/`.

### Stage 0. Shared pure rules, money precision & wire protocol

- [ ] **MP1. Extract pure insurance eligibility and cost rules. [junior] [agent]**
  Depends on: none. Read: `CONTEXT.md` section 4 (Insurance), `src/game/actions/PlayerActions.ts`, `src/game/rules/RulesConfig.ts`.
  - **Files:** create `src/game/rules/InsuranceRules.ts` and `src/game/rules/__tests__/InsuranceRules.test.ts`; edit `src/game/actions/PlayerActions.ts`.
  - **Spec:** Follow "Recipe: a new pure rule" (`D1`, `D2`). Export pure functions:
    - `isInsuranceEligible(params: { playerHandCount: number; activeHandIndex: number; activeHandCards: readonly Card[]; dealerHand: readonly Card[]; offerAlreadyResolved: boolean }): boolean` — returns true iff `!offerAlreadyResolved`, `playerHandCount === 1`, `activeHandIndex === 0`, `activeHandCards.length === 2`, `!HandEvaluator.isBlackjack([...activeHandCards])`, `dealerHand.length === 2`, and the face-up dealer card (`dealerHand.find(c => c.isFaceUp())`) has `Rank.Ace`.
    - `calculateInsuranceCost(handBet: number, config: RulesConfig = DEFAULT_RULES_CONFIG): number` — returns `handBet * config.INSURANCE_BET_RATIO`.
    - Adopt both functions in `PlayerActions.openInsuranceOfferIfEligible` and `PlayerActions.playerTakeInsurance`, deleting the inline condition and inline ratio multiplication.
  - **Tests:** Cover dealer Ace upcard vs non-Ace upcard, face-down Ace hole card (ineligible), player natural 21 (ineligible), >1 hand after split (ineligible), 3-card hand (ineligible), already-resolved offer (ineligible), and custom `INSURANCE_BET_RATIO` override.
  - **Done when:** All gates pass in `DamnSimple-Blackjack/`, existing `Insurance.test.ts` passes unchanged, and `PlayerActions.ts` has no duplicated insurance eligibility check.

- [ ] **MP2. Extract pure hand outcome evaluation rule. [junior] [agent]**
  Depends on: none. Read: `CONTEXT.md` section 4, `src/game/rules/Payouts.ts`, `src/game/actions/RoundSettlement.ts`, `src/game/actions/DealingSequencer.ts`.
  - **Files:** create `src/game/rules/HandOutcome.ts` and `src/game/rules/__tests__/HandOutcome.test.ts`; edit `src/game/actions/RoundSettlement.ts` and `src/game/actions/DealingSequencer.ts`.
  - **Spec:** Follow "Recipe: a new pure rule" (`D1`, `D2`). Export:
    - `interface SettledHandOutcome { result: GameResult; payout: number }`
    - `evaluateHandOutcome(hand: HandForPayout, dealerScore: number, dealerHasBlackjack: boolean, config: RulesConfig = DEFAULT_RULES_CONFIG): SettledHandOutcome` — computes both the `GameResult` (`PlayerBlackjack`, `PlayerWins`, `DealerWins`, `Push`) and total `payout` via `Payouts.calculatePayout`. Rules: natural blackjack (`hand.isBlackjack && !hand.isSplitAces && HandEvaluator.isBlackjack(hand.cards)`) -> `Push` if `dealerHasBlackjack` else `PlayerBlackjack`; player bust (`> 21`) -> `DealerWins` (even if dealer also busted); `dealerHasBlackjack` -> `DealerWins`; `dealerScore > 21` -> `PlayerWins`; compare scores -> `PlayerWins` / `DealerWins` / `Push`.
    - `summarizeRoundResult(results: readonly GameResult[]): GameResult` — returns `PlayerWins` if any hand is `PlayerWins` or `PlayerBlackjack`, else `Push` if any hand is `Push`, else `DealerWins`.
    - Adopt `evaluateHandOutcome` and `summarizeRoundResult` in `RoundSettlement.settleDealerBust`, `RoundSettlement.determineWinnerForAllHands`, `RoundSettlement.finishRound`, and `DealingSequencer.checkInitialBlackjack`.
  - **Tests:** Table-driven tests covering every outcome (natural win 3:2, natural push vs dealer natural, player bust vs dealer bust stays `DealerWins`, split-aces 21 pays 1:1 with `PlayerWins`, dealer blackjack beats non-natural 21, dealer bust beats standing non-bust hand, score comparisons, and `summarizeRoundResult` combinations).
  - **Done when:** All gates pass, existing round/payout/house-rules tests pass unchanged, and no inline outcome comparison remains in `RoundSettlement.ts` or `DealingSequencer.ts`.

- [ ] **MP3. Add exact integer half-chip money utilities and whole-chip betting helper. [intern] [agent]**
  Depends on: none. Read: `MULTIPLAYER.md` ("Keeping the game and the chips consistent"), `src/ui/BetChips.ts`, `src/game/rules/Payouts.ts`.
  - **Files:** create `src/multiplayer/Chips.ts` and `src/multiplayer/__tests__/Chips.test.ts`; edit `src/ui/BetChips.ts` and `src/ui/__tests__/BetChips.test.ts`.
  - **Spec:** Online bets are whole integer chips (`>= 0`, `Number.isSafeInteger`), while balances and ledger amounts are stored as exact integer **half-chips** (`HALF_CHIPS_PER_CHIP = 2`, so `$10.50` = `21` half-chips) to avoid floating-point drift on 3:2 natural payouts and 0.5x insurance stakes.
    - In `src/multiplayer/Chips.ts`, export:
      - `HALF_CHIPS_PER_CHIP = 2`
      - `chipsToHalfChips(wholeChips: number): number` (asserts non-negative safe integer)
      - `halfChipsToChips(halfChips: number): number` (`halfChips / 2`)
      - `maxWholeChipBet(balanceHalfChips: number): number` (`Math.floor(balanceHalfChips / 2)`, guaranteed integer `>= 0`)
      - `calculateInsuranceHalfChips(betChips: number, config?: RulesConfig): number` (exact integer half-chips; e.g. 15 chips at 0.5 -> 15 half-chips = 7.5 chips)
      - `calculateHandPayoutHalfChips(betChips: number, outcome: { result: GameResult; isNaturalBlackjack: boolean; isSplitAces: boolean }, config?: RulesConfig): number` (exact integer half-chips matching `Payouts.calculatePayout` × 2; throws if result is not an exact integer half-chip)
      - `calculateInsurancePayoutHalfChips(insuranceHalfChips: number, dealerHasBlackjack: boolean, config?: RulesConfig): number`
      - `formatHalfChips(halfChips: number, currencySign: string): string` (whole chip amounts omit decimals, e.g. `$25`; odd half-chips show `.50`, e.g. `$25.50`).
    - In `src/ui/BetChips.ts`, add `addWholeChip(bet: number, value: number, funds: number): number` which caps at `Math.floor(funds)` so an online all-in with a `.5` fractional balance leaves the half-chip untouched instead of proposing an illegal fractional bet; keep existing `addChip` unchanged for solo compatibility.
  - **Tests:** Test odd bets (`15`, `25`, `11`) with 3:2 natural payouts and 0.5x insurance, fractional all-in capping (`funds = 12.5`, `bet = 10`, add `5` -> `12`), formatting whole vs half amounts, and rejecting negative/non-integer whole-chip inputs.
  - **Done when:** All gates pass and `Chips.test.ts` + `BetChips.test.ts` cover every edge case.

- [ ] **MP4. Build capacity-checked, RNG-injectable, serializable `ServerShoe`. [junior] [agent]**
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

- [ ] **MP5. Define multiplayer wire protocol, opaque card DTOs, validators, and boundary test. [junior] [agent]**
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

### Stage 1 & 2. Pure headless multi-seat table engine (simulated clock, zero I/O)

- [ ] **MP6. Define authoritative multi-seat table types, config, and clock interface. [intern] [agent]**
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

- [ ] **MP7. Build `TableViewBuilder` (public projection & anti-leak redaction). [junior] [agent]**
  Depends on: `MP6`. Read: `MULTIPLAYER.md` ("Send a limited view back", "Correctness test"), `src/multiplayer/Protocol.ts`, `src/multiplayer/TableTypes.ts`.
  - **Files:** create `src/multiplayer/TableViewBuilder.ts` and `src/multiplayer/__tests__/TableViewBuilder.test.ts`.
  - **Spec:** Export pure projection functions:
    - `buildPublicSnapshot(table: TableRecord, nowMs: number): PublicTableSnapshot` — converts every dealer card with `!card.faceUp` to `{ kind: "hidden", id: card.id }` (ensuring `card.id` is opaque, e.g. `c-1`, never containing suit/rank), computes `dealer.visibleScore` / `visibleIsSoft` strictly from face-up cards (`HandEvaluator.calculateScore`), labels seats `"Seat 1"`..`"Seat N"` (`Q23`), and NEVER includes shoe contents, `guestId`, `connectionId`, or hidden card values.
    - `buildPrivatePlayerState(table: TableRecord, guestId: string, balanceHalfChips: number, meta: { hasRecoveryCode: boolean; resetCooldownEndsAtMs: number | null }, nowMs: number): PrivatePlayerState` — computes exact `legalActions` for the seat owner using `SplitRules`, `InsuranceRules`, `Chips.maxWholeChipBet`, and current phase/acting seat. Sets `leaveRequiresWarning = true` whenever the seat has a live wager in the current round. Sets `canResetChips = balanceHalfChips < table.config.minBetChips * 2 && !hasLiveWager && (resetCooldownEndsAtMs === null || nowMs >= resetCooldownEndsAtMs)`.
  - **Tests:** Construct two `TableRecord`s identical except dealer hole card is `King of Spades` (making dealer natural) vs `Four of Clubs` (no dealer natural), and assert `JSON.stringify(buildPublicSnapshot(...))` and `JSON.stringify(buildPrivatePlayerState(...))` for every seat are **byte-for-byte identical** before reveal; assert serialized snapshot contains no shoe cards or suit/rank strings of hidden cards; verify every `legalActions` flag across all phases.
  - **Done when:** All gates pass and zero-leak assertions succeed.

- [ ] **MP8. Build `TableEngine` seat lifecycle, betting window, and idle/empty timers. [senior] [agent]**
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

- [ ] **MP9. Build `TableRoundFlow` dealing, shared insurance, turns, splits, and settlement. [senior] [agent]**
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

- [ ] **MP10. Build `TableSerializer` for full private table state round-trips. [junior] [agent]**
  Depends on: `MP9`. Read: `MULTIPLAYER.md` ("Save before acknowledging"), `src/multiplayer/TableTypes.ts`, `src/multiplayer/ServerShoe.ts`.
  - **Files:** create `src/multiplayer/TableSerializer.ts` and `src/multiplayer/__tests__/TableSerializer.test.ts`.
  - **Spec:** Export `SERIALIZED_TABLE_VERSION = 1`, `serializeTable(table: TableRecord): string`, and `deserializeTable(json: string, randomInt: RandomIntFn): TableRecord`.
    - Preserves: `tableId`, `config`, `seq`, `phase`, `roundId`, `roundNumber`, `phaseDeadlineMs`, `emptyCloseTimerId`, `emptyCloseDeadlineMs`, `shoe.serialize()`, `dealerCards` (including exact face-down hole card suit/rank/id), `seats` (all reservations, statuses, bets, hands, insurance decisions, `betDecisionId`, `missedBetWindows`, `lastBetChips`), `actingSeatIndex`, `actingHandId`, and sequence counters.
    - Rejects unknown schema versions or corrupt payloads with a descriptive error.
    - Add helper `prepareRestoredTableForReconnect(table: TableRecord, restartNowMs: number): void` that marks all previously `occupied` seats as `disconnected` with `disconnectedAtMs = restartNowMs` and extends any active `phaseDeadlineMs` by at least `config.disconnectGraceMs` so players get a clean reconnect window after a server restart.
  - **Tests:** Round-trip a table mid-`Betting`, mid-`Insurance`, mid-`PlayerTurns` (with splits), and in `Settlement`; verify continuing play on the deserialized table draws the exact same cards and produces the exact same payouts as the uninterrupted table; verify `prepareRestoredTableForReconnect` grants reconnect grace without losing wagers or cards.
  - **Done when:** All gates pass and round-trip fidelity is 100% tested.

- [ ] **MP11. Build site-wide `SeatRegistry` (multi-table routing, capacity limit, second-tab takeover). [junior] [agent]**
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

- [ ] **MP12. Implement the `MULTIPLAYER.md` end-to-end correctness and zero-leak test suite. [junior] [agent]**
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

### Stage 3. Self-hosted Node 24 multiplayer service & SQLite persistence (`server/`)

- [ ] **MP13. Scaffold the sibling `server/` Node 24 TypeScript package. [junior] [agent]**
  Depends on: `MP5`. Read: `ROADMAP.md` D14 & Q18–Q19, `DamnSimple-Blackjack/package.json`, `DamnSimple-Blackjack/tsconfig.json`, `DamnSimple-Blackjack/eslint.config.js`.
  - **Files:** create `server/package.json`, `server/tsconfig.json`, `server/tsconfig.jest.json`, `server/jest.config.js`, `server/eslint.config.js`, `server/.prettierrc.json`, `server/src/config.ts`, `server/src/RedactedLogger.ts`, and `server/src/__tests__/ConfigAndLogger.test.ts`.
  - **Spec:**
    - `server/package.json`: `"engines": { "node": ">=22.15.0" }`, runtime dependencies `ws` and `better-sqlite3`, devDependencies `typescript`, `@types/node`, `@types/ws`, `@types/better-sqlite3`, `jest`, `ts-jest`, `@types/jest`, `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-config-prettier`, `prettier`. Scripts matching client conventions: `build`, `start`, `typecheck`, `test`, `lint`, `format:check`.
    - `server/tsconfig.json`: `strict: true`, `noUnusedLocals: true`, `noImplicitOverride: true`, `exactOptionalPropertyTypes: true`, `target: "ES2022"`, `module: "CommonJS"`, `outDir: "./dist"`, referencing shared pure modules from `../DamnSimple-Blackjack/src/multiplayer/` and `../DamnSimple-Blackjack/src/game/rules/` (never importing Babylon/UI/DOM).
    - `server/src/config.ts`: loads and validates env vars (`PORT` default `3001`, `HOST` default `127.0.0.1`, `DB_PATH` default `./data/dsb-multiplayer.sqlite`, `ALLOWED_ORIGINS` comma-separated allowlist required in production, `COOKIE_SECURE` default `true` when `NODE_ENV=production`, `MAX_TABLES` default `50`, `MAX_SEATS` default `7` allowing `6` or `7`, `SESSION_TTL_DAYS` default `30`, `LOG_LEVEL`).
    - `server/src/RedactedLogger.ts`: structured JSON/console logger that scrubs any keys matching `cookie`, `token`, `recoveryCode`, `codeHash`, `session`, `holeCard`, or `shoe` from logged metadata objects before output.
  - **Tests:** Verify config defaults/validation errors, `RedactedLogger` replaces sensitive keys with `"[REDACTED]"`, and `server/` can import `PROTOCOL_VERSION` from `../DamnSimple-Blackjack/src/multiplayer/Protocol`.
  - **Done when:** In `server/`, `npm ci`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build` all pass, and `DamnSimple-Blackjack/` build is unaffected.

- [ ] **MP14. Create SQLite database layer and schema migrations. [junior] [agent]**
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

- [ ] **MP15. Implement `GuestRepository` (guests, sessions, hashed recovery codes, 5-min chip reset). [junior] [agent]**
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

- [ ] **MP16. Implement atomic `TablePersistence` (save-before-ack, unique settlement credits, crash restore). [senior] [agent]**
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

- [ ] **MP17. Build HTTP API server, OWASP session cookies, and rate limiter. [junior] [agent]**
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

- [ ] **MP18. Build single-writer `TableActor`, WebSocket gateway (`WsServer`), and server entry point. [senior] [agent]**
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

- [ ] **MP19. Add server end-to-end WebSocket, restart-recovery, and OWASP security tests. [senior] [agent]**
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

### Stage 4A. 3D card refactor & early 7-seat layout prototype (First Decision Point!)

*(Unblocked immediately: `X1` + `MP20`–`MP23` can run in parallel with Stages 0–3 so the landscape-phone 7-seat vs 6-seat prototype is tested before polishing the full client network UI.)*

- [ ] **MP20. Add opaque back-only card mesh support to `CardMeshFactory`. [junior] [agent]**
  Depends on: `X1`. Read: `MULTIPLAYER.md` ("What DSB can reuse" Card row), `src/scenes/components/CardMeshFactory.ts` (created by `X1`), `src/scenes/components/CardBackTexture.ts`.
  - **Files:** edit `src/scenes/components/CardMeshFactory.ts` (and `src/scenes/components/CardTextureCache.ts` if needed); create `src/scenes/components/__tests__/CardMeshFactory.test.ts` (pure helper tests) or contract checks.
  - **Spec:** Online clients receive `{ kind: "hidden", id: string }` for the dealer's hole card with NO `Suit` or `Rank`.
    - Add `createHiddenCardMesh(opaqueId: string): Mesh` to `CardMeshFactory`: builds the same rounded/box card geometry using ONLY `cardBackMaterial` and `cardSideMaterial` (applying `cardBackMaterial` to both Z faces or leaving the face submesh on back material until reveal), never querying CardMeister SVG or storing a `Suit`/`Rank`.
    - Add `applyRevealedFaceToMesh(mesh: Mesh, suit: Suit, rank: Rank): Promise<void>` so when the server emits `dealer_hole_revealed`, the existing mesh upgrades its face submesh material in place and runs the normal flip animation cleanly.
    - Keep solo `createCardMesh(card: Card)` behavior 100% unchanged.
  - **Done when:** All client gates pass, hidden cards never touch CardMeister or require `Suit`/`Rank`, and solo play is unchanged.

- [ ] **MP21. Build pure `SeatArcLayout` math for local-anchored 7-seat (and 6-seat) tables. [junior] [agent]**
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

- [ ] **MP22. Build `MultiSeatCardVisualizer` with staggered deals, catch-up skip, and split inspection. [senior]**
  Depends on: `X1`, `MP20`, `MP21`. Read: `MULTIPLAYER.md` ("Seven seats need a layout and pacing test"), `src/scenes/components/CardAnimator.ts` (from `X1`), `src/scenes/components/SeatArcLayout.ts`, `src/scenes/components/FeltTexture.ts`.
  - **Files:** create `src/scenes/components/MultiSeatCardVisualizer.ts`; edit `src/scenes/components/FeltTexture.ts` (accept optional `spotCount = SPOT_COUNT` in `createFeltTexture` / `paintSpots` so 6-seat fallback paints 6 spots cleanly).
  - **Spec:**
    - Consumes `PublicTableSnapshot` (full reconcile / snap-to-pose on join, reconnect, `seq` gap, or returning from a background tab via `document.visibilityState`) and ordered `TableEvent`s (local non-blocking animations!).
    - Staggered deal pacing: when multiple `card_dealt` events arrive during an opening deal, start each flying card at `DEAL_CADENCE_MS = 120` ms intervals using `sampleDealMotion` so a 16-card 7-seat deal completes in ~2.3 seconds instead of 8.3 seconds.
    - Catch-up skip: if a new phase/turn starts or queued animations exceed a short lag threshold (e.g., `> 600 ms` behind server clock or tab was hidden), immediately snap older animations to their final poses so a slow device or background tab NEVER delays play.
    - Uses `CardMeshFactory.createHiddenCardMesh` for `{ kind: "hidden" }` dealer cards and `applyRevealedFaceToMesh` + flip animation on `dealer_hole_revealed`.
    - Tracks disposable materials cleanly (no leak across rounds or quality changes, honoring `U14`).
    - Supports expanding a neighbor seat's split hands on pointer tap/click (e.g., exposing `toggleExpandedNeighborSeat(seatIndex: number | null)` or mesh picking) so all hands of a split neighbor can be inspected on demand.
  - **Done when:** All client gates pass and **[needs human]** visual verification is recorded via `MP23`.

- [ ] **MP23. Build scripted 7-seat / 6-seat layout prototype harness (First Decision Point). [junior]**
  Depends on: `MP22`. Read: `MULTIPLAYER.md` ("First decision point", "Seven seats need a layout and pacing test"), `ROADMAP.md` Q23 & Q25.
  - **Files:** create `src/debug/MultiSeatPreview.ts`; edit `src/debug/DebugManager.ts` (add `previewMultiSeatTable(seatCount?: 6 | 7)` dev command and `help()` entry) and `src/scenes/GameScene.ts` (support dev-only `?previewSeats=7` or `?previewSeats=6` query param when `NODE_ENV !== "production"`).
  - **Spec:** Builds a deterministic scripted `PublicTableSnapshot` + staggered deal playback showing:
    - All 7 (or 6) seats occupied, labeled `"Seat 1"`–`"Seat 7"` with `"You"` on the bottom-center local seat.
    - Local player holding 2–4 split hands alongside the active betting panel toggle, neighbor seats holding 2–3 fanned cards (plus one neighbor with split hands), per-seat total/bet badges, active-turn seat highlight, and a dealer Ace + hidden hole card.
    - Logs measured staggered deal duration and FPS sample in console.
  - **Done when:** **[needs human]** tested on a real landscape phone (e.g., 844×390 or equivalent) and desktop at both 7 seats and 6 seats, checking card legibility, local split hands, active-seat highlight, neighbor spacing, and betting panel clearance; record result in `TASKS.md` section V and record the 7-vs-6 decision in `ROADMAP.md` open question 25.

### Stage 4B. Client networking, mode-agnostic UI & full browser integration

- [ ] **MP24. Add client multiplayer config discovery, dev proxy, and service worker bypass. [intern] [agent]**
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

- [ ] **MP25. Define mode-agnostic `TableSession` interface and `SoloTableSession` adapter. [senior] [agent]**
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

- [ ] **MP26. Build browser `OnlineClient` and `OnlineTableSession`. [senior] [agent]**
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

- [ ] **MP27. Wire mode selection and persistent `OnlineClient` above `GameScene` in `src/index.ts`. [junior]**
  Depends on: `MP22`, `MP25`, `MP26`. Read: `MULTIPLAYER.md` ("What DSB can reuse" GameScene row), `CONTEXT.md` section 5 ("Boot and scene switching"), `src/index.ts`, `src/scenes/GameScene.ts`.
  - **Files:** edit `src/index.ts` and `src/scenes/GameScene.ts`; create `src/scenes/components/OnlineGameController.ts`.
  - **Spec:**
    - In `src/index.ts` (`Game`), hold `activeMode: "solo" | "online" = "solo"` and `onlineClient: OnlineClient | null = null` **above `GameScene`**.
    - Opening `SettingsScene` disposes `GameScene` as today, while keeping `this.onlineClient` connected in `Game`! Returning from `SettingsScene` constructs a fresh `GameScene` attached to the existing `OnlineTableSession`, which immediately redraws the latest server snapshot on `scene.executeWhenReady` with zero dropped connection.
    - Add `switchMode("solo" | "online")` on `Game`: switching to `"online"` lazily creates/connects `OnlineClient` and recreates `GameScene` in online mode; leaving online mode cleanly calls `onlineClient.disconnect()` and returns to `"solo"` with local solo saves untouched.
    - In `GameScene.ts`: accept `session: TableSession` + optional `onlineClient` + `onJoinOnline` / `onReturnToSolo` callbacks. When `session.mode === "solo"`, instantiate `CardVisualizer` + `GameController` (unchanged!). When `session.mode === "online"`, instantiate `MultiSeatCardVisualizer` + `OnlineGameController` (which subscribes to `OnlineClient` snapshots/events, drives `MultiSeatCardVisualizer`, and refreshes `GameUI` + countdown tick).
    - Do NOT mount `DebugManager` in online mode (keeps solo debug commands completely separate from online tables, per `MULTIPLAYER.md`).
  - **Done when:** All client gates pass and **[needs human]** verified in browser: opening Settings mid-online-hand and clicking Back to Game keeps the WebSocket open and redraws the live table; solo mode & solo reload restoration are unchanged.

- [ ] **MP28. Add online entry, seat HUD, countdowns, Pass/Same Bet, and status banners to `GameUI`. [junior]**
  Depends on: `MP25`, `MP26`, `MP27`. Read: `MULTIPLAYER.md` ("What the website owner runs", "How an open table would play"), `ROADMAP.md` Q20, Q23, Q24, `src/ui/NavigationUI.ts`, `src/ui/BettingUI.ts`, `src/ui/StatusUI.ts`, `src/ui/GameActionUI.ts`.
  - **Files:** edit `src/ui/NavigationUI.ts`, `src/ui/BettingUI.ts`, `src/ui/StatusUI.ts`, `src/ui/GameActionUI.ts`, `src/ui/GameUI.ts`; create `src/ui/SeatHudUI.ts` (keeps `StatusUI` well under 800 lines!).
  - **Spec:**
    - `NavigationUI`: when `getMultiplayerServiceUrl()` is non-null and in `solo` `Initial` state, show **Join an open table** button beside **Sit Down** (solo). When `getMultiplayerServiceUrl()` is `null`, hide it completely.
    - `BettingUI`: when `session.isWholeChipBettingOnly()` is true, use `addWholeChip` so fractional `.5` balances cannot create invalid bets; show a **Pass** button and a **Same Bet** shortcut (when `lastBet` is affordable) during the online `Betting` window; show the live betting countdown (`15s`); when broke (`canResetOnlineChips` or balance `< MIN_BET` online), show **Reset Chips** button (or remaining cooldown text if within the 5-minute cooldown) separate from solo's Settings message.
    - `SeatHudUI` (rendered in online mode only): draws compact per-seat badges anchored to `SeatArcLayout` screen projections showing `"Seat 1"`–`"Seat 7"` (with `"You"` badge on local seat), current bet, visible hand total, status pill (`Betting`, `Acting`, `Stood`, `Bust`, `Blackjack`, `Away`, `Disconnected`), and a clear glowing highlight on the acting seat.
    - `StatusUI`: in online mode, show live countdown timer during `Betting` / `Insurance` / `PlayerTurns`, show `"Waiting for Seat N..."` when another seat acts, `"Watching until next round"` when seated mid-round, and non-blocking banner states for `Reconnecting...`, `Table Busy (try again or play Solo)`, `Update Required (reload app)`, `Session Moved to Another Tab`, and `Offline — Solo Play Available` (with one-click return to Solo).
    - `GameActionUI`: in online mode, allow Leave at any time — immediately when uncommitted, or via `ConfirmDialog` warning `"You have an active bet. Leaving will stand your remaining hands without refunding your bet."` when `leaveRequiresWarning` is true. Disable actions cleanly while a server request is in flight.
  - **Done when:** All client gates pass and **[needs human]** two-browser + landscape-phone playtest verifies Join, Bet/Pass/Same Bet, Hit/Stand/Double/Split, Insurance, countdowns, seat HUD, Leave warning, Reconnect banner, and Solo fallback when service is stopped.

- [ ] **MP29. Add Online Guest Recovery UI in `SettingsScene` and isolate solo Reset Funds. [junior]**
  Depends on: `MP26`, `MP27`. Read: `MULTIPLAYER.md` ("Returning guests"), `ROADMAP.md` D17, `src/scenes/SettingsScene.ts`, `src/ui/factories/DialogFactory.ts`.
  - **Files:** edit `src/scenes/SettingsScene.ts`, `src/index.ts`; create `src/ui/factories/RecoveryDialog.ts` (styled with `DialogStyles.ts` & `Theme.ts`).
  - **Spec:**
    - Pass active mode (`"solo" | "online"`) and optional online recovery handlers (`onGenerateRecoveryCode`, `onRedeemRecoveryCode`) into `SettingsScene`.
    - In `solo` mode: keep existing **Reset Funds** button unchanged (affecting only local solo `GameStorage`).
    - In `online` mode: hide solo **Reset Funds** (so players never confuse local solo funds with online chips) and show an **Online Guest Recovery** section with two buttons:
      1. **Get Recovery Code**: calls `onGenerateRecoveryCode()`, opens `RecoveryDialog` displaying the one-time code in monospace with a **Copy** button and explicit warning: `"Save this code privately. Anyone with this code can claim your online chip balance. It will not be shown again."`
      2. **Redeem Recovery Code**: opens `RecoveryDialog` input prompt; submits to `onRedeemRecoveryCode(code)`, shows clear error feedback on invalid/rate-limited code, and on success displays the newly rotated recovery code once while refreshing the restored online balance.
  - **Done when:** All client gates pass and **[needs human]** tested across two clean browser profiles: generating a code in Profile A and redeeming it in Profile B transfers the exact online chip balance, invalidates Profile A's session, and leaves solo saves untouched.

### Stage 5. Security, CI, container packaging, backups, load testing & hosting guide

- [ ] **MP30. Add `server/` CI job and browser bundle isolation check. [intern] [agent]**
  Depends on: `MP19`, `MP24`. Read: `.github/workflows/ci.yml`, `ENGINEERING.md` section 1, `MULTIPLAYER.md` ("What DSB can reuse").
  - **Files:** edit `.github/workflows/ci.yml`; create `DamnSimple-Blackjack/scripts/check-multiplayer-isolation.js` (or integrate into `scripts/check-bundle.js` if `G5` has landed).
  - **Spec:**
    - Add a `server-build-and-test` job to `.github/workflows/ci.yml` (working directory `server`, Node from `DamnSimple-Blackjack/.nvmrc`) running `npm ci`, `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`, and `npm run build`.
    - Add a browser bundle isolation check running after `npm run build` in `DamnSimple-Blackjack/` verifying `dist/bundle.js` does NOT contain `better-sqlite3`, `better_sqlite3.node`, `ws/lib/websocket-server`, or `server/src/`.
  - **Done when:** Both CI jobs pass locally and in GitHub Actions, and deliberately importing a `server/` module from `src/` fails the check.

- [ ] **MP31. Containerize the multiplayer service (`Dockerfile` and `docker-compose.example.yml`). [junior] [agent]**
  Depends on: `MP19`. Read: `MULTIPLAYER.md` ("What the website owner runs"), `server/package.json`.
  - **Files:** create `server/Dockerfile`, `server/.dockerignore`, and `server/docker-compose.example.yml`.
  - **Spec:**
    - Multi-stage `Dockerfile` (context at Git root so it can copy `DamnSimple-Blackjack/src/game/rules/`, `DamnSimple-Blackjack/src/game/Card.ts`, `DamnSimple-Blackjack/src/game/GameState.ts`, `DamnSimple-Blackjack/src/Constants.ts`, `DamnSimple-Blackjack/src/utils/Logger.ts`, `DamnSimple-Blackjack/src/multiplayer/`, and `server/`):
      - Builder stage: `node:24-slim` (with build tools for `better-sqlite3`), runs `npm ci` + `npm run build`, prunes devDependencies.
      - Runtime stage: `node:24-slim`, non-root `node` user, `ENV NODE_ENV=production PORT=3001 HOST=0.0.0.0 DB_PATH=/data/dsb-multiplayer.sqlite`, `VOLUME /data`, `EXPOSE 3001`, `HEALTHCHECK` calling `http://127.0.0.1:3001/healthz`.
    - `docker-compose.example.yml`: mounts host volume `./data:/data`, sets `ALLOWED_ORIGINS`, `COOKIE_SECURE=true`, `MAX_TABLES=50`, `restart: unless-stopped`, with inline comments showing Nginx/Caddy HTTPS + WSS reverse-proxy headers (`Upgrade`, `Connection`, `Origin`, `Host`).
  - **Done when:** `docker build -f server/Dockerfile .` succeeds (or verified on host with Docker) and container starts cleanly and reports healthy on `/healthz`.

- [ ] **MP32. Add safe SQLite online backup script and restore verification test. [intern] [agent]**
  Depends on: `MP16`. Read: `MULTIPLAYER.md` ("What the website owner runs").
  - **Files:** create `server/scripts/backup-db.ts` and `server/src/__tests__/BackupRestore.test.ts`; edit `server/package.json` (add `"backup"` script).
  - **Spec:**
    - `backup-db.ts`: accepts `--db <sourcePath>` (default `process.env.DB_PATH`) and `--out <destPath>`; uses `better-sqlite3`'s native online `.backup(destPath)` API (safe while WAL server is live — never copies raw `.sqlite`/`.wal` files directly!). Verifies `PRAGMA integrity_check` on the backup file before exiting `0`.
    - `BackupRestore.test.ts`: writes guests, sessions, recovery codes, ledger entries, and a live mid-round table to a temp WAL database, runs the backup helper while the DB connection stays open and active, opens the backup file in a fresh `Database` + `TablePersistence` + `GuestRepository`, and asserts `integrity_check === "ok"` and 100% identical balances and deserialized table state/shoe.
  - **Done when:** All server gates pass and `BackupRestore.test.ts` proves zero-loss online backup and restore.

- [ ] **MP33. Build multiplayer load-test and capacity measurement harness. [junior] [agent]**
  Depends on: `MP19`. Read: `MULTIPLAYER.md` ("Hosting test").
  - **Files:** create `server/scripts/load-test.ts` and edit `server/package.json` (add `"load-test"` script).
  - **Spec:** Configurable CLI script (`--clients 35 --rounds 5 --max-tables 10 --disconnect-rate 0.15`) that starts an in-process or target server and drives automated WebSocket bot clients in waves (joining, betting, hitting/standing/doubling/splitting, occasional disconnects + reconnects, and leaving):
    - Measures and outputs a JSON + table summary: 50th/95th/99th percentile action ack latency, SQLite transaction write duration, peak RSS memory & estimated MB per active table, total tables opened, `TABLE_BUSY` rejection check when exceeding `max-tables`, and confirms active table count returns cleanly to `0` after the empty-table timer expires.
    - Exits non-zero if any balance invariant fails (total chips conserved against payouts) or any unhandled server error occurs.
  - **Done when:** `npm run load-test` in `server/` completes cleanly locally with 35+ concurrent clients, zero balance drift, and clean return to 0 tables.

- [ ] **MP34. Write self-hosting guide (`docs/HOSTING.md`) and update project docs & manual matrix. [intern]**
  Depends on: `MP28`, `MP29`, `MP31`, `MP32`, `MP33`. Read: `ENGINEERING.md` section 7, `MULTIPLAYER.md`, `docs/CONTEXT.md`, `docs/TOOLS.md`, `readme.md`.
  - **Files:** create `docs/HOSTING.md`; edit `docs/CONTEXT.md`, `docs/TOOLS.md`, `docs/ENGINEERING.md` (add `docs/HOSTING.md` to doc index), `docs/TASKS.md`, `readme.md`.
  - **Spec:**
    - `docs/HOSTING.md`: step-by-step operator guide covering single-container Docker deployment, setting `<meta name="dsb-multiplayer-url">` on the static site, reverse-proxy HTTPS + WSS configuration (Nginx & Caddy examples) for host-only `SameSite=Strict` cookies, environment variables (`ALLOWED_ORIGINS`, `MAX_TABLES`, `MAX_SEATS`, `DB_PATH`), safe online backup & restore procedure (`MP32`), upgrade procedure (protocol version mismatch behavior), OWASP security checklist, and capacity sizing with `MP33`.
    - Update `docs/CONTEXT.md` (remove "multiplayer" from non-goals, document optional multiplayer architecture alongside solo), `docs/TOOLS.md` (add local dev commands for running client + `server/` together), and `readme.md` (document optional open tables & recovery codes).
  - **Done when:** Every link resolves, no code lists are duplicated in prose (`ENGINEERING.md` section 7), and a fresh operator can follow `docs/HOSTING.md` end-to-end.

## X. After v1.0 (ROADMAP M9, M10)

Not part of the release. Do not start these before `G10` unless the maintainer asks — **exception:** `X1` is unblocked immediately as a prerequisite for `MP20`–`MP22` (`ROADMAP.md` Q22).

- [ ] **X1. Split `CardVisualizer`. [senior] [agent]**
  At ~1,500 lines it is past the 1,000-line finish line of M5, and both M9 and M11 (`MP20`–`MP22`) build on it.
  Split along its seams into focused modules in `src/scenes/components/`:
  - `CardTextureCache.ts` (CardMeister off-screen SVG container, `svgTextureCache`, `cardFaceMaterials`, quality-level disposal/reload)
  - `CardMeshFactory.ts` (card box geometry, face/back/side submeshes, dimmed/busted materials, `createCardMesh`)
  - `CardLayout.ts` (solo dealer, active player, and waiting split-hand target poses)
  - `CardAnimator.ts` (deal arc animation via `sampleDealMotion`, flip animation, rearrange animation, `activeAnimations` tracking)
  - `CardVisualizer.ts` (thin coordinator preserving the exact existing public API for `GameScene`, `GameController`, and `DebugManager`).
  No behavior change; split cleanly across commits or one logical refactor commit.
  - Done when: each file is under 800 lines, all client gates pass, and solo gameplay/splits/flips work identically.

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

Use a disposable profile for [forced scenarios](TOOLS.md#2-browser-diagnostics).
Record the date, browser, device, viewport and result for the part you checked.
Retain earlier evidence when a later run covers a different device or behavior.
Link failures to their task or add a [finding](#found-while-working).
G9 covers the release pass on real hardware.

**2026-12-17 · Headless Edge with SwiftShader, 1440 × 810**

- The [bet panel](media/betting.png), [pair of eights](media/table.png),
  [split layout](media/split.png) and [Settings](media/settings.png)
  rendered at normal UI scale. For these screenshots the shoe was arranged
  so the first split hand showed 18 and the second waited with one eight.
- In separate runs, the [debug recipe](TOOLS.md#2-browser-diagnostics)
  produced a splittable pair of eights and a pair of Aces. Each split Ace
  received one two. This does not exercise a 21 payout.
- The [production build](TOOLS.md#5-checking-the-production-bundle) loaded
  from a static server. With the browser offline it reloaded and a round
  reached `GameOver`. The bundle measured 11,884,793 bytes and still
  exposed `window.debug` (L11). Touch and real GPU timing remain open.

**2026-12-17 · Googie table, headless Edge with SwiftShader**

- At 1440 × 810, 1024 × 768 and 844 × 390 the felt print, armrest, chip
  rack, discard holder and carpet rendered, and the status sign sat between
  the legend and the insurance line. Four split hands stayed on the felt.
- At X-Large UI scale, Settings, the Reset Funds confirmation, the bet panel
  and a split hand were unclipped.
- A production build's service worker activated and cached both new fonts.
  A fresh headless profile sometimes fails every request after `bundle.js`
  on its first navigation, so a font warning there is not the game's fault;
  reload once.

| Area | What to check | How | Status |
|------|---------------|-----|--------|
| Split 8-8 | Both hands animate fully before the next hand activates and the active hand is correct | [Set a pair of eights](TOOLS.md#2-browser-diagnostics), split and play both hands | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Split A-A | Each Ace gets exactly one card and auto-stands. A winning 21 pays 1:1 | [Set a pair of Aces](TOOLS.md#2-browser-diagnostics), then split | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Four hands | All four hands remain visible through settlement, with no missing or duplicate cards | In a scratch profile, run `window.debug.debugStartSplitHand()`, press E three times, then S on each hand | Headless Edge 2026-12-17 drew each card while waiting, active and settled. **[needs human]** Check spacing, visibility and timing on real hardware. |
| Double after split | A split hand can double under the confirmed rule; the stake and payout are correct | Split, then Double | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Insurance take | Offer appears only on a dealer Ace; taking deducts half the bet; a dealer blackjack pays 2:1 | `debug.debugStartInsuranceHand()`, take | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Insurance decline | Declining closes the offer for the round and does not move funds | Same scenario, decline | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Insurance forfeit | Dealer has no blackjack; the stake is lost and the loss is surfaced | Same scenario, dealer non-blackjack | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Insurance implicit close | Hit/Stand/Double/Split closes the offer; it does not reappear | Dealer Ace, then act | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Save/reload mid-hand | Funds, hands, dealer, active hand, and insurance state restore; no cards duplicate | Play, reload, continue | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Save/reload during the initial deal | No stale cards from the previous round; the game does not get stuck in `Dealing` | Start a hand, reload while the four cards deal | Headless pass 2026-11-01 after `L2`: a real reload mid-deal and a stuck save both reach `PlayerTurn` with the stake charged once; timing still needs eyes |
| Save/reload during a double or split deal | Funds and stakes are conserved; cards are restored once and the round remains playable | Hit, double, split (including Aces), or stand into the next hand or dealer draw, then reload during the animation | Model-level Jest pass 2026-12-17. **[needs human]** Confirm a stand stays final, each card renders once and the expected controls appear. |
| Save/reload mid-offer | "Declined" does not become "never offered" after reload | Reload after declining insurance | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Settings during play (L1) | Settings dims and ignores clicks during the initial deal, a hit and the dealer's turn. It opens when betting, waiting for a player action or after settlement. | Try the cog as cards move and after they land. | Headless Edge with SwiftShader, 1440 × 810, 2026-12-17 passed all six states and a move starting between press and release. **[needs human]** Check timing and touch on real hardware. |
| Settings round trip | Quality and UI scale survive leaving and returning to the table | Change both, leave, return | Not recorded |
| Reset Funds (L4) | Cancel preserves the balance. Confirm restores the starting balance without disturbing the hand. | Try Settings at zero chips and on an idle player turn, then return and reload. | Headless Edge with SwiftShader, 1440 × 810, 2026-12-17 passed both cases. **[needs human]** Check the dialog and balance on a touch device. |
| Production bundle | `dist/` runs from a static server; no debug console noise; size is reasonable | `npm run build`, serve `dist/` | **FAIL 2026-11-01:** debug output at boot |
| Action buttons during deal (B1) | Clicking Hit repeatedly while a deal animates does not queue extra hits | Start a hand, click Hit during card deal animation | Headless pass 2026-11-01 with the W key; pointer clicks not tried |
| Round settlement outcomes (R4) | One full round at each outcome (3:2 natural, win, loss, push, dealer bust, both blackjack) pays accurately | Play or force each outcome and verify funds delta | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Standalone & touch viewport (P3) | Long-press/pinch on mobile or touch screens does not select text or zoom the page | Open on mobile/touch device or DevTools touch emulation, long-press and pinch | Not recorded |
| Offline Service Worker (P2) | Reload and play offline after the first load | [Serve a production build](TOOLS.md#5-checking-the-production-bundle) | Headless passes on 2026-11-01 and 2026-12-17 |
| Bet chips | A click or tap adds a chip; a right-click or a long press takes one off without opening a menu or adding it back; Clear empties the bet; Confirm waits for the minimum | Betting panel, with a mouse and on a touch phone, at each UI scale | Headless pass 2026-11-16 at the default scale: values and enabled states only |
| Dialog theme | Settings, the reset-funds confirmation, the bet panel, and the debug windows are readable, unclipped, and consistent; Cancel, Escape, and a click outside all dismiss the confirmation | Settings at each UI scale, Reset Funds, `debug.setFunds()` | Headless pass 2026-11-14 at all four UI scales (1280x720) and at 844x390; real GPU and touch not tried |
| Deck stack | The deck sits fully on screen beside the dealer, reads as a stack of cards, and gets shorter as the shoe empties and taller after a reshuffle | Play several rounds, then `debug.forceReshuffle()` | Headless pass 2026-11-14 at 16:9 and 844x390. Headless 2026-12-17 at 1024 × 768: the wider camera keeps the deck fully on screen |
| Deal animation | A card leaves the top of the deck face down, arcs over the table, turns over in the air, and lands square; the pace feels right and nothing flickers | Deal, hit, double, split, and a dealer draw | Headless pass 2026-11-14 in slow motion: path, turn, and final pose only; feel and frame rate need eyes |
| Googie UI & 1960s Vegas table | The script signs and Righteous captions are legible; the half-moon felt's legend reads unmirrored; the padded armrest, brass nails, chip rack, discard holder, carpet and lamp pool look right on a real GPU; the red card backs and the status sign on the felt stay clear of the cards at every UI scale | Open the table, bet panel, an active and a split hand, Settings, Reset Funds confirmation, and `debug.setFunds()` at all four UI scales (16:9, 4:3 and mobile landscape) | Headless Edge 2026-12-17 at Normal and X-Large, 16:9, 4:3 and 844 × 390. **[needs human]** Check colour, contrast, text crispness and the lamp's falloff on a real GPU and a phone |
| Multi-seat layout prototype (`MP23`) | All 7 (and fallback 6) occupied spots, local bottom-center large hand with 2–4 splits, neighbor compact cards/totals/bets, active-seat highlight, and betting panel stay readable and unclipped on a landscape phone | Run `?previewSeats=7` and `?previewSeats=6` (or `window.debug.previewMultiSeatTable(7)`) on desktop and a real landscape phone | Not recorded — First Decision Point (`ROADMAP.md` Q25) |
| Online Settings round trip (`MP27`) | Opening Settings mid-online-hand and returning keeps the WebSocket alive and redraws live table state without dropping the seat | Join an online table, open Settings during betting/turn, change UI scale or quality, click Back to Game | Not recorded |
| Online two-browser play & offline fallback (`MP28`) | Two browsers play full rounds (Bet, Pass, Same Bet, Hit, Stand, Double, Split, Insurance, Leave warning, reconnect banner); stopping the service leaves Solo playable offline; empty `<meta name="dsb-multiplayer-url">` hides Join with zero network requests | Run local `server/` + dev client in two browser profiles and a landscape phone; stop `server/` to verify Solo fallback | Not recorded |
| Online guest recovery (`MP29`) | Generating a recovery code in Browser A and redeeming it in Browser B transfers exact online balance, invalidates Browser A's session, rotates the code, and leaves solo saves untouched | Settings > Online Guest Recovery across two clean browser profiles | Not recorded |

## Found while working

Note anything out of scope here instead of fixing it in the current task.
Include the file or symbol, what you saw, and why it matters.

- `GameActionUI.setupKeyboardControls` returns early in `Betting` because
  `isGameBusy()` is true. The Leave button works there, but Q cannot reach
  the button. Include the keyboard path when checking U3.

Findings from the 2026-11-01 headless run and audit now have tasks in sections
L, G, U, and W. These remain outside the v1.0 blockers.

- `GameStorage` does not save the shoe, so a reload reshuffles a full shoe while
  the restored hands keep their cards. `Deck.reset` also rebuilds every card
  while a round is in progress, so the same physical card can appear twice. This
  is harmless with play money, but a card-counting feature would need it fixed.
- `insuranceResultMessage` is not saved, so the insurance result text disappears
  if a player reloads on the `GameOver` screen. The money is correct.
