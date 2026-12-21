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
(`ROADMAP.md` open question 17). **Debug Workbench & Multiplayer Admin (M12)**
in [section AD](#ad-debug-workbench--multiplayer-admin-roadmap-m12) is queued
alongside or after M11 stabilization (`MP43`/`MP44`) without blocking v1.0 solo
launch (`ROADMAP.md` `Q35`–`Q40`).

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
| Debug and bundle | `G5`, `K6` | `DialogFactory`, `DebugDialogs`, `DebugManager`, `index.ts`, `GameScene` |
| Storage | `T6`, `U6` | `GameStorage` and its test |
| Build | `G6`, `G12`, `G13` | webpack configs, `ci.yml`, `package.json`, `.gitignore`, git hooks |
| Service worker | `U10`, `U11` | `sw.js` |
| Bootstrap and settings | `U2`, `U7`, `U12` | `index.ts`, `SettingsScene` |
| Table UI | `U8`, `K1`, `L5`, `U5`, `U1`, `U3` | `NavigationUI`, `BettingUI`, `StatusUI` |
| Docs | `W5` | `docs/`, `CHANGELOG.md` |
| Coverage | `T5`, `T9`, `T7` | game tests, `jest.config.js` |
| Cleanup | `K2`, `U14`, `K4`, then `K5`, `K3` once section L is done | nearly everything |
| Shared multiplayer core (M11) | `MP43` | `src/multiplayer/` |
| Ops, CI & hosting (M11) | `MP44`, `MP33`, `MP34` | `.github/workflows/ci.yml`, `server/jest.config.js`, `server/Dockerfile`, `server/scripts/`, `docs/HOSTING.md` |
| Workbench & Client Debug (M12) | `AD1`, `AD2`, `AD3`, `AD4`, `AD5` | `src/ui/workbench/`, `src/debug/`, `GameScene.ts`, `OnlineClient.ts` |
| Server Admin API (M12) | `AD6`, `AD7`, `AD8`, `AD9`, `AD10`, `AD11`, `AD12` | `server/src/config.ts`, `server/src/db/`, `server/src/http/`, `server/src/ws/`, `src/multiplayer/` |
| Admin Panel UI & E2E (M12) | `AD13`, `AD14`, `AD15`, `AD16`, `AD17` | `src/admin/`, `index.ts`, `StatusUI.ts`, `e2e/`, `docs/` |

`T8` and `T10` touch nothing shared. A task's own "Depends on" still applies.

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
| Payout or insurance math | `src/game/rules/Payouts.ts`, `src/game/rules/InsuranceRules.ts`, `src/game/rules/HandOutcome.ts` |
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
| Card meshes, layout, deal/flip animations | `src/scenes/components/CardVisualizer.ts`, `CardMeshFactory.ts`, `CardTextureCache.ts`, `CardLayout.ts`, `CardAnimator.ts` |
| The shape and timing of a deal | `src/scenes/components/DealMotion.ts`, `src/Constants.ts` (`DEAL_*`) |
| Table, lights, camera | `src/scenes/components/TableEnvironment.ts` |
| The deck on the table and its height | `src/scenes/components/DeckVisual.ts`, `src/scenes/components/DeckStack.ts` |
| The card back design | `src/scenes/components/CardBackTexture.ts` |
| Model/view mediation, restoration | `src/scenes/components/GameController.ts` |
| Shared GUI helpers | `src/ui/BaseUI.ts` |
| Colors and look of panels, buttons, and dialogs | `src/ui/Theme.ts`, `src/ui/factories/ThemedControls.ts`, `src/ui/factories/DialogStyles.ts` |
| UI composition | `src/ui/GameUI.ts` |
| Funds, bet, scores, result text | `src/ui/StatusUI.ts`, `src/scenes/components/TableStatusDisplay.ts`, `TableStatusModel.ts`, `TableStatusArc.ts` |
| Welcome sign, Sit Down and Settings | `src/ui/NavigationUI.ts`, `src/ui/factories/WelcomeSign.ts`, `src/ui/WelcomeSignLayout.ts`, `src/ui/WelcomeSignArt.ts` |
| Bet chips, gestures and confirmation | `src/ui/BettingUI.ts`, `src/ui/BetChips.ts`, `src/ui/factories/ChipControl.ts` |
| Chips on the table, and where they sit | `src/scenes/components/BetVisualizer.ts`, `src/scenes/components/BetLayout.ts`, `chipStacks` in `src/ui/BetChips.ts` |
| Action buttons, keyboard, Leave and replay | `src/ui/GameActionUI.ts`, `src/ui/ActionButtonLayout.ts`, `src/ui/GameUI.ts` |
| Prompt and confirm dialogs | `src/ui/factories/DialogFactory.ts` |
| Loading sign | `src/index.html`, `src/ui/LoadingSign.ts` |
| Dialog bulb border | `src/ui/factories/MarqueeFrame.ts` (Babylon), `src/ui/factories/HtmlMarquee.ts` (HTML) |
| Debug dialogs | `src/debug/DebugDialogs.ts` |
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
| Shared multiplayer protocol, chips, shoe & headless table engine | `src/multiplayer/` (`Chips.ts`, `ServerShoe.ts`, `Protocol.ts`, `TableTypes.ts`, `RuleCards.ts`, `TableViewBuilder.ts`, `TableEngine.ts`, `TableShared.ts`, `TableRoundFlow.ts`, `TableSerializer.ts`, `SeatRegistry.ts`, `ClientConfig.ts`, `OnlineClient.ts`, `OnlineTableSession.ts`) |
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
   `DebugMenuDialog` (`src/debug/DebugDialogs.ts`).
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

## G. Go-live pipeline (ROADMAP M6)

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
  delete any stale remote branch you do not want published. Enable GitHub Secret
  Scanning and Push Protection once the repository is public.
  - Done when: the scan is clean, the repository is public, and GitHub push
    protection is enabled.

- [ ] **G12. Gate commits with local git hooks and secret scanning. [1.0] [junior] [agent]**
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

- [ ] **G13. Add CI secret scanning and tighten CI checks. [1.0] [intern] [agent]**
  `.github/workflows/ci.yml` has no automated secret scan (so `--no-verify` could
  push secrets into a PR), runs Jest twice (`npm test` then
  `npm run test:coverage`), and `npx tsc --noEmit` skips `src/**/__tests__/**`
  because `tsconfig.json` excludes tests. Add a secret-scanning step (running the
  repo secret scanner and/or `gitleaks`), add `npx tsc -p tsconfig.jest.json --noEmit`
  to type-check test files, and replace the duplicate Jest steps with
  `npm run test:coverage`.
  - Done when: CI is green, a deliberate test-file type error fails CI, and a
    synthetic secret in a test branch fails the secret-scan step.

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
  under the Sit Down button on the welcome sign (`WELCOME_SIGN.slots` in
  `src/ui/WelcomeSignLayout.ts`, drawn by `src/ui/factories/WelcomeSign.ts`).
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

- [ ] **U14. Stop leaking card materials. [junior]**
  `CardVisualizer.clearTable` and `setQualityLevel` clear `cardFaceMaterials` and
  `svgTextureCache` without disposing them: 64 materials with 7 card meshes after 12
  rounds. Dispose each entry before clearing.
  - Done when: **[needs human]** `scene.materials.length` stays flat across 12 rounds,
    and card faces still draw after a quality change.

## T. Tests

Good first tasks: you read real code and cannot break the game. If a test finds a
bug, do not fix it in the same commit; note it under **Found while working**.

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

- [ ] **T8. Enforce `src/game/` and `src/game/rules/` import boundaries in Jest. [junior] [agent]**
  `ENGINEERING.md` section 3 forbids `src/game/` from importing `@babylonjs/*`,
  `scenes/`, or `ui/`, and restricts `src/game/rules/` to `Card`, `Constants`,
  and other rule modules, yet only `CoreBoundary.test.ts` and
  `MultiplayerBoundary.test.ts` exist. Add a dynamic directory-scanning boundary
  test for `src/game/` and `src/game/rules/`, and upgrade `CoreBoundary.test.ts`
  to match `MultiplayerBoundary.test.ts` (catching `require()`, dynamic
  `import()`, and side-effect `import "..."`).
  - Done when: adding a forbidden import in `src/game/` or `src/game/rules/`
    fails Jest, and all gates pass.

- [ ] **T9. Expand coverage config to `src/multiplayer/` and pure layout modules. [intern] [agent]**
  Depends on `T5`, `MP43`. `jest.config.js` omits `src/multiplayer/**`,
  `SoloTableSession`, and tested pure UI/scene modules (`BetChips`, `BetLayout`,
  `CarpetLayout`, `DealMotion`, `DeckStack`, `FeltLegend`, `MultiSeatModel`,
  `SeatArcLayout`, `SvgDataUri`, `WelcomeSignLayout`), and `SeededRandom.ts` and
  `TableGeometry.ts` have no direct unit tests. Add those pure modules to
  `collectCoverageFrom`, add direct tests for `SeededRandom` and `TableGeometry`,
  and keep `coverageThreshold` accurate.
  - Done when: `npm run test:coverage` passes with those modules included.

- [ ] **T10. Clean up test hygiene and console noise. [intern] [agent]**
  `GameStorage.test.ts`, `ReloadMidAnimation.test.ts`, `PlayerFunds.test.ts`, and
  `SoloTableSession.test.ts` print `console.error` or `console.debug` lines during
  passing `npm test` runs (`PlayerFunds.test.ts` does not spy on `console.debug`;
  `SplitRound.test.ts` and `SettledPayout.test.ts` silence noise via
  `Logger.setLevel(LogLevel.Error)`). Also reuse `MemoryStorage` from
  `src/game/__tests__/helpers.ts` inside `GameStorage.test.ts`, and restore the
  original `globalThis.localStorage` descriptor in `afterEach` across the
  `src/game/__tests__/` suites that overwrite it.
  - Done when: `npm test` produces no unexpected `console.*` output and leaves
    `globalThis.localStorage` restored after every suite.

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
decisions `D14`–`D17`, `Q17`–`Q32`). Keep solo saves, solo Reset Funds, and
offline play working with zero regressions.

**Package layout reminder (`D14`):** pure shared multiplayer modules live in
`DamnSimple-Blackjack/src/multiplayer/` (runnable under existing Jest `node`
environment; NEVER import Babylon, DOM, `ws`, `better-sqlite3`, or `node:*`).
The Node 24 server lives in a sibling `server/` package at the Git root with
its own `package.json`, `tsconfig.json`, Jest suite, lint, and `Dockerfile`.
Run client gates in `DamnSimple-Blackjack/` and server gates in `server/`.

### Stage 0. Shared pure rules, money precision & wire protocol (complete)

All Stage 0 tasks (`MP1`–`MP5`) are merged and archived in [TASKS-done.md](archive/TASKS-done.md).

### Stage 1 & 2. Pure headless multi-seat table engine (simulated clock, zero I/O)

Tasks `MP6`–`MP12` and `MP35` are archived in [TASKS-done.md](archive/TASKS-done.md).

### Stage 3. Self-hosted Node 24 multiplayer service & SQLite persistence (`server/`)

Initial tasks (`MP13`–`MP19`) are archived in [TASKS-done.md](archive/TASKS-done.md).

### Stage 4A. 3D card refactor & early 7-seat layout prototype (First Decision Point!)

Initial tasks (`X1`, `MP20`–`MP23`) are archived in [TASKS-done.md](archive/TASKS-done.md).

### Stage 4B. Client networking, mode-agnostic UI & full browser integration

Initial tasks (`MP24`–`MP29`) are archived in [TASKS-done.md](archive/TASKS-done.md).

- [ ] **MP43. Split browser online adapters out of shared `src/multiplayer/` and tighten boundary tests. [junior] [agent]**
  Depends on: `MP35`, `MP42`. Read: `ROADMAP.md` `D14`, `ENGINEERING.md` section 3, `MultiplayerBoundary.test.ts`, `server/tsconfig.json`, `server/Dockerfile`.
  - **Files:** move browser-only modules (`ClientConfig.ts`, `OnlineClient.ts` and any companion HTTP module, `OnlineTableSession.ts`, and their tests) into `DamnSimple-Blackjack/src/online/` (or `src/multiplayer/client/`), keeping pure shared modules in `src/multiplayer/`; update imports, `MultiplayerBoundary.test.ts`, `server/tsconfig.json`, and `server/Dockerfile`.
  - **Spec:**
    - Keep pure shared modules free of DOM globals (`document`, `WebSocket`, `fetch`, `location`) and `BlackjackGame` / `TableSession` imports, and enforce that rule in `MultiplayerBoundary.test.ts`.
    - Replace the cherry-picked `src/multiplayer/*.ts` file list in `server/tsconfig.json` with a directory glob over the pure shared folder.
  - **Done when:** client and server typechecks, tests, builds, and `check-multiplayer-isolation.js` pass.

### Stage 5. Security, CI, container packaging, backups, load testing & hosting guide

Initial tasks (`MP30`–`MP32`) are archived in [TASKS-done.md](archive/TASKS-done.md).

- [ ] **MP44. Gate `server/` test coverage, test type-checking, and Docker build in CI. [intern] [agent]**
  Depends on: `MP38`, `MP43`. Read: `.github/workflows/ci.yml`, `server/jest.config.js`, `server/Dockerfile`, `ENGINEERING.md` section 1.
  - **Files:** edit `server/jest.config.js`, `server/package.json`, `.github/workflows/ci.yml`.
  - **Spec:**
    - Add `collectCoverageFrom` (`src/**/*.ts`, `scripts/**/*.ts`, `!**/__tests__/**`) and `coverageThreshold` (set to measured baseline rounded down) in `server/jest.config.js`, plus `"test:coverage": "jest --coverage"` in `server/package.json`.
    - In `.github/workflows/ci.yml` (`server-build-and-test`), add `npx tsc -p tsconfig.jest.json --noEmit` (because `server/tsconfig.json` excludes `src/**/__tests__/**`), run `npm run test:coverage` in place of `npm test`, and run `docker build -f server/Dockerfile .` from the Git root so manual `COPY` drift in `server/Dockerfile` fails CI immediately.
  - **Done when:** all `server/` gates, coverage thresholds, test type-check, and `docker build` pass locally and in CI.

- [ ] **MP33. Build multiplayer load-test and capacity measurement harness. [junior] [agent]**
  Depends on: `MP37`. Read: `MULTIPLAYER.md` ("Hosting test").
  - **Files:** create `server/scripts/load-test.ts` and edit `server/package.json` (add `"load-test"` script).
  - **Spec:** Configurable CLI script (`--clients 35 --rounds 5 --max-tables 10 --disconnect-rate 0.15`) that starts an in-process or target server and drives automated WebSocket bot clients in waves (joining, betting, hitting/standing/doubling/splitting, occasional disconnects + reconnects, and leaving):
    - Measures and outputs a JSON + table summary: 50th/95th/99th percentile action ack latency, SQLite transaction write duration, peak RSS memory & estimated MB per active table, total tables opened, `TABLE_BUSY` rejection check when exceeding `max-tables`, and confirms active table count returns cleanly to `0` after the empty-table timer expires.
    - Exits non-zero if any balance invariant fails (total chips conserved against payouts) or any unhandled server error occurs.
  - **Done when:** `npm run load-test` in `server/` completes cleanly locally with 35+ concurrent clients, zero balance drift, and clean return to 0 tables.

- [ ] **MP34. Write self-hosting guide (`docs/HOSTING.md`) and update project docs & manual matrix. [intern]**
  Depends on: `MP38`, `MP42`, `MP44`, `MP33`. Read: `ENGINEERING.md` section 7, `MULTIPLAYER.md`, `ROADMAP.md` `Q32`, `docs/CONTEXT.md`, `docs/TOOLS.md`, `readme.md`.
  - **Files:** create `docs/HOSTING.md`; edit `docs/CONTEXT.md`, `docs/TOOLS.md`, `docs/ENGINEERING.md` (add `docs/HOSTING.md` to doc index), `docs/TASKS.md`, `readme.md`.
  - **Spec:**
    - `docs/HOSTING.md`: step-by-step operator guide covering single-container Docker deployment, setting `<meta name="dsb-multiplayer-url">` on the static site, same-site static + API reverse-proxy HTTPS + WSS configuration (Nginx & Caddy examples, including subpath prefix stripping per `ROADMAP.md` `Q32`) required by host-only `SameSite=Strict` cookies, environment variables (`ALLOWED_ORIGINS`, `TRUST_PROXY`, `COOKIE_SECURE`, `MAX_TABLES`, `MAX_SEATS`, `SESSION_TTL_DAYS`, `DB_PATH`), safe online backup & restore procedure (`MP32`), upgrade procedure (protocol version mismatch behavior), OWASP security checklist, and capacity sizing with `MP33`.
    - Update `docs/CONTEXT.md`, `docs/TOOLS.md` (add local dev commands for running client + `server/` together), and `readme.md` (document optional open tables & recovery codes).
  - **Done when:** Every link resolves, no code lists are duplicated in prose (`ENGINEERING.md` section 7), and a fresh operator can follow `docs/HOSTING.md` end-to-end.

## AD. Debug workbench & multiplayer admin (ROADMAP M12)

Standardizes the existing dev-only `DebugManager` into a collapsible tabbed
Googie workbench (Solo + Online) and adds an opt-in, token-authenticated,
audited Multiplayer Admin panel over the same shell (`ROADMAP.md` M12,
`D18`–`D19`, `Q35`–`Q40`). Keep `src/debug/` strictly dev-only
(`NODE_ENV !== "production"`, preserving `D10`, `L11`, `G5`), keep
`src/admin/` lazy-loaded with zero HUD clutter for normal players, and keep
destructive server actions graceful by default per Directive 3.

### Stage 1. Shared workbench shell & client debug modernization (dev-only)

- [ ] **AD1. Build reusable collapsible tabbed Googie Workbench shell. [junior]**
  Read: `src/ui/Theme.ts`, `src/ui/factories/DialogStyles.ts`, `src/ui/factories/DialogFactory.ts`, `ROADMAP.md` `D18`, `Q36`.
  - **Files:** create `DamnSimple-Blackjack/src/ui/workbench/` (`WorkbenchTypes.ts`, pure `WorkbenchState.ts`, `WorkbenchStyles.ts`, `WorkbenchShell.ts`) and `src/ui/workbench/__tests__/WorkbenchState.test.ts`.
  - **Spec:**
    - Collapsible right-side drawer with tab strip, inline form rows, search/filter bar, toast notifications, and destructive/typed confirmation modal (replacing fragile hover-cascading submenus).
    - Pure `WorkbenchState.ts` manages open/collapsed state, active tab, pinned pop-outs, and persisted state under a dedicated key outside `damnSimpleBlackjack_*`.
    - Keyboard accessibility (`Escape` closes modal then drawer, `Tab` traversal, ARIA roles/labels), `prefers-reduced-motion` support, and responsive sizing across desktop and landscape phone viewports.
  - **Done when:** `WorkbenchState.test.ts` passes and **[needs human]** the shell renders cleanly at desktop and landscape-phone sizes across reduced motion and keyboard navigation.

- [ ] **AD2. Make `DebugManager` mode-aware and add dev keyboard/pill triggers. [junior] [agent]**
  Depends on: `AD1`. Read: `src/scenes/GameScene.ts`, `src/debug/DebugManager.ts`, `ROADMAP.md` `Q35`, `Q36`.
  - **Files:** edit `src/scenes/GameScene.ts`, `src/debug/DebugManager.ts`; add shortcut-guard unit tests under `src/debug/__tests__/`.
  - **Spec:**
    - Instantiate `DebugManager` lazily in `GameScene.initializeOnlineSession` as well as `initializeSoloSession`, strictly guarded by `process.env.NODE_ENV !== "production"`.
    - Wire `` ` `` and `Ctrl+Shift+D` shortcuts (ignoring focused `input`/`textarea`/`select`/contenteditable elements), a subtle dev-only corner toggle pill, and existing `window.debug.toggleDebugMenu()`.
    - Remove remaining `any` casts in `DebugManager.ts` (aligning with `K6`).
  - **Done when:** shortcut-guard unit tests pass, dev Solo and Online scenes both mount `DebugManager` without throwing, and all client gates pass.

- [ ] **AD3. Port Solo Scenarios, visual Card & Hand Builder, and Deck actions into workbench tabs. [junior]**
  Depends on: `AD1`, `AD2`. Read: `src/debug/DebugDialogs.ts`, `src/debug/DebugManager.ts`, `ROADMAP.md` `Q40`.
  - **Files:** create `src/debug/tabs/ScenariosTab.ts`, `src/debug/tabs/CardsTab.ts`; edit `src/debug/DebugDialogs.ts`, `src/debug/DebugManager.ts`.
  - **Spec:**
    - Replace `DebugMenuDialog`'s hover submenus with tabbed workbench controls while keeping optional pop-out `DebugHandDisplayDialog` and `DeckInspectorDialog`.
    - Add visual Card & Hand Builder (target hand, Suit/Rank/Face-Up pickers, Add/Flip/Clear), one-click presets (Normal, Natural BJ, Split 8s, Split Aces, Soft 17, Dealer BJ, Insurance Offer, Four-Hand Split), Force Outcome, and Deck actions (Inspect, Reshuffle, All 2s).
    - Delete the obsolete hover-submenu code from `DebugMenuDialog`.
  - **Done when:** all gates pass and **[needs human]** every preset, card builder action, and pop-out inspector works cleanly in dev Solo play.

- [ ] **AD4. Add Funds/RulesConfig, Visuals/Perf Diagnostics, and Save Inspector debug tabs. [junior]**
  Depends on: `AD1`, `AD2`. Read: `src/game/rules/RulesConfig.ts`, `src/game/GameStorage.ts`, `src/scenes/components/TableStatusDisplay.ts`, `src/debug/MultiSeatPreview.ts`, `ROADMAP.md` `Q40`.
  - **Files:** create `src/debug/tabs/FundsRulesTab.ts`, `src/debug/tabs/VisualsPerfTab.ts`, `src/debug/tabs/PersistenceTab.ts`; edit `src/debug/DebugManager.ts`, `src/scenes/GameScene.ts` (auto-hide welcome sign in `showMultiSeatPreview`); add unit tests for live `RulesConfig` overrides and storage fixture loading.
  - **Spec:**
    - **Funds & Rules:** inline funds/bet inputs with quick buttons plus live `RulesConfig` toggles and deck count (`1`–`8`) overrides.
    - **Visuals & Perf:** `animationTimeScale` slider, Babylon Inspector toggle, `TableStatusDisplay` 7-tone/burst tester, 6/7-seat preview (auto-hiding the welcome sign), card depth-write toggle, render-order log, and live FPS/mesh/material count readout.
    - **Persistence:** inspect/copy `damnSimpleBlackjack_*` JSON, load legacy save fixtures matching `T6`, clear round or all keys with confirmation, and reload table.
  - **Done when:** unit tests pass and **[needs human]** the three tabs work cleanly on desktop and landscape phone without leaking state into production code.

- [ ] **AD5. Add Online Client Debug tab and read-only `OnlineClient` diagnostics. [junior]**
  Depends on: `AD1`, `AD2`. Read: `src/multiplayer/OnlineClient.ts`, `src/multiplayer/Protocol.ts`, `ROADMAP.md` `Q40`.
  - **Files:** create `src/debug/tabs/OnlineDebugTab.ts`; edit `src/multiplayer/OnlineClient.ts`, `src/debug/DebugManager.ts`; add unit tests for the bounded ring buffer and ping RTT tracking.
  - **Spec:**
    - Add a small read-only diagnostic ring buffer (bounded event history) and ping RTT measurement to `OnlineClient` with zero behavior change in production.
    - Show connection state, `guestId`, `tableId`, `seatIndex`, `seq`, phase, and countdown, plus collapsible JSON viewers for snapshot and private state.
    - Provide a filterable protocol event log (Pause/Clear), Force Resync (`request_snapshot`), and Simulate Socket Drop (dev-only).
  - **Done when:** ring-buffer/RTT unit tests pass and **[needs human]** inspecting an active online session, resyncing, and simulating a drop work smoothly in dev.

### Stage 2. Server admin auth, SQLite audit trail & operational API (`server/` & `src/multiplayer/`)

- [ ] **AD6. Add admin config, migration v3 (`admin_sessions`, `admin_audit_log`), and `AdminRepository`. [junior] [agent]**
  Read: `server/src/config.ts`, `server/src/db/migrations.ts`, `server/src/db/GuestRepository.ts`, `ROADMAP.md` `D19`, `Q37`, `Q39`.
  - **Files:** edit `server/src/config.ts`, `server/src/db/migrations.ts`; create `server/src/db/AdminRepository.ts` and `server/src/db/__tests__/AdminRepository.test.ts`.
  - **Spec:**
    - Add optional `ADMIN_TOKEN` (disabled when unset; validate minimum length/entropy when set), `ADMIN_SESSION_TTL_HOURS` (default `8`), and `ALLOW_MP_DEBUG_CHEATS` (default `false`; throw on boot if `true` when `NODE_ENV === "production"`).
    - Add forward-only SQLite migration v3 creating `admin_sessions` (SHA-256 hashed tokens, expiry, revocation) and `admin_audit_log` (timestamp, action, target, reason, redacted metadata).
    - Implement `AdminRepository` with `crypto.timingSafeEqual` token check, session create/validate/revoke/prune, and append/paginated query for audit rows.
  - **Done when:** config and `AdminRepository` tests pass, including boot refusal for `ALLOW_MP_DEBUG_CHEATS=true` in production.

- [ ] **AD7. Add admin cookie auth, login/logout/me routes, rate limiting, and redacted log ring buffer. [junior] [agent]**
  Depends on: `AD6`. Read: `server/src/http/HttpServer.ts`, `server/src/http/SessionCookie.ts`, `server/src/http/RateLimiter.ts`, `server/src/RedactedLogger.ts`.
  - **Files:** create `server/src/http/AdminCookie.ts`, `server/src/http/AdminRouter.ts`, and tests; edit `server/src/http/HttpServer.ts`, `server/src/RedactedLogger.ts`.
  - **Spec:**
    - Return `404` on all `/api/admin/*` routes when `ADMIN_TOKEN` is unset.
    - Add `POST /api/admin/login`, `POST /api/admin/logout`, and `GET /api/admin/me` (returning capabilities including `mpDebugCheats`), enforcing `isOriginAllowed`, `Cache-Control: no-store`, and dedicated per-IP + global brute-force rate limits.
    - Issue host-only `dsb_admin_session` cookie (`HttpOnly; SameSite=Strict; Path=/api/admin` + `Secure` per `config.cookieSecure`).
    - Ensure `RedactedLogger` redacts admin tokens/cookies and stores a bounded in-memory ring buffer of recent redacted log entries.
  - **Done when:** HTTP and security tests prove `404` when unconfigured, rate limiting, cookie flags, constant-time login, and log redaction.

- [ ] **AD8. Add pure shared headless `TableAdmin.ts` and `server_notice` protocol message. [senior] [agent]**
  Depends on: `MP43`. Read: `src/multiplayer/TableTypes.ts`, `src/multiplayer/TableEngine.ts`, `src/multiplayer/TableRoundFlow.ts`, `src/multiplayer/TableSerializer.ts`, `src/multiplayer/SeatRegistry.ts`, `src/multiplayer/Protocol.ts`, `ROADMAP.md` `D19`, `Q38`.
  - **Files:** create `DamnSimple-Blackjack/src/multiplayer/TableAdmin.ts` and `__tests__/TableAdmin.test.ts`; edit `TableTypes.ts`, `TableSerializer.ts`, `SeatRegistry.ts`, `Protocol.ts`, `MultiplayerBoundary.test.ts`.
  - **Spec:**
    - Add `setTableDraining` (persisted via `TableSerializer` with backward-compatible default `false`; `SeatRegistry` skips draining tables for new joins while keeping seated reconnects and retiring after settlement).
    - Add `adminKickSeat` honoring Directive 3: immediate release with no live wager; `leaveRequested = true` so active wagers finish via auto-stand to settlement without silent forfeiture.
    - Add `adminVoidAndCloseTable` returning exact atomic refund `ledgerDeltas` for main, double, split, and insurance stakes.
    - Add `adminAdvanceDeadline` and the `server_notice` message variant in `Protocol.ts`.
  - **Done when:** `TableAdmin.test.ts`, `MultiplayerBoundary.test.ts`, and client/server suites pass with exact half-chip refund conservation.

- [ ] **AD9. Wire Admin overview, table inspector, lifecycle, and seat moderation endpoints. [junior] [agent]**
  Depends on: `AD7`, `AD8`. Read: `server/src/http/AdminRouter.ts`, `server/src/ws/TableActor.ts`, `server/src/ws/WsServer.ts`.
  - **Files:** edit `server/src/http/AdminRouter.ts`, `server/src/ws/TableActor.ts`, `server/src/ws/WsServer.ts`, `server/src/index.ts`; add integration tests.
  - **Spec:**
    - Add `GET /api/admin/overview` (uptime, active tables, connected sockets, seated guests, RSS memory, DB size, protocol/config summary).
    - Add `GET /api/admin/tables` and `GET /api/admin/tables/:tableId` (masking dealer hole cards in production).
    - Add `POST /api/admin/tables/:tableId/drain`, `POST /api/admin/tables/:tableId/advance-timer`, `POST /api/admin/tables/:tableId/force-close` (requires `{ confirm: "CLOSE", reason }`, executes atomic ledger refund + socket close), and `POST /api/admin/tables/:tableId/seats/:seatId/kick`.
    - Record every mutation in `admin_audit_log`.
  - **Done when:** integration tests verify auth checks, masked hole cards, graceful kick, drain, atomic force-close refunds, and audit rows.

- [ ] **AD10. Wire Admin guest and economy management endpoints. [junior] [agent]**
  Depends on: `AD7`. Read: `server/src/db/GuestRepository.ts`, `server/src/db/TablePersistence.ts`, `server/src/http/AdminRouter.ts`.
  - **Files:** edit `server/src/http/AdminRouter.ts`, `server/src/db/GuestRepository.ts`, `server/src/ws/WsServer.ts`; add tests.
  - **Spec:**
    - Add `GET /api/admin/guests?q=&limit=&offset=` and `GET /api/admin/guests/:guestId` (including paginated `ledger_entries`).
    - Add `POST /api/admin/guests/:guestId/adjust-balance` (transactional update + `admin_adjustment` ledger row + audit row + `WsServer.notifyBalanceChanged`, rejecting negative resulting balance).
    - Add `POST /api/admin/guests/:guestId/clear-cooldown`, `POST /api/admin/guests/:guestId/revoke-sessions` (DB revoke + live WS `revokeGuestSessions`), and `POST /api/admin/guests/:guestId/revoke-recovery`.
  - **Done when:** tests cover search/pagination, negative-balance rejection, live balance push, session revocation, and audit entries.

- [ ] **AD11. Wire Admin operational controls, audit viewer, and redacted log endpoints. [junior] [agent]**
  Depends on: `AD7`, `AD8`. Read: `server/src/http/AdminRouter.ts`, `server/src/index.ts`, `server/scripts/backup-db.ts`, `server/src/RedactedLogger.ts`.
  - **Files:** edit `server/src/http/AdminRouter.ts`, `server/src/ws/WsServer.ts`, `server/src/index.ts`; reuse backup helper from `MP32`; add tests.
  - **Spec:**
    - Add `POST /api/admin/ops/config` (runtime `maxTables`, `logLevel`, global join pause / maintenance mode).
    - Add `POST /api/admin/ops/broadcast` (push or clear `server_notice` banners to all connected sockets).
    - Add `POST /api/admin/ops/prune` (expired sessions, old `processed_requests`, expired rate-limit buckets) and `POST /api/admin/ops/backup` (safe online SQLite WAL backup with concurrency/cooldown guard).
    - Add `GET /api/admin/audit` and `GET /api/admin/logs` (paginated/filtered over redacted entries).
  - **Done when:** tests verify runtime updates, broadcast delivery, backup guard, prune counts, audit pagination, and log redaction.

- [ ] **AD12. Add non-production-only server MP debug cheats API. [junior] [agent]**
  Depends on: `AD6`, `AD7`, `AD9`. Read: `src/multiplayer/ServerShoe.ts`, `server/src/ws/TableActor.ts`, `ROADMAP.md` `D19`, `Q39`.
  - **Files:** edit `DamnSimple-Blackjack/src/multiplayer/ServerShoe.ts`; create `server/src/http/AdminDebugRouter.ts` and tests; edit `server/src/http/AdminRouter.ts`, `server/src/index.ts`.
  - **Spec:**
    - Mount `AdminDebugRouter` ONLY when `config.nodeEnv !== "production" && config.allowMpDebugCheats`; return hard `404` otherwise.
    - Add `ServerShoe.stackNextCards` (pure, tested) and routes: `GET /api/admin/debug/tables/:tableId/cards` (unmasked hole card + upcoming shoe), `POST /api/admin/debug/tables/:tableId/shoe/stack`, `POST /api/admin/debug/tables/:tableId/shoe/reshuffle`, and `POST /api/admin/debug/tables/:tableId/skip-phase`.
    - Log every cheat action to `admin_audit_log`.
  - **Done when:** tests prove each cheat works when enabled in dev/test and returns `404` when disabled or in production.

### Stage 3. Production-safe lazy-loaded MP Admin panel UI (`src/admin/`)

- [ ] **AD13. Build lazy-loaded Admin client, login view, polling controller, and `server_notice` banner. [junior] [agent]**
  Depends on: `AD1`, `AD7`, `AD8`. Read: `src/index.ts`, `src/ui/StatusUI.ts`, `src/multiplayer/OnlineClient.ts`, `ROADMAP.md` `D18`, `D19`, `Q35`–`Q37`.
  - **Files:** create `DamnSimple-Blackjack/src/admin/` (`AdminApiClient.ts`, `AdminController.ts`, `AdminLoginView.ts`, `__tests__/AdminApiClient.test.ts`); edit `src/index.ts`, `src/ui/StatusUI.ts`, `src/debug/DebugManager.ts`.
  - **Spec:**
    - Dynamically load via `import(/* webpackChunkName: "admin-panel" */ "./admin/AdminController")` on `Ctrl+Shift+A`, `?admin=1`, or `#admin` when multiplayer is configured; mount as a tab inside the dev workbench too.
    - Render `server_notice` maintenance banners in `StatusUI` without shifting core game controls.
    - Poll every 2.5s only while authenticated, panel open, and tab visible, with manual Refresh and Pause Polling controls; handle `404` and `429` cleanly; never store `ADMIN_TOKEN` in `localStorage`.
  - **Done when:** unit tests pass and a production build emits `admin-panel` as a separate lazy chunk not requested on normal boot.

- [ ] **AD14. Build Admin Overview KPIs and Live Tables / Seat Moderation tabs. [junior]**
  Depends on: `AD9`, `AD13`. Read: `src/ui/workbench/WorkbenchShell.ts`, `ROADMAP.md` `Q38`.
  - **Files:** create `src/admin/tabs/OverviewTab.ts`, `src/admin/tabs/TablesTab.ts`; edit `src/admin/AdminController.ts`.
  - **Spec:**
    - **Overview:** KPI cards for uptime, active tables, connected sockets, seated guests, RSS memory, DB size, and protocol/config summary.
    - **Tables:** filterable table list with status pills and countdowns, expandable seat/hand drill-down, Drain/Resume toggle, Advance Timer, Kick confirmation explaining auto-stand forgiveness, and Emergency Force-Close requiring typed `CLOSE` plus a reason.
  - **Done when:** all gates pass and **[needs human]** desktop and landscape-phone views display live tables and execute moderation flows clearly.

- [ ] **AD15. Build Admin Guests/Economy, Operations, Audit/Logs, and conditional dev cheats UI. [junior]**
  Depends on: `AD10`, `AD11`, `AD12`, `AD13`. Read: `src/ui/workbench/WorkbenchShell.ts`, `ROADMAP.md` `Q38`, `Q39`.
  - **Files:** create `src/admin/tabs/GuestsTab.ts`, `src/admin/tabs/OpsTab.ts`, `src/admin/tabs/AuditLogsTab.ts`, `src/admin/tabs/MpDebugCheatsSection.ts`; edit `src/admin/AdminController.ts`.
  - **Spec:**
    - **Guests & Economy:** debounced search, balance and paginated ledger drill-down, audited balance adjustment form, Clear Cooldown, Revoke Sessions, and Revoke Recovery Code.
    - **Operations:** runtime `maxTables`, `logLevel`, join pause / maintenance toggle, `server_notice` broadcast/clear, WAL Backup, and Prune triggers.
    - **Audit & Logs:** searchable/paginated `admin_audit_log` view and live redacted server log viewer.
    - **Dev Cheats:** render `MpDebugCheatsSection` ONLY when `/api/admin/me` returns `capabilities.mpDebugCheats === true` and `NODE_ENV !== "production"`.
  - **Done when:** all gates pass and **[needs human]** every tab is legible, responsive, and handles errors/rate limits gracefully.

### Stage 4. Hardening, bundle isolation, E2E & documentation

- [ ] **AD16. Enforce bundle isolation and add Playwright E2E for workbench & MP Admin. [senior] [agent]**
  Depends on: `G5`, `AD5`, `AD14`, `AD15`. Read: `scripts/check-bundle.js`, `e2e/`, `docs/LOCAL-MULTIPLAYER-TESTING.md`.
  - **Files:** edit `scripts/check-bundle.js` (or companion check); create `DamnSimple-Blackjack/e2e/admin-and-debug.spec.ts`.
  - **Spec:**
    - Assert production `dist/bundle.js` contains zero `src/debug/*` or `ALLOW_MP_DEBUG_CHEATS` references, emits `admin-panel` separately without fetching it on normal boot, and makes zero `/api/admin/*` requests unless triggered.
    - Playwright E2E covers dev workbench (Solo + Online), Admin login, live table inspection, Drain + graceful Kick (auto-stand), Emergency Force-Close atomic refund, Guest balance adjust + live WS sync, and Audit log verification (keeping traces/screenshots disabled so tokens/cookies never touch disk).
  - **Done when:** bundle check and E2E suite pass in CI/locally and fail if debug code leaks into `bundle.js`.

- [ ] **AD17. Update docs, File map, hosting guide, and manual matrix for M12. [intern]**
  Depends on: `MP34`, `AD16`. Read: `docs/ENGINEERING.md` section 7, `docs/CONTEXT.md`, `docs/TOOLS.md`, `docs/HOSTING.md`, `docs/ROADMAP.md`, `docs/TASKS.md`.
  - **Files:** edit `docs/CONTEXT.md`, `docs/TOOLS.md`, `docs/HOSTING.md`, `docs/ENGINEERING.md`, `docs/ROADMAP.md`, `docs/TASKS.md`.
  - **Spec:**
    - Document `ADMIN_TOKEN`, `ADMIN_SESSION_TTL_HOURS`, `ALLOW_MP_DEBUG_CHEATS`, and Apache/Nginx/Caddy reverse-proxy examples for `/api/admin/*` (including optional IP allowlisting) in `docs/HOSTING.md`.
    - Update `File map` in `TASKS.md`, workbench shortcuts/recipes in `TOOLS.md`, architecture notes in `CONTEXT.md`, feature statuses (`F-09`, `F-40`–`F-42`) in `ROADMAP.md`, and add section V manual check rows.
  - **Done when:** every link resolves, no code-owned lists are duplicated in prose, and all gates pass.

## X. After v1.0 (ROADMAP M9, M10)

Not part of the release. Do not start these before `G10` unless the maintainer asks.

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

**2026-12-20 · Headless Edge 159 with SwiftShader, production build**

At 844 × 390 the loading sign appeared while the test held back the bundle.
Reduced motion stopped the bulbs. The page started online and reloaded offline
with no debug globals or console output below Warn. At 568 × 320, simulating
unavailable WebGL showed the error message with the bulbs off.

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
| Production bundle | `dist/` runs from a static server; no debug console noise; size is reasonable | `npm run build`, serve `dist/`; under `npm start`, run `window.debug.help()` | **Partial 2026-12-17:** Electron/Chromium on Windows, 542 × 889: no game or Babylon logs below Warn; the Inspector and debug manager still log at boot (L10, L11). The dev build logs Debug. **2026-12-18 (L11):** `dist/bundle.js` measured 6,191,776 bytes with no `debugStartSplitHand`, `DebugManager`, `DebugDialogs`, or `window.{debug,game,engine,scene,cardViz,gameUI}` references. **[needs human]** Recheck production boot (`window.debug`, `window.game`, and `window.engine` undefined; no debug output) and confirm `window.debug.help()` still works under `npm start`. |
| Action buttons during deal (B1) | Clicking Hit repeatedly while a deal animates does not queue extra hits | Start a hand, click Hit during card deal animation | Headless pass 2026-11-01 with the W key; pointer clicks not tried |
| Play action button sizing | Hit, Stand, Double, Split, Insurance, Decline Ins., and Leave are comfortably large, legible, unclipped, and clear below the Funds panel | Play a hand with Split/Insurance on desktop, a narrow/VS Code browser pane, and a phone across all four UI scales | **[needs human]** Check size, legibility, label fit (`Decline Ins.`), and clearance below the Funds panel on real devices and scales |
| Top-center status plaque | Level brass-trimmed plaque sits between Dealer and Funds with no cards flying under it; compact width hugs short text; tone accents read clearly (teal turn, gold win/blackjack/insurance, crimson bust/loss); online connection banner stacks cleanly below it | Play solo rounds through turn, insurance, win, push, bust and loss, plus an online session, across all four UI scales | **[needs human]** Check plaque placement, contrast, starburst crispness, width fit, and online connection banner stacking on real devices and scales |
| Round settlement outcomes (R4) | One full round at each outcome (3:2 natural, win, loss, push, dealer bust, both blackjack) pays accurately | Play or force each outcome and verify funds delta | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Player natural (U4) | The dealer turns the hole card and stops at two cards; the natural is paid 3:2 | Play rounds until the player is dealt a natural | Not checked |
| Standalone & touch viewport (P3) | Long-press/pinch on mobile or touch screens does not select text or zoom the page | Open on mobile/touch device or DevTools touch emulation, long-press and pinch | Not recorded |
| Offline Service Worker (P2) | Reload and play offline after the first load | [Serve a production build](TOOLS.md#5-checking-the-production-bundle) | Headless passes on 2026-11-01 and 2026-12-17 |
| Service worker updates (`L12`) | After a rebuild (or editing `index.html`), reloading serves the updated HTML and bundle with no old cache left, and offline play still works | Serve a production build, load it, rebuild or edit `index.html`, reload, check DevTools Application > Cache Storage, then go offline and reload | Not recorded — run after `L12` |
| Bet chips | A click or tap adds a chip; a right-click or a long press takes one off without opening a menu or adding it back; Clear empties the bet; Confirm waits for the minimum | Betting panel, with a mouse and on a touch phone, at each UI scale | Headless pass 2026-11-16 at the default scale: values and enabled states only |
| Welcome sign | The sign fades in on load and after Leave, its bulbs chase round the border, Sit Down fades it out before the bet panel appears, and the felt's printed name stays hidden behind it | Load the game, sit down, leave, at all four UI scales and on a landscape phone | Headless Edge 2026-12-18 at 1440 × 810 and 960 × 540, Normal and X-Large; headless Firefox at 1440 × 810: layout, fades and the Sit Down and Leave flow pass. **[needs human]** Check the fade and the marquee's pace on a real GPU |
| Loading sign and dialog marquees | The sign fades into the welcome screen. Bulbs chase around each dialog and stay lit and still with reduced motion. The recovery code is visible on opening. | Throttle the network and reload. Open Reset Funds, Redeem Recovery Code and `debug.setFunds()`. | Headless Edge 2026-12-20 at 1440 × 810 and 844 × 390, confirmation at Small, Normal and X-Large, reduced motion, and headless Firefox passed layout, bulbs and the error sign. Edge 159 also passed `e2e/dialogs.spec.ts` and emulated touch scrolling to Done at 568 × 320, 844 × 390 and 320 × 568. **[needs human]** Check chase pace and smoothness during loading on a real GPU and a phone. Check touch scrolling and Copy on the phone. |
| Chips on the table (X4) | Each hand's stake sits as chips above its cards and matches the bet through a double, a split to four hands and insurance; a loss clears it, a push leaves it, a win adds winnings beside it; the panel's bet shows on the felt while betting | Bet, double, split to four, take insurance and win a natural, at all four UI scales, then reload mid-hand | Headless Edge 2026-12-17 at Normal scale in 1440 × 810, 1024 × 768 and 844 × 390, and one natural in headless Firefox: placement, amounts, ½ and $1 chips and reload pass. A tall stack's lean reaches the result sign on a phone, which draws over it. **[needs human]** Check the look and the glide on a real GPU, and how much of the betting preview the bet panel hides at Large and X-Large |
| Dialog theme | Settings, the reset-funds confirmation, the bet panel, and the debug windows are readable, unclipped, and consistent; Cancel, Escape, and a click outside all dismiss the confirmation | Settings at each UI scale, Reset Funds, `debug.setFunds()` | Headless pass 2026-11-14 at all four UI scales (1280x720) and at 844x390; real GPU and touch not tried |
| Deck stack | The deck sits fully on screen beside the dealer, reads as a stack of cards, and gets shorter as the shoe empties and taller after a reshuffle | Play several rounds, then `debug.forceReshuffle()` | Headless pass 2026-11-14 at 16:9 and 844x390. Headless 2026-12-17 at 1024 × 768: the wider camera keeps the deck fully on screen |
| Deal animation | A card leaves the top of the deck face down, arcs over the table, turns over in the air, and lands square; the pace feels right and nothing flickers | Deal, hit, double, split, and a dealer draw | Headless pass 2026-11-14 in slow motion: path, turn, and final pose only; feel and frame rate need eyes |
| Googie UI & 1960s Vegas table | The script signs and Righteous captions are legible; the half-moon felt's legend reads unmirrored; the padded armrest, brass nails, chip rack, discard holder, carpet and lamp pool look right on a real GPU; the red card backs and the status sign on the felt stay clear of the cards at every UI scale | Open the table, bet panel, an active and a split hand, Settings, Reset Funds confirmation, and `debug.setFunds()` at all four UI scales (16:9, 4:3 and mobile landscape) | Headless Edge 2026-12-17 at Normal and X-Large, 16:9, 4:3 and 844 × 390. **[needs human]** Check colour, contrast, text crispness and the lamp's falloff on a real GPU and a phone |
| Solo card rendering (`X1`) | Cards land and flip correctly, split hands and chips stay aligned, and faces reload at the selected quality. | Deal, hit, split, reveal the hole card, reload a hand and change quality in Settings. | Headless Edge with SwiftShader, 1024 × 650 window, 2026-12-18 passed mesh, face texture and orientation checks through split, hit, dealer reveal and settlement. **[needs human]** Check timing, chip alignment, reload and quality changes on a WebGL device. |
| Multi-seat layout prototype (`MP23`) | All 7 (and fallback 6) occupied spots align over their painted felt circles (`MP39`), local bottom-center large hand with 2–4 splits, neighbor compact cards/totals/bets, active-seat highlight, and betting panel stay readable and unclipped on a landscape phone | Run `?previewSeats=7` and `?previewSeats=6` (or `window.debug.previewMultiSeatTable(7)`) on desktop and a real landscape phone | Headless Edge with SwiftShader, 1440 × 810, 2026-12-19 (`MP39`): 6 and 7 circles line up under their seats, and switching from 7 to 6 repaints the felt. Automated Edge 159.0.4402.55 (Node v26.13.1), 2026-12-20: `?previewSeats=7` and `?previewSeats=6` render 7/6 badges at 1440 × 810 and 844 × 390, and a live `MAX_SEATS=6` two-player round passed (`e2e/multiplayer-recovery-and-modes.spec.ts`). **[needs human]** Check a real landscape phone, the betting panel, and visual alignment; First Decision Point (`ROADMAP.md` Q25) |
| Online Settings round trip (`MP27`) | Opening Settings mid-online-hand and returning keeps the WebSocket alive and redraws live table state (including 6-seat felt spots) without dropping the seat | Join an online table, open Settings during betting/turn, change UI scale or quality, click Back to Game | Automated Edge 159.0.4402.55 with SwiftShader, 2026-12-20: opening Settings mid-turn and returning kept the WebSocket open (`wsCloseCount === 0`) and completed the pending Double (`e2e/multiplayer-gameplay.spec.ts`). **[needs human]** Check quality/UI-scale changes and redraw on real hardware. |
| Online two-browser play & offline fallback (`MP28`) | Two browsers play full rounds (Bet, Pass, Same Bet, Hit, Stand, Double, Split, Insurance, Leave warning, reconnect banner) with smooth mid-round and dealer animations (`MP40`) and accurate non-turn `StatusUI`/`SeatHudUI` scores and outcomes (`MP41`); stopping the service leaves Solo playable offline; empty `<meta name="dsb-multiplayer-url">` hides Join with zero network requests | Run local `server/` + dev client in two browser profiles and a landscape phone; stop `server/` to verify Solo fallback | Automated Edge 159.0.4402.55 with SwiftShader (Node v26.13.1), 2026-12-20: baseline round, socket drop/reload/restart resilience, Insurance/Split/Double/Hit/Stand/Pass/Same Bet/Leave, outage Solo fallback, and online-disabled zero-network Solo all passed (`npm.cmd run test:mp-e2e`). Fixed `NavigationUI` keeping `joinOnlineButton.isHitTestVisible = false` when first-frame `deltaTime === 0` (`21a9900`). **[needs human]** Check real-GPU animation pacing, touch, and landscape-phone readability. |
| Online guest recovery (`MP29`) | Generating a recovery code in Browser A and redeeming it from Solo Settings in Browser B (`MP42`) transfers exact online balance, immediately disconnects Browser A's live WebSocket (`MP37`), seats Browser B directly with no throwaway ghost seat, rotates the code, and leaves solo saves untouched | Settings > Online Guest Recovery across two clean browser profiles | Automated Edge 159.0.4402.55 with SwiftShader, 2026-12-20: code generated in A, redeemed from Solo Settings in C, revoked A (`session_replaced`), rotated code, restored exact `2050` half-chip balance with one seated seat, and kept Solo `damnSimpleBlackjack_funds` (`"777"`) untouched (`e2e/multiplayer-recovery-and-modes.spec.ts`). **[needs human]** Check dialog layout and copy button on real devices. |
| Curved table-surface status (`Q34`) | Curved luminous lettering sits cleanly between "BLACKJACK PAYS 3 TO 2" and the double insurance arc without clipping or mirroring; cards (resting and flying) and chip stacks draw above the text; 2D felt-surface sparkles/waves/embers and 3D rising pop-out bursts (Win/Blackjack) match quality levels (`Low` off, `Medium` reduced, `High`/`Ultra` full) and respect `prefers-reduced-motion`; online countdown ticks update smoothly without re-triggering fades/bursts | Play solo and online hands covering Your Turn, Insurance, Win, Blackjack, Bust, Push, and Dealer Wins across Low/Medium/High quality and reduced motion | **[needs human]** Check curve alignment, legibility, draw order under cards/chips, 2D/3D particle feel, and frame rate on a real GPU and landscape phone. |

## Found while working

Note anything out of scope here instead of fixing it in the current task.
Include the file or symbol, what you saw, and why it matters.

- The service-outage test in `e2e/multiplayer-recovery-and-modes.spec.ts`
  passed twice and then timed out in `playSoloHand` on 2026-12-20 in headless
  Edge with SwiftShader. The last status was empty. Check whether Confirm
  started the hand before diagnosing a settlement problem.

- On 2026-12-20 in headless Edge with SwiftShader, the round-two Pass in
  `e2e/multiplayer-gameplay.spec.ts` timed out once waiting for an acknowledgement.
  B could still pass and the socket log showed no outgoing action. Check the
  button's layout after the panel opens. The test assumes a frame fits in 100 ms.

- **[needs human]** Time a mid-hand reload with two players on a real GPU.
  On 2026-12-20, headless Edge with SwiftShader at 1440 × 810 kept A's seat
  and wager but returned on B's turn. In an isolated run, reload to rejoin
  took 15.4 s including a 0.33 s sign fade. At 960 × 540 A rejoined with
  4.85 s left. The resilience suite uses this smaller viewport with the
  original deadlines and pending-turn assertions.

- `GameActionUI.setupKeyboardControls` returns early in `Betting` because
  `isGameBusy()` is true. The Leave button works there, but Q cannot reach
  the button. Include the keyboard path when checking U3.

- With `?previewSeats=6` or `7` the welcome sign stays up and covers the middle of
  the table, including part of the insurance line. `GameScene.showMultiSeatPreview`
  should hide it before the `MP23` phone check.

Findings from the 2026-11-01 headless run and audit now have tasks in sections
L, G, U, and W. These remain outside the v1.0 blockers.

- `GameStorage` does not save the shoe, so a reload reshuffles a full shoe while
  the restored hands keep their cards. `Deck.reset` also rebuilds every card
  while a round is in progress, so the same physical card can appear twice. This
  is harmless with play money, but a card-counting feature would need it fixed.
- `insuranceResultMessage` is not saved, so the insurance result text disappears
  if a player reloads on the `GameOver` screen. The money is correct.

Findings from the 2026-12-18 testing policy and suite review are tracked in
`G12`, `G13`, and `T8`–`T10`, and findings from the 2026-12-18 multiplayer
architecture and test review are tracked in `MP35`–`MP44`. Keep these in mind
when touching related tasks:

- `Logger.test.ts` verifies `Logger.setLevel` filtering but does not test
  `getDefaultLogLevel()` for `NODE_ENV === "production"` vs. development. Add a
  test for both cases when fixing `L8`.
