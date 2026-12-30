# TASKS

The [roadmap](ROADMAP.md#4-where-we-are) sets priorities. Each task here
describes one commit. Find completed tasks by ID in the
[archive](archive/TASKS-done.md). Record browser results in
[section V](#v-awaiting-manual-check).

**Urgent first:** none open. A task marked **[urgent]** goes ahead of
everything else in its section.

**The release:** v1.0 is every task tagged **[1.0]**. It has Blackjack, slots and
Baccarat on the casino floor (`ROADMAP.md` `Q104`). Section L is the critical
path. **Multiplayer (M11)** in [section MP](#mp-optional-multiplayer-open-tables-roadmap-m11)
is prioritized immediately alongside or ahead of remaining v1.0 polish
(`ROADMAP.md` open question 17). **Debug Workbench & Multiplayer Admin (M12)**
in [section AD](#ad-debug-workbench--multiplayer-admin-roadmap-m12) is queued
alongside or after M11 stabilization (`MP43`/`MP44`) without blocking v1.0 solo
launch (`ROADMAP.md` `Q35`–`Q43`). **Damn Simple Casino (`M13`–`M22`)** in
[section CS](#cs-damn-simple-casino-expansion-roadmap-m13m22) follows
`v1.0` with more games (`ROADMAP.md` `D20`–`D29`, `Q50`–`Q176`). It builds on `K5`, `K7`, `L13`, `T6`, `U14`, `U15`,
`U17`, and `X12`.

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
| Debug, bundle & workbench (M12) | `AD18`, `AD1`, `AD2`, `AD3`, `AD4`, `AD5` | `DialogFactory`, `DialogStyles`, `DebugDialogs`, `DebugManager`, `CardVisualizer`, `eslint.config.js`, `index.ts`, `GameScene`, `src/ui/workbench/`, `src/debug/`, `src/online/OnlineClient.ts` |
| Storage | `U6` | `GameStorage`, `PlayerFunds`, and their tests |
| Build | `G6`, `K8` | webpack configs, `ci.yml`, `package.json`, `.gitignore`, git hooks |
| Service worker | `U11` | `sw.js`, `eslint.config.js`, `package.json` |
| Bootstrap and settings | `U12` | `index.ts`, `SettingsUI` |
| Table UI | `K1`, `U1` | `BaseUI`, `GameUI`, `NavigationUI`, `BettingUI`, `StatusUI`, `ActionColumnUI`, `SeatHudUI`, `BetVisualizer` |
| Docs | `W5` | `docs/`, `CHANGELOG.md` |
| Cleanup | `K3` once section L is done | `CardVisualizer`, `CardMeshFactory`, `CardTextureCache`, `Card`, and general tree cleanup |
| Server & Admin API (M11, M12) | `AD6`, `AD7`, `AD8`, `AD19`, `AD9`, `AD10`, `AD11`, `AD12` | `server/src/config.ts`, `server/src/db/`, `server/src/http/`, `server/src/ws/`, `src/multiplayer/` |
| Admin Panel UI & E2E (M12) | `AD13`, `AD14`, `AD15`, `AD16`, `AD17` | `src/admin/`, `index.ts`, `StatusUI.ts`, `src/online/`, `webpack.common.js`, `e2e/`, `docs/` |

`T10`, `T11` and `T12` touch nothing shared. A task's own "Depends on" still applies.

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
| The house rules in words | `src/game/rules/HouseRulesText.ts` |
| A card's identity and flip | `src/game/Card.ts` |
| The shoe, shuffle, draw, debug cards | `src/game/Deck.ts`, `src/game/HandManager.ts` |
| Round flow, bets, insurance, settlement | `src/game/GameActions.ts`, `src/game/actions/` (`DealingSequencer.ts`, `PlayerActions.ts`, `DealerAI.ts`, `RoundSettlement.ts`) |
| The facade the UI holds, hands, scores | `src/game/BlackjackGame.ts` |
| State and result enums | `src/game/GameState.ts` |
| Casino rooms, doorways, stations and room colours | `src/casino/floor/casino-map.json`, `casual-floor.json`, `CasinoMap.ts` (its format), `MapChecker.ts` (what is wrong with a map) |
| The casino map editor | `src/casino/editor/` (the map, undo and drafts), `src/editor/` (the page), `scripts/map-file-server.js` (saving) |
| What kinds of station there are, with their names, sizes and models | `src/casino/floor/StationKinds.ts`, `src/scenes/floor/StationShells.ts` (draws them) |
| The regional style of a room: carpet, panelling, ceiling, signs | `src/scenes/floor/RoomStyles.ts` |
| The shape of casino rooms, their walls, doorways and corners | `src/casino/floor/FloorOutline.ts`, `FloorPath.ts`, `FloorSurfaces.ts` (what is drawn), `src/scenes/floor/RoomShells.ts`, `OutdoorShells.ts` |
| Casino floor plan, walking, routes and station triggers | `src/casino/floor/` |
| How balls and discs roll, bounce and drop | `src/casino/motion/FlatMotion.ts`, `FlatSurface.ts` (what a table is made of) |
| Matches: seats, turns, the computer, players who drop out | `src/core/Match.ts` (what a game has to answer), `src/multiplayer/MatchTableRun.ts` (the table), `src/games/SoloMatchSession.ts`, `src/online/OnlineMatchSession.ts` |
| The scene and panels that all matches share | `src/scenes/matches/` (`MatchBoard.ts` is what a game brings), `src/ui/MatchUI.ts`, `MatchMessages.ts`, `MatchDialogs.ts` |
| Aiming and shooting with a cue or a finger | `src/scenes/cues/`, `src/games/HandSway.ts` |
| Pool, darts or crokinole | `src/games/<id>/rules/` (rules, computer player, words), `src/scenes/<id>/` (the board) |
| Slot reels, pay tables and spins | `src/games/slots/rules/`, `src/games/slots/SoloSlotSession.ts` (saving) |
| The slot machine a player sits at | `src/scenes/SlotScene.ts`, `src/scenes/slots/` (cabinet, art, wheels, handle and lamps), `src/ui/SlotUI.ts`, `SlotMessages.ts` (what it says) |
| The touch screen slot machine | `src/scenes/TouchSlotScene.ts`, `src/scenes/touchslot/`, and what it shares with the others in `src/scenes/slots/` |
| Baccarat rules, bets and saving | `src/games/baccarat/rules/`, `src/games/baccarat/SoloBaccaratSession.ts` (saving), `BetSlip.ts` (chips before the deal) |
| The Baccarat table a player sits at | `src/scenes/BaccaratScene.ts`, `src/scenes/baccarat/` (layout, felt, cards and their timing), `src/ui/BaccaratUI.ts`, `BaccaratMessages.ts` (what it says) |
| The Craps table a player sits at | `src/scenes/CrapsScene.ts`, `src/scenes/craps/` (layout, felt, dice and camera), `src/ui/CrapsUI.ts`, `CrapsMessages.ts` (what it says) |
| Shaking and throwing with a mouse or a finger | `src/core/dice/Toss.ts` (what counts as a flick), `src/scenes/components/HandGrip.ts` |
| Dice, drawn | `src/scenes/components/DieShape.ts`, `DiceVisual.ts` |
| The row of buttons under slots, Baccarat and Craps | `src/ui/ButtonBar.ts`, `ButtonBarLayout.ts` (sizes), `FeltTableUI.ts`, `FeltBarLayout.ts` (what Baccarat and Craps share) |
| The shape of a table with rounded ends | `src/scenes/floor/RoundEndedTable.ts` |
| Rolling dice, and how a die tumbles | `src/core/dice/` |
| Sic Bo and Cho-Han bets | `src/games/dice/rules/` |
| Craps bets and rules | `src/games/craps/rules/` (`CrapsText.ts` puts them into words), `src/games/craps/BetSlip.ts` (where a chip goes), `CrapsRoll.ts` (what a roll did) |
| Rules that players can change | `src/core/RuleOptions.ts` (how a game lists them), then each game's list, such as `CrapsRules.ts`, and `src/ui/RulePicker.ts` (how players choose) |
| What games with shared bets have in common: stakes, a player's place at the table | `src/core/SharedBets.ts`, `src/games/SharedBetSession.ts`, `SoloSharedBetSession.ts` (in the page, with saving), `src/online/OnlineSharedBetSession.ts` (on the server) |
| Other players at a table with betting spots | `src/ui/TableCompany.ts` (in words), `src/scenes/components/FeltSeats.ts`, `FeltBets.ts` (their chips) |
| What players read when a connection drops | `src/ui/ConnectionNotice.ts` |
| Poker hands, side pots and splits | `src/games/holdem/rules/` |
| Funds | `src/game/PlayerFunds.ts` |
| Money in cents, odds, and the solo wallet all games share | `src/core/Money.ts`, `src/core/storage/CasinoWalletStorage.ts` |
| Save/load, localStorage keys, migration | `src/game/GameStorage.ts`, `src/game/SavedRound.ts` (checks a saved round) |
| Boot, engine, scene switching, settings wiring | `src/index.ts` |
| Which file each game loads from | `src/games/GameFiles.ts` |
| Scene composition | `src/scenes/GameScene.ts` |
| Settings panel | `src/ui/SettingsUI.ts`, `src/ui/SettingsModel.ts` (which tabs) |
| Card meshes, layout, deal/flip animations | `src/scenes/components/CardVisualizer.ts`, `CardMeshFactory.ts`, `CardTextureCache.ts`, `CardImageLoader.ts`, `CardLayout.ts`, `CardAnimator.ts`, `CardDrawOrder.ts` |
| The shape and timing of a deal | `src/scenes/components/DealMotion.ts`, `src/Constants.ts` (`DEAL_*`) |
| Table, lights, camera | `src/scenes/components/TableModel.ts` (the Blackjack table itself), `TableEnvironment.ts` (what is round it), `TableGeometry.ts`, `TableLights.ts` (for Baccarat too) |
| Casino floor, drawn | `src/scenes/CasinoFloorScene.ts`, `src/scenes/floor/` |
| Sitting down from the casino floor and standing up | `src/scenes/CasinoFloorScene.ts`, `src/scenes/floor/CameraGlide.ts`, `SeatMemory.ts` (which seat a reload goes back to), `src/ui/FloorUI.ts`, `src/index.ts` (`openFloorTable`) |
| The sign at a station, and each game's rules | `src/casino/floor/StationKinds.ts` (what each game is), `src/ui/GameRules.ts` (how to play it), `src/ui/StationSignLayout.ts` (sizes), `StationSignArt.ts` (the painting), `src/ui/factories/StationSign.ts` (words and buttons), `src/ui/GameRulesDialog.ts` |
| The Cashier at the Concierge | `src/ui/Cashier.ts` (seat timer and return), `src/ui/CashierServices.ts` (chips, rules and recovery), `src/multiplayer/TableEngine.ts` (reservation) |
| The floor map, and links to a game | `src/casino/floor/FloorDirectory.ts` (what it lists), `src/ui/FloorMapMenu.ts`, `src/ui/TopBarLayout.ts` (the button's size), `openMap` and `takeLinkedGame` in `src/scenes/CasinoFloorScene.ts` |
| Walking the casino floor | `src/casino/floor/FloorWalker.ts`, `FloorTap.ts` (what a tap leads to), `WalkKeys.ts`, `src/scenes/floor/WalkControls.ts` |
| The deck on the table and its height | `src/scenes/components/DeckVisual.ts`, `src/scenes/components/DeckStack.ts` |
| The card back design | `src/scenes/components/CardBackTexture.ts` |
| Model/view mediation, restoration | `src/scenes/components/GameController.ts` |
| Shared GUI helpers | `src/ui/HudHost.ts` (owns the one texture, Settings and keys), `src/ui/GuiRoot.ts` (makes and scales it), `src/ui/BaseUI.ts` (a layer on it) |
| Colors and look of panels, buttons, and dialogs | `src/ui/Theme.ts`, `src/ui/factories/ThemedControls.ts`, `src/ui/factories/DialogStyles.ts` |
| UI composition | `src/ui/GameUI.ts` |
| Funds, bet, scores, result text | `src/ui/StatusUI.ts`, `src/scenes/components/TableStatusDisplay.ts`, `TableStatusModel.ts`, `TableStatusArc.ts` |
| Welcome sign, Sit Down and Settings | `src/ui/NavigationUI.ts`, `src/ui/factories/WelcomeSign.ts`, `src/ui/WelcomeSignLayout.ts`, `src/ui/WelcomeSignArt.ts` |
| Bet chips, gestures and confirmation | `src/ui/BettingUI.ts`, `src/ui/BetSlip.ts`, `src/ui/BetChips.ts`, `src/ui/factories/ChipControl.ts`, `src/ui/PressGesture.ts` |
| Betting spots on the felt | `src/scenes/components/FeltBets.ts`, `FeltZoneLayout.ts`, `FeltFraming.ts` (the view), `FeltPrint.ts` (the print) |
| Chips on the table, and where they sit | `src/scenes/components/BetVisualizer.ts`, `ChipMeshes.ts`, `src/scenes/components/BetLayout.ts`, `chipStacks` in `src/ui/BetChips.ts` |
| Action buttons, Leave and replay | `src/game/BlackjackStation.ts`, `src/ui/ActionColumnUI.ts`, `src/ui/ActionButtonLayout.ts`, `src/ui/GameUI.ts` |
| Keyboard shortcuts, screen-reader status | `src/ui/Shortcuts.ts`, `src/ui/Announcer.ts`, `src/ui/HudHost.ts`, `src/index.html` |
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
| Offline assets and installation | `src/sw.js`, `scripts/service-worker-plugin.js`, `src/manifest.webmanifest`, `src/index.html`, `webpack.common.js` |
| Mode-agnostic table session contract | `src/game/TableSession.ts`, `src/game/SoloTableSession.ts` (MP25) |
| Shared multiplayer protocol, chips, shoe & headless table engine | `src/multiplayer/` |
| Which games have online tables, and what each one supplies | `src/multiplayer/OnlineGames.ts`, `TableGame.ts` (the contract), `BlackjackTableGame.ts`, `CrapsTableGame.ts` |
| Online tables where everyone bets on the same cards or dice | `src/multiplayer/SharedBetTableGame.ts`, `SharedBetTableRun.ts` (what happens), `SharedBetTable.ts` (saving), `SharedBetProtocol.ts` (messages) |
| Browser service discovery, networking and online table session | `src/online/` |
| Multi-seat 3D layout & renderer | `src/scenes/components/SeatArcLayout.ts` (MP21), `src/scenes/components/MultiSeatCardVisualizer.ts` (MP22) |
| Self-hosted multiplayer Node service (sibling package at Git root) | `../server/` (`src/db/`, `src/http/`, `src/ws/`, `scripts/`, `Dockerfile`) |
| The published image, server updates and the example Compose file | `../server/deploy/`, `../server/docker-compose.example.yml`, [hosting guide](HOSTING.md) |
| Commit hooks and the secret scan | `../.githooks/`, `scripts/git-hook.js`, `scripts/secret-scan.js`, `scripts/find-program.js` |
| CI and documentation at Git root | [Workflow](../.github/workflows/ci.yml), [guide index](ENGINEERING.md#7-documentation), [multiplayer testing](LOCAL-MULTIPLAYER-TESTING.md), [screenshots](media/) |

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
3. In `src/game/BlackjackStation.ts`, add a command, its session call, and a
   button row with an unused key. Test when it shows and when it is enabled.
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

### Recipe: a new online game

1. Write the rules as one engine in `src/games/<id>/rules/`, without browser or
   server code. Chance and the time come in from outside, so solo runs it too.
2. If every seat bets on the same cards or dice, write a `SharedBetEngine` and pass it to
   `createSharedBetTableGame`, as `CrapsTableGame.ts` does. Its messages are there
   already, so go to step 4. Any other game needs its own `TableGame`
   (`src/multiplayer/TableGame.ts`), as in `BlackjackTableGame.ts`. Finding a table,
   saving, undoing a failed save, repeated requests and running timers are already there.
3. Add its messages, snapshot and private state to `Protocol.ts`. A game refuses
   messages that belong to another one.
4. List it in `OnlineGames.ts`, and its station in `ONLINE_GAMES` in
   `StationKinds.ts`. A test fails if the two differ.
5. Copy any new folder it needs in `server/Dockerfile`.
6. Give the game one scene that plays a session, and make the session from
   `options.onlineClient`, as `CrapsScene.ts` does (`D28`). With shared bets that is
   `OnlineSharedBetSession` if there is a client and `SoloSharedBetSession` if not. Connecting,
   reconnecting, repeated requests and the Cashier are there already. Show what
   `session.online` has if it is not null: seats, chips, the clock and the connection.
7. Load the scene in `GameFiles.ts`, and give its file a budget in `scripts/check-bundle.js`.
8. Test the session against the real engine with `servedTable.ts`, and play it in two browsers,
   as `e2e/craps-online.spec.ts` does. `LocalMultiplayerStack.start` takes the cards and dice.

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

All tasks in section L are archived in `archive/TASKS-done.md`.

## G. Go-live pipeline (ROADMAP M6)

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
  Add a deploy workflow that publishes `dist/` to GitHub Pages
  after CI passes. Pages serves over HTTPS, which service workers need, and from
  a subpath, which the relative asset paths already handle.
  - Done when: the public URL plays a round, then works offline after one load.

- [ ] **G8. Link the deployed game from `readme.md`. [1.0] [intern]**
  Depends on `G7`. The clone steps, known issues, license and `CHANGELOG.md`
  links are done. Replace the sentence that calls the public demo planned with a
  link to the game.
  - Done when: a new reader can follow the readme from clone to playing, and the
    link plays a round.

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

## U. Player-facing polish

- [ ] **U1. Verify the settings button clears the funds panel. [1.0] [intern]**
  `fundsPanelRight` in `src/ui/TopBarLayout.ts` keeps the funds panel clear of the
  settings button, and `e2e/floor-map.spec.ts` measures it. Only the check by eye is
  left. Confirm clearance across UI scales and archive the task.
  - Done when: **[needs human]** funds are readable and uncovered at desktop and
    landscape-phone sizes across UI scales.

- [ ] **U6. Remember the currency sign. [intern]**
  `Game.currencySign` resets to `$` on reload. Follow "Recipe: a new persisted
  field". Mark the active button the way `updateQualityButtons` does, and add the
  new key to `clearAllGameData`.
  - Done when: `GameStorage.test.ts` round-trips it, and **[needs human]** the choice
    survives a reload.

- [ ] **U9. Ask portrait phones to rotate. [1.0] [intern]**
  Portrait layout is unusable, and the manifest's `orientation` only applies once
  installed. Add a CSS-only overlay in `src/index.html` under
  `@media (orientation: portrait) and (max-width: 900px)`.
  - Done when: **[needs human]** a portrait phone sees the prompt, and landscape and
    desktop do not.

- [ ] **U11. Add real app icons. [1.0] [intern]**
  The manifest has one SVG marked `any maskable`, and iOS needs a PNG. Add 192px and
  512px PNGs, a separate maskable icon with safe padding, and an `apple-touch-icon`
  link. Add them to `APP_SHELL`.
  - Done when: Chrome DevTools' Application > Manifest shows no icon warnings.

- [ ] **U12. Explain a missing WebGL. [intern]**
  `Game.showError` prints the raw engine error. When `Engine` fails, tell the player
  in plain words that their browser or device needs WebGL.
  - Done when: **[needs human]** a browser with WebGL disabled shows the message.

## T. Tests

Good first tasks: you read real code and cannot break the game. If a test finds a
bug, do not fix it in the same commit; note it under **Found while working**.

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

- [ ] **T11. Measure every pure module. [junior] [agent]**
  `collectCoverageFrom` in `jest.config.js` names files one by one, so new code is left
  out until someone adds it. On 2026-12-24 it left out all of `src/casino/`,
  `src/games/` and `src/online/`, four files in `src/game/`, and tested modules in
  `src/ui/` and `src/scenes/`. They are tested, but nothing would notice a drop.
  Measured that day, as statements / branches: `casino/floor` 99.4 / 97.4,
  `casino/editor` 97.0 / 90.2, `games/*/rules` 100 / 97.9 or more, `online` 88.8 / 75.6.
  - Collect whole folders for `src/game/`, `src/games/*/rules/`, `src/casino/` and
    `src/online/`. Keep naming files in `src/ui/` and `src/scenes/`, where most need a
    browser, and add the tested ones that are missing, such as `BetSlip`, `Shortcuts`,
    `SettingsModel`, `CardDrawOrder` and `SeatCamera`.
  - Give `src/casino/`, `src/games/` and `src/online/` thresholds of their own, so that
    their high numbers cannot hide a drop elsewhere. Use new measurements, rounded down.
  - Done when: `npm run test:coverage` passes, and no existing threshold is lower.

- [ ] **T12. Pin two casino money rules with tests. [junior] [agent]**
  Read: `SlotSpin.test.ts`, `PotManager.test.ts`, `ROADMAP.md` `Q102`.
  - `evaluateStops` splits the stake evenly over a machine's lines. The whole-cents test
    puts the same win on every line, so fractions could add back up to a whole number.
    Check for each machine that `CENTS_PER_CHIP` divides by its number of lines.
  - `buildPots` returns an unmatched bet even to a player who folded (`Q102`), but only
    ties between folded players are tested. Test one folded player who bet the most, and
    check `uncalled` in the random hands: it goes to the highest bettor, and is exactly
    what they bet above the next highest.
  - Done when: a 9-line machine or a pot that keeps the unmatched bet fails a test.

## K. Cleanup

One file per commit, no behavior change. Good for learning the code.

- [ ] **K1. Delete commented-out code in `NavigationUI`. [intern]**
  Also remove the `onNewGameRequest` constructor parameter it never uses, and its
  argument in `GameUI`.
  - Done when: the file has no commented-out code and the gates pass.

- [ ] **K3. Remove edit-history comments. [intern] [agent]**
  Delete `*** ADDED ***`-style markers (22 on 2026-11-01) and file headers such as
  "No changes needed here" or a wrong path like `// src/ui/navigationui-ts` (11
  files). Git holds the history (`ENGINEERING.md` section 4).
  - Done when: `rg '\*\*\* ?(ADDED|FIXED|NEW|USE|CORRECTED|IMPORT)' src` is empty.

- [ ] **K8. Audit and trim unused Babylon packages from runtime `dependencies`. [intern] [agent]**
  Depends on `G5`, `K5`, `G13`. `DamnSimple-Blackjack/package.json` lists
  `@babylonjs/loaders` and `@babylonjs/materials` under runtime `dependencies`
  with zero imports in `src/`, while `@babylonjs/inspector` (in `devDependencies`)
  declares them in `peerDependencies`. Confirm zero `src/` imports with `rg`, test
  moving them to `devDependencies` (or removing them only if clean `npm ci` under
  Node 24 and `DebugManager.toggleInspector()` both succeed without peer-dependency
  errors), and record `dist/bundle.js` size before and after.
  - Done when: runtime `dependencies` holds only packages production ships, clean
    `npm ci`, `npm run build`, and dev Inspector loading succeed, and all gates
    pass.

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
offline solo game ([M11](ROADMAP.md#m11-optional-multiplayer-open-tables-in-progress) and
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

Tasks `MP24`–`MP29` and `MP43` are archived in [TASKS-done.md](archive/TASKS-done.md).

### Private tables

- [ ] **MP48. Let players start a private table with a join code. [senior]**
  Take it after `CS75` and before `CS76`, which adds a choice of rules (`Q142`).
  Depends on: `CS67`. Read: `src/multiplayer/SeatRegistry.ts`, `src/multiplayer/Protocol.ts`, `server/src/ws/WsServer.ts`, `server/src/db/TablePersistence.ts`, `src/ui/FloorUI.ts`, `AGENTS.md` Directive 3, `ROADMAP.md` `Q119`, `Q120`, `Q196`.
  - On the sign at a table, and in the floor map, one **Play Online** button replaces **Join an open table**. It opens a card with three choices: join an open table, start a new table, or enter a code. On the floor, `R` goes straight to starting a new table (`Q196`).
  - Starting a new table has a **Private** switch, off by default. With it on, a second option, **Share code with other players at table**, appears, also off by default.
  - While sharing is off, only the player who started the table sees the code. Once they give up their seat, everyone at the table sees it, and so does anyone who joins later. A dropped connection does not count as leaving while the seat is held.
  - Today `SeatRegistry` picks the table and opens one only when none has room. Let the first message say which of the three the player wants. Seating by itself must never pick a private table, and neither may `findJoinTargetTable`, which repeats that choice.
  - The server makes the code at random and keeps it with the table, so it survives a restart. A table saved before this is an open one. The code goes only to those allowed to see it, in their private state, and never into a public snapshot, a log or an address.
  - Limit how often one player or address may try a code. A wrong code, a full table and a closed table each get a plain message, and none of them seats the player elsewhere.
  - A player who drops or reloads returns to their seat without the code. A private table closes like any other when it is empty, and its code then stops working.
  - Show the code at the table with a Copy button, to those who may see it.
  - Done when: server tests cover all of the above, two browsers meet at a private table while a third who joins an open table is seated elsewhere, a screen reader and the keyboard can do all of it, and **[needs human]** the card and the code are easy to use on a landscape phone.

### Stage 5. Security, CI, container packaging, backups, load testing & hosting guide

Tasks `MP30`–`MP34`, `MP44`, `MP46` and `MP47` are archived in [TASKS-done.md](archive/TASKS-done.md).

## AD. Debug workbench & multiplayer admin (ROADMAP M12)

Standardizes the existing dev-only `DebugManager` into a collapsible tabbed
Googie workbench (Solo + Online) and adds an opt-in, token-authenticated,
audited Multiplayer Admin panel over the same shell (`ROADMAP.md` M12,
`D18`–`D19`, `Q35`–`Q43`). Keep `src/debug/` strictly dev-only
(`NODE_ENV !== "production"`, preserving `D10`, `L11`, `G5`), keep
`src/admin/` lazy-loaded with zero HUD clutter for normal players, and keep
destructive server actions graceful by default per Directive 3.

The tasks were checked against the code on 2026-12-20, which added `AD18`–`AD20`.
Three facts shape them:

- The workbench is plain HTML over the canvas, like today's debug dialogs, so
  it can carry ARIA roles and keyboard focus. It imports no `@babylonjs/*`
  module, so the lazy admin chunk can reuse it without the engine.
- A released guest comes straight back unless a message tells the client to
  stop, and a new message type needs no `PROTOCOL_VERSION` bump. `CONTEXT.md`
  section 3 (`src/online/`) says why.
- An admin change to a table runs inside that table's `TableActor`, and its
  audit row commits in the same SQLite transaction as the table and ledger
  (`AD19`).

**Order of work.** The lane table gives the order inside a lane, and "Depends
on" gives the rest. Across the lanes:

- The multiplayer fixes precede `AD6`. The debug bundle work can proceed in
  parallel with the server lane.
- The server lane is the longest chain and sets the finish date. `AD8` and
  `AD19` carry its M12 risk, because they move chips and seats.
- `AD1` blocks both the debug tabs (`AD2`) and the admin panel (`AD13`), and a
  person has to look at it. Take it as soon as `AD18` lands.
- `T6` and `L13` belong to the Storage lane. Finish `T6` before `AD4`.

### Stage 1. Shared workbench shell & client debug modernization (dev-only)

- [ ] **AD18. Keep debug-only code and styles out of the production bundle. [junior] [agent]**
  Depends on: `G5`. Read: `src/scenes/GameScene.ts`, `src/debug/MultiSeatPreview.ts`, `src/ui/factories/DialogStyles.ts`, `src/ui/factories/RecoveryDialog.ts`, `ROADMAP.md` `D10`.
  - **Files:** edit `src/scenes/GameScene.ts`, `src/debug/DebugManager.ts`, `src/ui/factories/DialogStyles.ts`, `src/ui/factories/DialogFactory.ts`, `src/ui/factories/RecoveryDialog.ts`, `scripts/check-bundle.js`; create `src/debug/DebugStyles.ts`.
  - **Spec:**
    - `GameScene` imports `../debug/MultiSeatPreview` statically, so the preview overlay ships in production: a production build on 2026-12-20 contains `MultiSeatPreviewUI`. Load it the way `DebugManager` is loaded, with a dynamic `import()` inside a `process.env.NODE_ENV !== "production"` branch. `showMultiSeatPreview` does nothing in production.
    - The `.debug-prompt-*` classes are misnamed: `RecoveryDialog` uses them for the player's recovery-code dialogs. Rename them to `.bj-prompt-*` in `DialogStyles`, `DialogFactory` and `RecoveryDialog` first, and leave those rules in `DialogStyles.ts`.
    - Then move every rule that only `DebugDialogs` uses to `src/debug/DebugStyles.ts`, injected by `DebugManager`, so production ships no debug CSS. That is the remaining `.debug-*` rules, `#blackjack-debug-*`, `.deck-inspector-grid`, and the dealt and discarded card animations with their reduced-motion rules.
    - Add `MultiSeatPreviewUI` and `debug-menu-button` to the strings `scripts/check-bundle.js` forbids.
  - **Done when:** the bundle check passes on a production build; under `npm start`, `?previewSeats=7`, `debug.previewMultiSeatTable()` and the debug dialogs still work; and screenshots of the recovery-code dialogs match before and after.

- [ ] **AD1. Build reusable collapsible tabbed Googie Workbench shell. [junior]**
  Read: `src/ui/Theme.ts`, `src/ui/factories/DialogStyles.ts`, `src/ui/factories/DialogFactory.ts`, `ROADMAP.md` `D18`, `Q36`.
  - **Files:** create `DamnSimple-Blackjack/src/ui/workbench/` (`WorkbenchTypes.ts`, pure `WorkbenchState.ts`, `WorkbenchStyles.ts`, `WorkbenchShell.ts`) and `src/ui/workbench/__tests__/WorkbenchState.test.ts`; edit `docs/TOOLS.md` section 3 and `docs/CONTEXT.md` ("Debug manager") for the new storage key.
  - **Spec:**
    - Collapsible right-side drawer with tab strip, inline form rows, search/filter bar, toast notifications, and destructive/typed confirmation modal (replacing fragile hover-cascading submenus).
    - Build it in HTML, not Babylon GUI, and import no `@babylonjs/*` module: the production admin chunk (`AD13`) reuses it. `WorkbenchStyles.ts` injects the shell's own stylesheet from `Theme`, as `DialogStyles` does, so the main bundle gains no CSS.
    - Tabs are data. The shell takes a list of tab descriptors (id, title, render into a container, dispose), so a new tab is one entry.
    - Pure `WorkbenchState.ts` manages open/collapsed state, active tab, and pinned pop-outs. It loads and saves through an injected store under one key outside `damnSimpleBlackjack_*`, which replaces `blackjack_debugMenuVisible`. Its test runs in Jest's `node` environment.
    - Keyboard accessibility (`Escape` closes modal then drawer, `Tab` traversal, ARIA roles/labels), `prefers-reduced-motion` support, and responsive sizing across desktop and landscape phone viewports.
  - **Done when:** `WorkbenchState.test.ts` passes and **[needs human]** the shell renders cleanly at desktop and landscape-phone sizes across reduced motion and keyboard navigation.

- [ ] **AD2. Make `DebugManager` mode-aware and add dev keyboard/pill triggers. [junior] [agent]**
  Depends on: `K6`, `AD18`, `AD1`. Read: `src/scenes/GameScene.ts`, `src/debug/DebugManager.ts`, `docs/TOOLS.md` section 2, `ROADMAP.md` `Q35`, `Q36`.
  - **Files:** edit `src/scenes/GameScene.ts`, `src/debug/DebugManager.ts`; create `src/debug/DebugContext.ts`, `src/debug/SoloDebugCommands.ts`, `src/debug/WorkbenchShortcuts.ts`; add tests under `src/debug/__tests__/`.
  - **Spec:**
    - `DebugManager`'s constructor takes a `BlackjackGame` and a `CardVisualizer`, which an online scene does not have, and the file is near 1,000 lines. Add a `DebugContext` union keyed by `mode`: `"solo"` carries the `BlackjackGame` and `CardVisualizer`; `"online"` carries the `OnlineClient`, `OnlineTableSession` and `MultiSeatCardVisualizer`. `DebugManager` takes the context and owns the workbench.
    - Move the solo console commands into `SoloDebugCommands.ts` under their current names, so `window.debug.*` as `TOOLS.md` documents it still works in solo. An online session gets `window.debug` with the workbench toggles until `AD5` adds more. Every file stays under 800 lines.
    - Load `DebugManager` in `GameScene.initializeOnlineSession` as `initializeSoloSession` already does, inside the same `process.env.NODE_ENV !== "production"` branch.
    - Wire `` ` `` and `Ctrl+Shift+D` on `window`, ignoring focused `input`/`textarea`/`select`/contenteditable elements, plus a subtle dev-only corner pill and the existing `window.debug.toggleDebugMenu()`. The guard is a pure function in `WorkbenchShortcuts.ts`.
  - **Done when:** shortcut-guard unit tests pass, dev Solo and Online scenes both mount `DebugManager` without throwing, `debug.help()` lists the same solo commands as before, and all client gates pass.

- [ ] **AD3. Port Solo Scenarios, visual Card & Hand Builder, and Deck actions into workbench tabs. [junior]**
  Depends on: `AD1`, `AD2`. Read: `src/debug/DebugDialogs.ts`, `src/debug/DebugManager.ts`, `src/game/HandManager.ts`, `ROADMAP.md` `Q40`.
  - **Files:** create `src/debug/tabs/ScenariosTab.ts`, `src/debug/tabs/CardsTab.ts`; edit `src/debug/DebugDialogs.ts`, `src/debug/DebugManager.ts`, `src/debug/SoloDebugCommands.ts`, `src/debug/DebugStyles.ts`.
  - **Spec:**
    - Replace `DebugMenuDialog`'s hover submenus with tabbed workbench controls while keeping optional pop-out `DebugHandDisplayDialog` and `DeckInspectorDialog`.
    - Add visual Card & Hand Builder (target hand, Suit/Rank/Face-Up pickers, Add/Flip/Clear), one-click presets (Normal, Natural BJ, Split 8s, Split Aces, Soft 17, Dealer BJ, Insurance Offer, Four-Hand Split), Force Outcome, and Deck actions (Inspect, Reshuffle, All 2s).
    - Presets are rows in one table over the existing scenario setup and `HandManager.findAndDrawCard`, not one method each.
    - Delete the obsolete hover-submenu code from `DebugMenuDialog` and its `.debug-submenu*` rules.
  - **Done when:** all gates pass and **[needs human]** every preset, card builder action, and pop-out inspector works cleanly in dev Solo play.

- [ ] **AD4. Add Funds/RulesConfig, Visuals/Perf Diagnostics, and Save Inspector debug tabs. [junior]**
  Depends on: `AD1`, `AD2`, `AD20`, `T6`. Read: `src/game/rules/RulesConfig.ts`, `src/game/GameStorage.ts`, `src/scenes/components/TableStatusDisplay.ts`, `src/scenes/components/FeltLegend.ts`, `src/debug/MultiSeatPreview.ts`, `ROADMAP.md` `Q40`, `Q42`.
  - **Files:** create `src/debug/tabs/FundsRulesTab.ts`, `src/debug/tabs/VisualsPerfTab.ts`, `src/debug/tabs/PersistenceTab.ts`; edit `src/debug/DebugManager.ts`, `src/scenes/GameScene.ts` (rules override, and auto-hide welcome sign in `showMultiSeatPreview`), `src/scenes/components/TableEnvironment.ts` (felt legend from the game's rules); add unit tests for the rules override and storage fixture loading.
  - **Spec:**
    - **Funds & Rules:** inline funds/bet inputs with quick buttons, `RulesConfig` toggles, and deck count (`1`–`8`). A rules override lives only in workbench state, never in `damnSimpleBlackjack_*` keys. It applies by rebuilding the game scene with the `AD20` constructor. `TableEnvironment` builds the felt legend from the same config; today it calls `buildFeltLegend()` with the default.
    - **Visuals & Perf:** `animationTimeScale` slider, Babylon Inspector toggle, `TableStatusDisplay` 7-tone/burst tester, 6/7-seat preview (auto-hiding the welcome sign), card depth-write toggle, render-order log, and live FPS/mesh/material count readout.
    - **Persistence:** inspect/copy `damnSimpleBlackjack_*` and `dsCasino_*` JSON, load the legacy save fixtures from `T6` (one copy, imported by both), clear round or all keys with confirmation, and reload table. Clearing keeps `dsCasino_mapDraft`, which is unsaved map editor work and not part of a game.
  - **Done when:** unit tests pass and **[needs human]** the three tabs work cleanly on desktop and landscape phone without leaking state into production code or the player's save.

- [ ] **AD5. Add Online Client Debug tab and read-only `OnlineClient` diagnostics. [junior]**
  Depends on: `AD1`, `AD2`. Read: `src/online/OnlineClient.ts`, `src/multiplayer/Protocol.ts`, `ROADMAP.md` `Q40`.
  - **Files:** create `src/debug/tabs/OnlineDebugTab.ts`; edit `src/online/OnlineClient.ts`, `src/debug/DebugManager.ts`; add unit tests for the bounded ring buffer and ping RTT tracking.
  - **Spec:**
    - Add a bounded diagnostic ring buffer of protocol events to `OnlineClient`. It stays off until the debug tab turns it on, so production keeps no history.
    - The client sends no `ping` today. Add an on-demand Measure RTT that sends one `ping` and times its `pong`. A `pong` carries no request id, so allow one ping in flight.
    - Show connection state, `guestId`, `tableId`, `seatIndex`, `seq`, phase, and countdown, plus collapsible JSON viewers for snapshot and private state.
    - Provide a filterable protocol event log (Pause/Clear), Force Resync (`request_snapshot`), and Simulate Socket Drop, which closes the socket through the normal loss path so the reconnect logic runs.
  - **Done when:** ring-buffer/RTT unit tests pass and **[needs human]** inspecting an active online session, resyncing, and simulating a drop work smoothly in dev.

### Stage 2. Server admin auth, SQLite audit trail & operational API (`server/` & `src/multiplayer/`)

- [ ] **AD6. Add admin config, migration v4 (`admin_sessions`, `admin_audit_log`), and `AdminRepository`. [junior] [agent]**
  Read: `server/src/config.ts`, `server/src/db/migrations.ts`, `server/src/db/GuestRepository.ts`, `ROADMAP.md` `D19`, `Q37`, `Q39`.
  - **Files:** edit `server/src/config.ts`, `server/src/db/migrations.ts`; create `server/src/db/AdminRepository.ts` and `server/src/db/__tests__/AdminRepository.test.ts`.
  - **Spec:**
    - Add optional `ADMIN_TOKEN` (admin disabled when unset; when set, boot fails below 32 characters), `ADMIN_SESSION_TTL_HOURS` (default `8`), and `ALLOW_MP_DEBUG_CHEATS` (default `false`; throw on boot if `true` when `NODE_ENV === "production"`).
    - Add forward-only SQLite migration v4 creating `admin_sessions` (SHA-256 hashed tokens, expiry, revocation) and `admin_audit_log` (timestamp, action, target, reason, admin session id, client IP, redacted metadata). The admin session id is a random id, never the token or its hash.
    - Implement `AdminRepository`: compare the SHA-256 digests of the submitted and configured tokens with `crypto.timingSafeEqual`, create/validate/revoke/prune sessions, and append and page through audit rows. Expose the audit insert so `TablePersistence` can write it inside a table commit (`AD19`).
  - **Done when:** config and `AdminRepository` tests pass, including boot refusal for `ALLOW_MP_DEBUG_CHEATS=true` in production and for a short `ADMIN_TOKEN`.

- [ ] **AD7. Add admin cookie auth, login/logout/me routes, rate limiting, and redacted log ring buffer. [junior] [agent]**
  Depends on: `AD6`. Read: `server/src/http/HttpServer.ts`, `server/src/http/SessionCookie.ts`, `server/src/http/RateLimiter.ts`, `server/src/RedactedLogger.ts`, `ROADMAP.md` `Q32`.
  - **Files:** create `server/src/http/AdminCookie.ts`, `server/src/http/AdminRouter.ts`, and tests; edit `server/src/http/HttpServer.ts`, `server/src/http/RateLimiter.ts`, `server/src/RedactedLogger.ts`, `server/src/index.ts`.
  - **Spec:**
    - `HttpServer.dispatch` hands every path under `/api/admin/` to `AdminRouter` before its exact-path switch; `AdminRouter` matches its own routes and path parameters. When `ADMIN_TOKEN` is unset, every `/api/admin/` path returns `404`, login included.
    - Add `POST /api/admin/login`, `POST /api/admin/logout`, and `GET /api/admin/me` (returning capabilities including `mpDebugCheats`), enforcing `isOriginAllowed`, `Cache-Control: no-store`, and dedicated per-IP + global brute-force rate-limit categories in `RateLimiter`.
    - Issue a host-only `dsb_admin_session` cookie with `HttpOnly; SameSite=Strict`, `Secure` per `config.cookieSecure`, and no `Path` attribute. Behind a proxy that strips a subpath prefix (`Q32`), the browser sees `/<prefix>/api/admin/...`, so `Path=/api/admin` would never be sent back. Without `Path`, the browser scopes the cookie to the login URL's directory, which is right in both layouts.
    - `RedactedLogger` redacts admin tokens and cookies (test it), keeps a bounded in-memory ring buffer of recent redacted records, and lets `AD11` change its level at runtime.
  - **Done when:** HTTP and security tests prove `404` when unconfigured, rate limiting, cookie flags with no `Path`, constant-time login, and log redaction.

- [ ] **AD8. Add pure shared headless `TableAdmin.ts`, `server_notice` and `seat_released`. [senior] [agent]**
  Depends on: `MP43`. Read: `src/multiplayer/TableTypes.ts`, `src/multiplayer/TableEngine.ts` (`requestLeave`, `markSeatLeaving`, `seatGuest`), `src/multiplayer/TableShared.ts` (`openBettingWindow`), `src/multiplayer/TableRoundFlow.ts` (`runDealerAndSettle`), `src/multiplayer/TableSerializer.ts`, `src/multiplayer/SeatRegistry.ts`, `src/multiplayer/Protocol.ts`, `ROADMAP.md` `D19`, `Q38`, `Q41`.
  - **Files:** create `DamnSimple-Blackjack/src/multiplayer/TableAdmin.ts` and `__tests__/TableAdmin.test.ts`; edit `TableTypes.ts`, `TableEngine.ts`, `TableShared.ts`, `TableSerializer.ts`, `SeatRegistry.ts`, `Protocol.ts`, `MultiplayerBoundary.test.ts`; edit `server/src/ws/WsServer.ts` to route joins through the registry.
  - **Spec:**
    - **Drain:** add `isDraining` to `TableRecord` (serializer default `false`) and `setTableDraining(table, draining, nowMs)`. New guests never land on a draining table; seated guests still reconnect to it. When a draining table would open its next betting window, it releases every seat and enters `Empty` instead, so it retires on the normal empty-table path and its players' clients reconnect to another table.
    - **Drain by phase:** in `Betting` the open window runs out and any bets play to settlement. In `Idle` nobody is connected and nothing is staked, so release every seat at once; otherwise the first guest to reconnect would open a window and lose the seat they came back to. In `Empty` nothing changes, and the table retires on its timer.
    - **Routing:** `SeatRegistry` skips draining tables and gains `setMaxTables`, `setJoinPaused` and `removeTable`. A join pause refuses new seats but never a seated guest's reconnect (Directive 3). `WsServer.findJoinTargetTable` duplicates the registry's choice of table today; it asks the registry instead.
    - **Kick (`adminRemoveSeat`):** reuse the leave path rather than adding a flag. With no live wager the seat is released now. With one, it is marked `leaving`: `onSeatLeaving` and `seatForfeitsTurns` stand its hands, and settlement pays and releases it, so nothing is forfeited that a voluntary leave would keep. Mark the seat `removedByOperator` (serializer default `false`) so the actor can tell that guest's client, even after a reconnect before the release (`Q41`).
    - **Kick and reconnect:** `seatGuest` sets any seat it finds back to `occupied`, so today a reconnect cancels a `leaving` seat. For a `removedByOperator` seat it updates the connection but keeps `leaving`. A voluntary leave keeps today's behavior.
    - **Force-close (`adminVoidRound`):** return refund `ledgerDeltas` for every stake not yet settled: `seat.betChips` placed during `Betting`, each hand's `betChips` (which already includes a double) while its `payoutCents` is `null`, and `insuranceCents` while `insurancePayoutCents` is `null`. Settled payouts stay. Add refund kinds to `LedgerKind` with deterministic entry ids.
    - **Advance (`adminExpireDeadline`):** set the phase deadline to now and run `advanceTimers`. This one function serves Advance Timer (`AD9`) and the Skip Phase cheat (`AD12`).
    - **Protocol:** add `server_notice` (a message, or `null` to clear) and `seat_released` (`reason: "operator"`) to `ServerMessage`. Old clients drop unknown types, so `PROTOCOL_VERSION` stays.
  - **Done when:** `TableAdmin.test.ts` proves that a force-close in every phase leaves each guest with their pre-round balance plus any payout already settled, to the cent; a kicked seat with a live wager settles before it is released, and a reconnect does not cancel the kick; a draining table seats no new guest, and retires from `Betting`, mid-round and `Idle`; `TableSerializer` loads a snapshot without the new fields; and the client, server and boundary suites pass.

- [ ] **AD19. Run admin mutations through `TableActor` and commit their audit rows atomically. [senior] [agent]**
  Depends on: `AD6`, `AD8`. Read: `server/src/ws/TableActor.ts` (`serialize`, `applyMutation`, `afterCommit`), `server/src/db/TablePersistence.ts`, `server/src/ws/WsServer.ts`.
  - **Files:** edit `server/src/ws/TableActor.ts`, `server/src/db/TablePersistence.ts`, `server/src/ws/WsServer.ts`; add tests.
  - **Spec:**
    - `TableActor` has no entry point for an operator's change. Add one that runs a pure admin mutation inside `serialize`, commits it, and returns the outcome to the caller. A failed commit restores the snapshot, as `applyMutation` does, and writes no audit row.
    - `TablePersistence.commitTableMutation` takes an optional audit entry and writes it in the same transaction as the table and its ledger deltas.
    - After a kick commits, send `seat_released` to that guest's connections, and again when a connection for a `removedByOperator` seat joins. Send it before `pushPrivateStates` runs: that closes a released guest's connection with `left_table`, and a message sent after it is lost.
    - Force-close commits the refunds, deletes the table row and writes the audit row in one transaction. Then it removes the table from the registry, disposes the actor, sends a `server_notice`, and closes the sockets so the clients reconnect to another table.
  - **Done when:** tests show that a failed commit leaves no audit row and no partial refund, that `seat_released` goes out only after its commit and before the `left_table` close, and that force-close refunds exactly once and leaves no table row.

- [ ] **AD9. Wire Admin overview, table inspector, lifecycle, and seat moderation endpoints. [junior] [agent]**
  Depends on: `AD7`, `AD19`. Read: `server/src/http/AdminRouter.ts`, `server/src/ws/TableActor.ts`, `server/src/ws/WsServer.ts`, `src/multiplayer/TableViewBuilder.ts`.
  - **Files:** edit `server/src/http/AdminRouter.ts`, `server/src/ws/WsServer.ts`, `server/src/index.ts`; add integration tests.
  - **Spec:**
    - Add `GET /api/admin/overview` (uptime, active tables, connected sockets, seated guests, RSS memory, DB size, protocol/config summary).
    - Add `GET /api/admin/tables` and `GET /api/admin/tables/:tableId`, built on `buildPublicSnapshot` so the hole card and the shoe stay hidden in every environment, plus operator fields (guest ids, connection status, live wager, draining). Unmasked cards exist only behind the cheat routes (`AD12`, `Q39`).
    - Add `POST /api/admin/tables/:tableId/drain` with `{ draining }` (Resume is the same route), `POST /api/admin/tables/:tableId/advance-timer`, `POST /api/admin/tables/:tableId/force-close` (requires `{ confirm: "CLOSE", reason }`), and `POST /api/admin/tables/:tableId/seats/:seatId/kick`, each through the `AD19` entry point.
    - Record every mutation in `admin_audit_log`.
  - **Done when:** integration tests verify auth checks, masked hole cards, graceful kick with `seat_released`, drain and resume, atomic force-close refunds, and audit rows.

- [ ] **AD10. Wire Admin guest and economy management endpoints. [junior] [agent]**
  Depends on: `AD7`. Read: `server/src/db/GuestRepository.ts`, `server/src/db/TablePersistence.ts`, `server/src/http/AdminRouter.ts`, `ROADMAP.md` `Q43`.
  - **Files:** edit `server/src/http/AdminRouter.ts`, `server/src/db/GuestRepository.ts`, `server/src/ws/WsServer.ts`; add tests.
  - **Spec:**
    - Add `GET /api/admin/guests?q=&limit=&offset=` and `GET /api/admin/guests/:guestId` (including paginated `ledger_entries`).
    - Add `POST /api/admin/guests/:guestId/adjust-balance`. In one transaction it updates the balance and writes a ledger row and the audit row, then calls `WsServer.notifyBalanceChanged`. `ledger_entries` requires `table_id` and `round_id`, so an adjustment uses `table_id = "admin"`, the audit row's id as `round_id`, and kind `admin_adjustment`. Reject a negative resulting balance.
    - Add `POST /api/admin/guests/:guestId/clear-cooldown`, `POST /api/admin/guests/:guestId/revoke-sessions` (DB revoke + live WS `revokeGuestSessions`), and `POST /api/admin/guests/:guestId/revoke-recovery`.
    - After Revoke Sessions, the guest's next connection creates a new guest with starting chips; the old balance returns only through a recovery code. The response says so for the panel's confirmation (`Q43`).
  - **Done when:** tests cover search/pagination, negative-balance rejection, live balance push, session revocation, and audit entries.

- [ ] **AD11. Wire Admin operational controls, audit viewer, and redacted log endpoints. [junior] [agent]**
  Depends on: `AD7`, `AD8`. Read: `server/src/http/AdminRouter.ts`, `server/src/index.ts`, `server/scripts/backup-db.ts`, `server/src/RedactedLogger.ts`.
  - **Files:** edit `server/src/http/AdminRouter.ts`, `server/src/ws/WsServer.ts`, `server/src/index.ts`, `server/src/config.ts`; reuse the backup helper from `MP32`; add tests.
  - **Spec:**
    - Add `POST /api/admin/ops/config` (runtime `maxTables`, `logLevel`, global join pause / maintenance mode). Overrides live in memory, are audited, and reset on restart; the overview shows configured and current values.
    - Add `POST /api/admin/ops/broadcast` (push or clear `server_notice` banners to all connected sockets). Send the active notice to each new connection after `welcome` too. A notice does not survive a restart.
    - Add `POST /api/admin/ops/prune` (expired sessions, old `processed_requests`, expired rate-limit buckets), running the hourly cleanup in `index.ts` moved into one function both call.
    - Add `POST /api/admin/ops/backup`. It writes only to a configured `ADMIN_BACKUP_DIR` (default: a `backups` folder beside `DB_PATH`) under a server-generated timestamped name; the request never names a path. Allow one backup at a time, with a cooldown.
    - Add `GET /api/admin/audit` and `GET /api/admin/logs` (paginated/filtered over redacted entries).
  - **Done when:** tests verify runtime updates, broadcast delivery to current and new connections, backup guard and fixed location, prune counts, audit pagination, and log redaction.

- [ ] **AD12. Add non-production-only server MP debug cheats API. [junior] [agent]**
  Depends on: `AD6`, `AD7`, `AD9`. Read: `src/multiplayer/ServerShoe.ts`, `server/src/ws/TableActor.ts`, `ROADMAP.md` `D19`, `Q39`.
  - **Files:** edit `DamnSimple-Blackjack/src/multiplayer/ServerShoe.ts`; create `server/src/http/AdminDebugRouter.ts` and tests; edit `server/src/http/AdminRouter.ts`, `server/src/index.ts`.
  - **Spec:**
    - Mount `AdminDebugRouter` ONLY when `config.nodeEnv !== "production" && config.allowMpDebugCheats`; return hard `404` otherwise.
    - Add `ServerShoe.stackNextCards` (pure, tested) and routes: `GET /api/admin/debug/tables/:tableId/cards` (unmasked hole card + upcoming shoe), `POST /api/admin/debug/tables/:tableId/shoe/stack`, `POST /api/admin/debug/tables/:tableId/shoe/reshuffle`, and `POST /api/admin/debug/tables/:tableId/skip-phase`. Skip Phase calls `adminExpireDeadline` (`AD8`) through the `AD19` entry point.
    - Log every cheat action to `admin_audit_log`.
  - **Done when:** tests prove each cheat works when enabled in dev/test and returns `404` when disabled or in production.

### Stage 3. Production-safe lazy-loaded MP Admin panel UI (`src/admin/`)

- [ ] **AD13. Build lazy-loaded Admin client, login view, polling controller, `server_notice` banner and `seat_released` handling. [junior] [agent]**
  Depends on: `AD1`, `AD7`, `AD8`. Read: `src/index.ts`, `src/ui/StatusUI.ts`, `src/online/OnlineClient.ts`, `src/online/ClientConfig.ts`, `webpack.common.js`, `ROADMAP.md` `D18`, `D19`, `Q35`–`Q37`, `Q41`.
  - **Files:** create `DamnSimple-Blackjack/src/admin/` (`AdminApiClient.ts`, `AdminController.ts`, `AdminLoginView.ts`, `__tests__/AdminApiClient.test.ts`); edit `src/index.ts`, `src/ui/StatusUI.ts`, `src/debug/DebugManager.ts`, `src/online/OnlineClient.ts`, `src/online/OnlineTableSession.ts`, `src/game/TableSession.ts`, `scripts/bundle-files.js`, `scripts/check-bundle.js`.
  - **Spec:**
    - Dynamically load via `import(/* webpackChunkName: "admin-panel" */ "./admin/AdminController")` on `Ctrl+Shift+A`, `?admin=1`, or `#admin` when multiplayer is configured; mount as a tab inside the dev workbench too. The admin chunk imports no Babylon module.
    - `webpack.common.js` already emits the chunk as `admin-panel.<hash>.js`. `scripts/bundle-files.js` refuses any script beside the bundle that is not named `game-`, so accept `admin-panel.` there and give it a size budget of its own in `check-bundle.js`. Do not name it `game-`: the service worker saves those for offline play, and the panel only works online.
    - `Ctrl+Shift+A` is also a browser shortcut (Firefox opens Add-ons). Call `preventDefault`; `?admin=1` and `#admin` stay the reliable triggers.
    - `AdminApiClient` targets `getMultiplayerServiceUrl()` with `credentials: "include"`.
    - `OnlineClient` accepts `server_notice` and `seat_released`. After `seat_released` it keeps the connection while the hand finishes, then stops through `stopForServerMessage`, as `table_busy` does, once its seat is released. The player sees "An operator removed you from the table." and returns to solo. Join works again at once (`Q41`). `OnlineTableSession` exposes the active notice through `TableSession`, so `StatusUI` renders it in the existing top-center banner without shifting core game controls.
    - Poll every 2.5s only while authenticated, panel open, and tab visible, with manual Refresh and Pause Polling controls; handle `404` and `429` cleanly; never store `ADMIN_TOKEN` in `localStorage`.
  - **Done when:** unit tests pass (including `OnlineClient` stopping its reconnects after `seat_released`), and a production build emits `admin-panel.<hash>.js` as a separate lazy chunk not requested on normal boot, and both bundle checks pass.

- [ ] **AD14. Build Admin Overview KPIs and Live Tables / Seat Moderation tabs. [junior]**
  Depends on: `AD9`, `AD13`. Read: `src/ui/workbench/WorkbenchShell.ts`, `ROADMAP.md` `Q38`, `Q41`.
  - **Files:** create `src/admin/tabs/OverviewTab.ts`, `src/admin/tabs/TablesTab.ts`; edit `src/admin/AdminController.ts`.
  - **Spec:**
    - **Overview:** KPI cards for uptime, active tables, connected sockets, seated guests, RSS memory, DB size, and protocol/config summary.
    - **Tables:** filterable table list with status pills and countdowns, expandable seat/hand drill-down, Drain/Resume toggle, Advance Timer, Kick, and Emergency Force-Close requiring typed `CLOSE` plus a reason.
    - The Kick confirmation says a live wager finishes by auto-stand, then the guest returns to solo and may rejoin. The Force-Close confirmation says unsettled stakes are refunded and players move to another table.
  - **Done when:** all gates pass and **[needs human]** desktop and landscape-phone views display live tables and execute moderation flows clearly.

- [ ] **AD15. Build Admin Guests/Economy, Operations, Audit/Logs, and conditional dev cheats UI. [junior]**
  Depends on: `AD10`, `AD11`, `AD12`, `AD13`. Read: `src/ui/workbench/WorkbenchShell.ts`, `ROADMAP.md` `Q38`, `Q39`, `Q43`.
  - **Files:** create `src/admin/tabs/GuestsTab.ts`, `src/admin/tabs/OpsTab.ts`, `src/admin/tabs/AuditLogsTab.ts`, `src/admin/tabs/MpDebugCheatsSection.ts`; edit `src/admin/AdminController.ts`.
  - **Spec:**
    - **Guests & Economy:** debounced search, balance and paginated ledger drill-down, audited balance adjustment form, Clear Cooldown, Revoke Sessions (its confirmation states the new-guest consequence), and Revoke Recovery Code.
    - **Operations:** runtime `maxTables`, `logLevel`, join pause / maintenance toggle, `server_notice` broadcast/clear, WAL Backup (showing the server's file name), and Prune triggers.
    - **Audit & Logs:** searchable/paginated `admin_audit_log` view and live redacted server log viewer.
    - **Dev Cheats:** render `MpDebugCheatsSection` ONLY when `/api/admin/me` returns `capabilities.mpDebugCheats === true` and `NODE_ENV !== "production"`.
  - **Done when:** all gates pass and **[needs human]** every tab is legible, responsive, and handles errors/rate limits gracefully.

### Stage 4. Hardening, bundle isolation, E2E & documentation

- [ ] **AD16. Enforce bundle isolation and add Playwright E2E for workbench & MP Admin. [senior] [agent]**
  Depends on: `G5`, `AD18`, `AD5`, `AD14`, `AD15`. Read: `scripts/check-bundle.js`, `e2e/`, `docs/LOCAL-MULTIPLAYER-TESTING.md`.
  - **Files:** edit `scripts/check-bundle.js`; create `DamnSimple-Blackjack/e2e/admin-and-debug.spec.ts`.
  - **Spec:**
    - A minified bundle holds no file paths, so check strings. `scripts/check-bundle.js` fails when `bundle.js` contains a debug sentinel (`debugStartSplitHand`, `MultiSeatPreviewUI`, `debug-menu-button`) or `ALLOW_MP_DEBUG_CHEATS`, and when no separate `admin-panel.*.js` chunk exists.
    - Playwright asserts that a normal boot never requests the admin chunk or `/api/admin/*`, and covers dev workbench (Solo + Online), Admin login, live table inspection, Drain + graceful Kick (auto-stand, then `seat_released`), Emergency Force-Close atomic refund, Guest balance adjust + live WS sync, and Audit log verification (keeping traces/screenshots disabled so tokens/cookies never touch disk).
  - **Done when:** the bundle check runs in CI and fails if debug code leaks into `bundle.js`, and the E2E suite passes locally. Playwright joins CI with `G6`.

- [ ] **AD17. Update docs, File map, hosting guide, and manual matrix for M12. [intern]**
  Depends on: `MP34`, `AD16`. Read: `docs/ENGINEERING.md` section 7, `docs/CONTEXT.md`, `docs/TOOLS.md`, `docs/HOSTING.md`, `docs/ROADMAP.md`, `docs/TASKS.md`.
  - **Files:** edit `docs/CONTEXT.md`, `docs/TOOLS.md`, `docs/HOSTING.md`, `docs/ENGINEERING.md`, `docs/ROADMAP.md`, `docs/TASKS.md`.
  - **Spec:**
    - Document `ADMIN_TOKEN`, `ADMIN_SESSION_TTL_HOURS`, `ADMIN_BACKUP_DIR`, `ALLOW_MP_DEBUG_CHEATS`, and Apache/Nginx/Caddy reverse-proxy examples for `/api/admin/*` (including optional IP allowlisting) in `docs/HOSTING.md`.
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
  Add a persisted mute setting on a Sound tab in Settings (`Q67`), respected from
  first load. Use CC0 assets.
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

- [ ] **X13. Evaluate converging solo round flow onto the shared headless table engine. [senior]**
  `GameActions` + `src/game/actions/` and `src/multiplayer/TableRoundFlow.ts`
  maintain two separate round state machines over `src/game/rules/`. After `M11`
  and `L13`–`L14` stabilize, write a design and compatibility matrix testing
  whether `SoloTableSession` can wrap a single-seat local `TableRecord` +
  `AnimationSink` adapter without regressing `D6` `localStorage` save shapes,
  mid-animation reload recovery (`ReloadMidAnimation.test.ts`), or solo pacing.
  Stop for maintainer review before changing production solo code.
  - Done when: the compatibility design is reviewed and a decision is recorded in
    `ROADMAP.md` section 8.

## CS. Damn Simple Casino expansion (ROADMAP M13–M22)

Evolves the repository in-place into **Damn Simple Casino**. The floor, slots and
Baccarat ship in `v1.0`, and the rest follows (`Q104`): a walkable 3D 1960s Googie
casino concourse with a unified integer-cent bankroll, a free-chip Concierge /
Cashier Register, a sharded real-time online floor lobby, and multi-archetype
domestic and international games ([M13–M22](ROADMAP.md#m13-damn-simple-casino-foundation-3d-googie-floor-concierge--shared-lobby-in-progress),
`D20`–`D29`, `Q50`–`Q176`). The maintainer opened this section on 2026-12-22, ahead
of `G10` (`Q60`). The groundwork and the first pure rules (`Q61`) are done. So are
the interface tasks the 3D floor waits on (`Q66`).
`CS20` is open to agents meanwhile.
**Players can walk the floor now**, so nothing unfinished may be playable. A game says "Coming Soon" until its loader is in `src/games/GameFiles.ts`; add that last.

**Architectural invariants (`D1`, `D6`, `D12`–`D15`, `D20`–`D27`):**
- Pure rules and floor-navigation math live in Babylon-free modules (`src/games/<id>/rules/`, `src/casino/floor/`, `src/multiplayer/`) tested under Jest's `node` environment.
- Legacy solo saves (`damnSimpleBlackjack_funds` and active Blackjack rounds) migrate cleanly with zero balance loss (`D6`).
- Zero WASM physics engines: floor walking uses 2D analytical collision, and 3D dice/wheels animate pre-solved deterministic keyframe trajectories.
- Inactive floor stations render lightweight prop shells only; game visualizers and chunks load lazily on Sit Down and dispose cleanly on Leave (`U14`).

### Stage 2. Walkable 3D Googie floor, Concierge Register & shared online floor lobby (M13)

- [ ] **CS12. Render procedural Googie online player avatars, preset emotes, and live table activity on the 3D floor. [junior]**
  Depends on: `CS8`, `CS11`. Read: `src/ui/Theme.ts`, `src/ui/Motifs.ts`, `ROADMAP.md` `D22`, `Q54`, `Q55`.
  - Render remote players in the local shard as non-blocking pass-through `Mannequin` figures (`src/scenes/cues/`, `Q163`), in place of pawns, with deterministic color/motif badges, smooth waypoint interpolation, seated poses at occupied stations, preset emote speech-bubbles, and marquee occupancy badges (`"3/6 Seated"`) above tables.
  - Done when: two-browser Playwright E2E verifies remote avatar visibility, pass-through movement, emote display, and live `"1/6 Seated"` → `"2/6 Seated"` updates, and **[needs human]** visual clarity and mobile frame rate pass with 20+ simulated lobby avatars.

### Casino map editor (M21)

`CS50` to `CS55` come right after `CS8` and before `CS9` (`ROADMAP.md` `Q85`). The
rest have no fixed place: take them between other casino tasks, in any order their
"Depends on" allows. Read `ROADMAP.md` `D26` and `Q80`–`Q90` first.

**Every editor task:**

- Keeps the editor out of production. It runs on the local dev server only, and
  `check-bundle.js` fails if a build holds any of it. What the editor makes does ship.
- Adds a kind of thing as one catalogue entry: its name, how it is drawn, whether it
  blocks walking, and its settings. The editor builds its panel from that entry, so
  it holds no code for a single kind.
- Keeps map data, checks and edits in modules without Babylon or the browser, tested
  in Node.
- Reads older map files. A new field has a default, and a changed one is converted.
- Works by keyboard as well as mouse, follows the Googie style, and can be undone.

- [ ] **CS56. Edit signs and words. [junior]**
  Depends on: `CS54`.
  - Place neon signs, posters and menus on walls or standing up. Choose the words, lettering, colours, frame and moving bulbs. Words that do not fit shrink or wrap.
  - A sign can lead somewhere: tapping it walks the player there, as doorway signs do.
  - Done when: tests cover long words and signs on curved walls, bulbs hold still under reduced motion, and **[needs human]** signs match the welcome sign's style.

- [ ] **CS57. Add decorations. [senior]**
  Depends on: `CS54`.
  - Make a first set in code, like the rest of the casino: plants, pillars, statues, framed pictures, rope stands, benches, sofas, low tables, floor lamps, bar counters with shelves of bottles, and a fountain. Each one says whether it blocks walking, and where somebody can sit or stand at it (`CS117`, `CS118`).
  - Draw copies together, so that twenty plants cost little more than one. Let a group of things be saved as a set and placed again.
  - Done when: a full room stays under the drawing limit in `casino-floor.spec.ts`, no decoration can block a table or doorway unnoticed, and **[needs human]** the set looks right together.

- [ ] **CS58. Edit table settings. [senior]**
  Depends on: `CS54`, `CS11`. Read: `src/game/rules/`, `src/multiplayer/`, `ROADMAP.md` `D20`.
  - Set each table's smallest and largest bet, its seats and the house rules its game already supports. Each game lists its settings and their limits, so the editor cannot offer an unfair or broken one. Use the list that the rules picker uses (`D27`).
  - Show each table's smallest bet in the floor map (`Q100`).
  - The server uses the same settings. A round under way finishes under the rules it started with, and a saved table keeps its seats and bets after an update.
  - Done when: solo and online tests play a table with changed limits and rules, and cover a server update in the middle of a round.

- [ ] **CS59. Record where every imported file came from. [junior]**
  Depends on: `CS50`. Read: `ROADMAP.md` `Q87`.
  - Keep one list of imported models, music, sounds and pictures, with each one's maker, source, licence, changes and size. List the licences we accept.
  - A test fails for a file that is missing from the list, has another licence or is too large. Set the limits from what a phone on mobile data loads comfortably, and write them here.
  - Show the makers on a credits page in the game, built from the list.
  - Done when: the test covers each kind of failure, and the fonts and card art already in the game are listed.

- [ ] **CS60. Add room music and sounds from a place. [senior]**
  Depends on: `X6`, `CS54`, `CS59`.
  - Give a room music and background noise that fade into the next room's. Give a station or decoration a sound that grows quieter with distance. Edit both on the plan, with the reach drawn as a circle.
  - Wait for the player's first tap or key, as browsers require. Obey mute, with separate volumes for music and sounds.
  - Done when: tests cover the fading, nothing plays while muted or in a hidden tab, and **[needs human]** a walk through every room sounds good on speakers and a phone.

- [ ] **CS61. Import 3D models. [senior]**
  Depends on: `CS57`, `CS59`.
  - Bring in a `.glb` file, as Blender exports it. The editor shows its size and detail, sets its scale and footprint, and turns it into a decoration. Refuse what is too large, and say how to fix it.
  - Load a room's models as the player comes near, keep them for offline play, and show a simple stand-in if one fails to load. Write a short guide to exporting from Blender.
  - Done when: a test model survives import, save, reload and offline play, removing it leaves nothing behind, and **[needs human]** the frame rate holds on a landscape phone.

- [ ] **CS62. Add things that move or react. [senior]**
  Depends on: `CS57`.
  - A reaction is a cause and an effect chosen from two lists: a player comes near, enters a room or taps; then something turns, opens, lights up, plays a sound or shows words. The map holds choices and never code.
  - Reactions never touch chips, and never hold up walking or play. Online, each player sees their own unless the task that adds one says otherwise.
  - Done when: tests cover each cause and effect, movement stops under reduced motion, and **[needs human]** a room with several stays pleasant to be in.

- [ ] **CS63. Add seasons and events. [senior] [needs decision]**
  Depends on: `CS55`, `CS57`. Settle `ROADMAP.md` `Q90` first.
  - A season replaces looks, decorations, signs or music over the same map. It cannot move rooms, doorways or tables, so saved seats and routes stay right. Switch between seasons in the editor to compare.
  - Done when: tests show that every season passes the checks in `CS52`, and turning a season off brings the usual casino back exactly.

### Stage 3. Initial Casino Floor game roster: Googie Slots, Baccarat & Dice (M14)

**Every new game** has one engine without browser or server code (`Q105`). It takes
the current state, an action and the time, as `src/multiplayer/TableEngine.ts` does,
and chance comes in from outside. Solo runs it in the page. Online runs the same engine
on the server, through a `TableGame` (see "Recipe: a new online game"). It also lists
the rules that differ between regions, with their named versions, for the rules picker
(`D27`). One scene and one set of controls serve both solo and online, over a session
that is local or on the server, and other people can see its public view (`D28`). Check
the sign in `StationKinds.ts` and the rules in `GameRules.ts` against the finished game.

**Dice order (`Q121`).** Take Craps (`CS71`–`CS73` and `CS26`, stage 5) before Sic Bo
and Cho-Han (`CS18`). It goes ahead of the remaining **[1.0]** tasks (`Q122`).

- [ ] **CS65. Put slots online. [senior]**
  Depends on: `CS11`, `CS14`. Read: `server/src/ws/WsServer.ts`, `server/src/db/TablePersistence.ts`, `ROADMAP.md` `Q105`.
  - Let the server draw and settle spins with the same `SlotSpin`, and save each one with its `ledger_entries` row before it answers. A repeated request gets the first answer again.
  - Done when: server tests cover a repeated spin, a failed save and a reconnect in the middle of one, and an online browser test conserves exact balances.

- [ ] **CS66. Put Baccarat online. [senior]**
  Depends on: `CS11`, `CS16`, `CS26`, `CS64`. Read: `src/multiplayer/TableGame.ts`, `src/multiplayer/OnlineGames.ts`, `ROADMAP.md` `Q105`.
  - Run `BaccaratTableEngine` in the shared table actor, on what `CS71`, `CS72` and `CS26` built for shared bets, with several seats betting on one hand. Keep a dropped player's seat and bets, as in Blackjack.
  - `CS72` already runs Baccarat's engine in `SharedBetTableGame.test.ts`. Its `readState` pays back bets that wait for a coup, so after a restart, or a save that failed, they are off the table. Online, keep them there.
  - Done when: two-browser rounds pass, a restart in the middle of a round conserves every cent, and the engine's rules did not change.

- [ ] **CS77. Let people on the floor see others play. [senior]**
  Depends on: `CS26`, `CS65`, `CS66`. Read: `server/src/ws/LobbyActor.ts`, `src/multiplayer/FloorProtocol.ts`, `src/multiplayer/TableGame.ts`, `ROADMAP.md` `D15`, `D22`, `D28`, `Q143`.
  - Send the public view of a station to the visitors near it, and no longer once they walk on. Use the snapshot and events that seated players get, so that nothing hidden can reach a passer-by.
  - Draw it on the table or machine that stands on the floor: spinning reels and wins, cards, chips and dice. A game says only how its public view looks. A game that gives no such drawing fails a test.
  - Limit what a visitor is sent and what is drawn at once, and measure both with 24 people on the floor. The map checker's limit on things to draw is almost reached.
  - Done when: two browsers show one player's spin, Blackjack hand, Baccarat coup and Craps throw to another who only stands nearby, and server tests prove that no hidden card or balance is ever sent. **[needs human]** Watching is easy to follow, and a phone stays smooth.

- [ ] **CS18. Build 3D Sic Bo and Cho-Han stations in the `Dice & Wheel Lounge` (Solo + Online). [senior]**
  Depends on: `CS26` (`Q121`).
  - Players shake the dome and the cup themselves, with the gesture from Craps, a button or a key. Online they take turns, and it is done for a slow or dropped player (`Q134`).
  - Reuse the dice from Craps. Build the glass-shaker dome (Sic Bo), lacquer cup reveal (Cho-Han), lighted multi-zone Sic Bo felt table, and shared headless `DiceTableEngine` for Solo and multi-seat Online play.
  - Done when: Solo and Online E2E dice rounds pass with exact ledger balances, and **[needs human]** lighted winning-zone highlights and dice tumble/cup-reveal timing feel crisp on desktop and phone.

### Opening the floor (M13)

- [ ] **CS69. Remove the welcome sign. [junior] [agent]**
  Read: `src/ui/NavigationUI.ts`, `src/scenes/GameScene.ts`, `src/index.ts`.
  - Every visit starts on the casino floor since `CS67`, so nobody can reach the welcome sign or the join button beside it. Remove `WelcomeSign.ts`, `WelcomeSignArt.ts`, the code in `NavigationUI` that shows them, their keys at a table, and the paths in `GameScene` and `index.ts` for a table without a `floorSeat`.
  - Keep what others use: the marquee sizes in `WelcomeSignLayout.ts` belong to the dialogs and the loading sign, and `welcomeShortcut` to the signs on the floor. Give both names that fit.
  - Done when: every browser spec passes, no welcome sign is left in the source, and the bundle budgets shrink to match.

### Stage 4. Poker Room wing: 6-Max No-Limit Texas Hold'em (M15)

- [ ] **CS20. Implement pure headless 6-Max No-Limit Hold'em cash-table engine (`src/games/holdem/`). [senior] [agent]**
  Depends on: `CS19`. Read: `src/multiplayer/TableEngine.ts`, `ROADMAP.md` `Directive 3`, `D24`, `Q59`.
  - Model 6-Max No-Limit cash play (`$5`/`$10` blinds, a `$200`–`$1,000` wallet buy-in (`Q64`) and between-hand top-up within it, table stakes, heads-up vs 3–6 player blind/button rules, `Preflop`/`Flop`/`Turn`/`River`/`Showdown`, minimum legal raise tracking, uncalled bet return, also to a player who has left or folded (`Q102`), and muck/reveal rules).
  - Enforce Directive 3 disconnect/timeout forgiveness: auto-`Check` when `toCall === 0`, auto-`Fold` when facing a bet, keep the player's seat and stack across the reconnect grace window, and return remaining table stack atomically to the guest's wallet when leaving or timing out out-of-hand.
  - Done when: simulated-clock headless tests cover 2- to 6-player rotations, heads-up blind edge cases, mid-hand disconnects/reconnects, and thousands of randomized bot hands with zero chip leaks.

- [ ] **CS21. Implement Solo Texas Hold'em AI bot personas (`src/games/holdem/ai/`). [junior] [agent]**
  Depends on: `CS20`.
  - Build 5 seeded/injectable Googie bot personas spanning distinct styles (tight-solid, loose-passive, aggressive bluffer, pot-odds calculator, balanced regular) that act strictly on legal public state plus their own 2 hole cards, paced via `AnimationSink` for offline Solo play.
  - Done when: Node simulation tests prove bots never issue illegal actions, maintain valid bankroll/rebuy loops, and exhibit measurably distinct VPIP/aggression profiles.

- [ ] **CS22. Build 3D `Poker Room` oblong 6-seat table, community board, pot stacks, and raise slider UI. [senior]**
  Depends on: `CS8`, `CS15`, `CS20`, `CS21`. Read: `src/scenes/components/TableGeometry.ts`, `SeatCamera.ts`, `OnlineReadouts.ts`.
  - Extend `TableGeometry.ts` with swept oblong poker oval geometry, dealer button puck, 5-card community board anchors, central main/side-pot chip stacks, seat-specific cameras, and a responsive `Check` / `Call` / `Fold` / `Raise` slider + quick-pot (`½ Pot`, `Pot`, `All-In`) control bar with keyboard shortcuts.
  - Done when: full offline Solo cash sessions against 5 AI bots pass E2E and **[needs human]** desktop and landscape-phone legibility, raise slider touch usability, and showdown animations pass.

- [ ] **CS23. Wire Online PvP Hold'em `TableActor` with asymmetric per-seat private hole-card isolation (`D15`). [senior] [agent]**
  Depends on: `CS11`, `CS20`, `CS22`, `CS64`. Read: `src/multiplayer/Protocol.ts`, `src/multiplayer/TableViewBuilder.ts`, `src/multiplayer/__tests__/MultiplayerCorrectness.test.ts`, `ROADMAP.md` `D15`, `D24`, `Q59`.
  - Project each seated player's 2 live hole cards exclusively inside that guest's `PrivatePlayerState`, keeping all opponent hole cards as `{ kind: "hidden", id }` in `PublicTableSnapshot` and `TableEvent` streams until eligible Showdown reveal (never revealing folded hands on the wire, including in `/api/admin/tables`).
  - Persist table buy-in escrows and cash-out settlements atomically in `TablePersistence` / `ledger_entries` so a server crash/restart never loses or duplicates a player's table stack.
  - Done when: multi-client WebSocket security tests prove zero pre-showdown or folded hole-card leakage across all wire messages, crash/restart conserves every cent across wallet + table stacks, and multi-browser E2E passes.

### Stage 5. Vegas & Macau flagship expansion wave: Video Poker, Roulette & Craps (M16)

- [ ] **CS24. Build Jacks or Better Video Poker pure rules, `Slots Alley` cabinet, and online settlement. [junior]**
  Depends on: `CS14`, `CS19`. Read: `src/scenes/components/CardTextureCache.ts`, `ROADMAP.md` `Q56`.
  - Implement pure 5-card draw Video Poker rules (9/6 Jacks or Better paytable, 1–5 coin bet levels, hold/draw replacement from a 52-card deck) reusing `CardTextureCache` inside a CRT-styled Googie cabinet in `Slots Alley` with Solo round restoration and two-step server-authoritative online deal/draw persistence.
  - Done when: pure paytable tests and Solo/Online E2E hands pass, and **[needs human]** card hold toggles and paytable highlights are legible on desktop and landscape phone.

- [ ] **CS25. Build European & American Roulette pure rules, swept 3D wheel, and deterministic ball spline. [senior]**
  Depends on: `CS15`, `CS18`. Read: `ROADMAP.md` `D24`, `Q56`.
  - Implement pure `src/games/roulette/rules/` (single-zero `0` and double-zero `00` toggle in `RulesConfig`, Straight, Split, Street, Corner, Five/Six-Line, Dozen, Column, and 1:1 Outside bets) plus a pure pre-solved wheel/ball angular spline landing cleanly in the chosen pocket.
  - Build the procedural swept lathe walnut/brass Roulette wheel, multi-zone felt grid, and shared Solo / multi-seat Online `RouletteTableEngine` in the `Dice & Wheel Lounge`.
  - Done when: every inside/outside payout and `0`/`00` house edge rule passes Node tests, Online E2E settles multi-player spins accurately, and **[needs human]** wheel spin deceleration and felt zone hit-targets pass on touch and desktop.

**Craps** is done, solo and online (`CS71`–`CS73`, `CS26`).

**The standard rules** (`Q125`–`Q135`). Bets are whole chips, 5 at least. The most Odds
and what a 12 pays in the Field differ between casinos, so players can change them
(`D27`).

| Bet | When it can be made | Pays | Taken down? |
|-----|---------------------|------|-------------|
| Pass | Come-out roll | 1:1 | No, once a point is set |
| Don't Pass | Come-out roll. A 12 returns it | 1:1 | No, once a point is set |
| Come, Don't Come | While a point is on. It moves to the number rolled | 1:1 | No, once it has moved |
| Odds on Pass and Come | Once the bet has a number, up to 3x on 4 and 10, 4x on 5 and 9, 5x on 6 and 8 | 2:1, 3:2, 6:5 | Yes |
| Odds on Don't Pass and Don't Come | Once the bet has a number, up to 6x, which wins the same 3x, 4x or 5x | 1:2, 2:3, 5:6 | Yes |
| Place 4 to 10 | Any time | 9:5 on 4 and 10, 7:5 on 5 and 9, 7:6 on 6 and 8 | Yes |
| Field | Any time, for one roll | 1:1, but 2:1 on a 2 and 3:1 on a 12 | Before the roll |
| Any Craps, Any Seven | Any time, for one roll | 7:1, 4:1 | Before the roll |

- On a come-out roll, Place bets and the Odds on Come bets are off: they neither win nor
  lose, and a seven returns those Odds. Come bets themselves always count.
- A Place bet that wins is paid and stays. Winnings are rounded down to the cent, which
  only 7:6, 2:3 and 5:6 ever need.

**The missing casino games go first** (`Q197`), each alone and online: Sic Bo and Cho-Han (`CS18`), Video Poker (`CS24`), Roulette (`CS25`), then Texas Hold'em (`CS20`–`CS23`). The overhaul of both floors (`Q173`, stage 10) follows, and then the casual games (`Q145`): snooker (`CS79`) and carrom (`CS93`).

**After those** come online slots (`CS65`), online Baccarat (`CS66`) and seeing others play
(`CS77`), in that order (`Q144`). **Rules players can change** (`D27`,
`Q136`–`Q141`) follow, in this order: `CS74`, `CS75`, `MP48`, `CS76`. A new game still
lists its own rules from the start.

- [ ] **CS74. Let solo players choose the rules of Blackjack and Baccarat. [senior]**
  Read: `src/game/rules/RulesConfig.ts`, `src/game/rules/HouseRulesText.ts`, `src/game/SavedRound.ts`, `src/scenes/components/FeltLegend.ts`, `ROADMAP.md` `D6`, `D27`.
  - List the options that `RulesConfig` already has, and the number of decks, in the way of `CS71`, and use the picker from `CS73` at both tables.
  - A Blackjack hand finishes under the rules it was dealt with, also after a reload. Today they are not saved. A hand saved before this has the standard rules.
  - Some code still assumes the standard rules, such as the render groups for more than four split hands (see "Found while working"). Fix what a player can now reach.
  - Done when: tests play each option of both games, old saves load, the felt and the rules in words match the choice, and a browser test changes the rules, reloads in the middle of a hand and gets the right payout.

- [ ] **CS75. Add the rules that regional Blackjack needs, and its named versions. [senior]**
  Depends on: `CS74`. Read: `src/game/actions/`, `src/multiplayer/TableRoundFlow.ts`, `src/game/rules/`, `ROADMAP.md` `D3`, `D27`, `Q139`.
  - Research how Blackjack is played in the United States, Europe and Britain, Macau, and Australia, from rules that a casino or regulator publishes. Link each source. Name a version only after rules that were checked.
  - Add the options those need and the game lacks. Likely ones: whether the dealer checks for blackjack, whether a dealer blackjack takes doubles and splits too, which hands may double, and surrender. Today the dealer takes a hole card but does not check it.
  - Write each option once as a pure rule. Blackjack has a solo and an online engine, and both must follow it.
  - Done when: `HouseRulesMatrix.test.ts` covers each option in both engines, and every named version is tested against its source. **[needs human]** A new action, such as Surrender, is easy to find and press.

- [ ] **CS76. Let the player who starts an online table choose its rules. [senior]**
  Depends on: `CS26`, `CS75`, `MP48`. Read: `src/multiplayer/SeatRegistry.ts`, `src/multiplayer/TableSerializer.ts`, `AGENTS.md` Directive 3, `ROADMAP.md` `D15`, `D27`, `Q124`, `Q137`.
  - Starting a new table (`MP48`) offers the same picker, for every game with online tables. The tables on the casino floor keep the standard rules, and nobody is seated at a table with other rules without choosing it.
  - The server accepts only choices the game lists. The rules stay with the table through a restart, and do not change while it is open, also if the player who chose them leaves.
  - Show the version and every changed rule before a player sits down, with a code or without, and in Rules at the table.
  - Done when: server tests refuse unknown choices and restore a table with changed rules, and two browsers play a changed game of Blackjack and of Craps with exact balances.

### Stage 6. World games, first wave (M17)

Stages 6, 7 and 9 wait until stage 5 is done (`ROADMAP.md` `Q71`). Stage 10 goes
first, then stage 8 (`Q145`, `Q173`).

**Every game in stages 6 and 7:**

- Starts with pure rules in `src/games/<id>/rules/`. Link the published rules it
  follows, from a casino or regulator where there is one. A test works out the
  exact house edge of each bet, by counting every outcome where that is practical.
- Lists the rules that differ between regions, and names the versions players know, so
  that they can choose theirs (`D27`). Each choice needs a source and the same exact count.
- Plays solo and online, loads as its own chunk (`CS5`), and keeps a dropped
  player's seat and bet (Directive 3).
- Adds its rules, in plain words, to the Concierge's Rules Compendium (`CS10`).
- Ends with a **[needs human]** row in section V for looks, pacing and touch on a
  desktop and a landscape phone.

The floor they stand on (`CS28`, `CS29`) is in stage 10.

- [ ] **CS30. Build Dragon Tiger. [junior]**
  Depends on: `CS16`, `CS29`.
  - One card each to Dragon and Tiger, and the higher wins, on the Baccarat table's cards and betting zones. Include the Tie bet, and half back on Dragon or Tiger when they tie.
  - Done when: the stage 6 list is met.

- [ ] **CS31. Build Fish-Prawn-Crab and Crown and Anchor on one set of picture dice. [junior]**
  Depends on: `CS18`, `CS29`.
  - Both roll three dice with six pictures and pay by how many show the one you chose, so they share one rules module. Only the pictures, extra bets and table differ.
  - Done when: the stage 6 list is met for both.

- [ ] **CS32. Build French Roulette and Boule. [junior] [needs decision]**
  Depends on: `CS25`, `CS29`. Settle `ROADMAP.md` `Q75` for Boule first.
  - French Roulette adds la partage (half of an even-money bet back on zero, which halves the house edge on those bets to 1.35%), the French felt, and the called bets (Voisins, Tiers, Orphelins) to the `CS25` rules and wheel.
  - Boule is a wheel with nine numbers and a rubber ball.
  - Done when: the stage 6 list is met for both.

- [ ] **CS33. Build Trente et Quarante. [junior]**
  Depends on: `CS16`, `CS29`. Read: [Monte Carlo's rules](https://asset.montecarlosbm.com/2018-09/rules-of-game-30-et-40-EN_2.pdf).
  - Six decks, two rows of cards dealt until each passes 30, and four even-money bets: Rouge, Noir, Couleur and Inverse. Include the rule for a tie at 31, and insurance against it.
  - Done when: the stage 6 list is met.

- [ ] **CS34. Build Andar Bahar. [junior]**
  Depends on: `CS16`, `CS29`.
  - One card is turned up, then cards go to two sides in turn until one matches it. Players bet on the side. Published payouts differ between casinos, so pick one table and link it.
  - Done when: the stage 6 list is met.

- [ ] **CS35. Build Teen Patti and a three-card poker game against the dealer. [junior]**
  Depends on: `CS16`, `CS19`, `CS29`.
  - Write one three-card hand evaluator with a ranking table for each game. Give the American game our own name, because "Three Card Poker" is a registered trademark.
  - Teen Patti starts as the casino version, against the dealer. The version in which players bet against each other can follow on the poker engine (`CS20`).
  - Offer the house versions of Teen Patti that players know, such as Muflis (the lowest hand wins), AK47 and Joker (some cards are wild), as named versions (`D27`, `Q141`). Check how each is played in India and in Pakistan.
  - Done when: the stage 6 list is met for both.

- [ ] **CS36. Build Pai Gow Poker. [senior]**
  Depends on: `CS16`, `CS19`.
  - Seven cards, with one joker in the deck, set as a five-card and a two-card hand. Offer the house's way of setting a hand as a suggestion, and use it when a player runs out of time.
  - Done when: the stage 6 list is met, and thousands of random hands never set the two-card hand above the five-card hand.

- [ ] **CS37. Build the Big Six wheel. [junior] [needs decision]**
  Depends on: `CS25`. Settle `ROADMAP.md` `Q75` first.
  - A tall upright money wheel with a clicking pointer, which can be seen from across the floor. Reuse the pre-solved spin from Roulette.
  - Done when: the stage 6 list is met.

- [ ] **CS38. Build Two-up. [junior]**
  Depends on: `CS17`, `CS29`.
  - Two coins are tossed in a ring, and players bet on heads or tails. Reuse the pre-solved tumble from the dice.
  - Done when: the stage 6 list is met.

- [ ] **CS39. Build Fan-Tan. [junior]**
  Depends on: `CS15`, `CS29`.
  - The dealer covers a heap of buttons, then sweeps them away four at a time. Players bet on how many are left, from one to four. The result is drawn first, and the heap is built to match it.
  - Done when: the stage 6 list is met, and **[needs human]** the count is slow enough to follow and never drags.

### Stage 7. World games, second wave (M18)

- [ ] **CS40. Build Pai Gow with Chinese dominoes. [senior]**
  Depends on: `CS29`, `CS36`.
  - 32 tiles drawn in code, the ranking of pairs and single tiles, and four tiles set as a high and a low hand. Each tile and pair needs its name on screen, because most newcomers cannot read them.
  - Done when: the stage 6 list is met, and tests cover every pairing of tiles.

- [ ] **CS41. Build Chemin de Fer. [senior]**
  Depends on: `CS16`, `CS23`, `CS29`.
  - Players take turns as the bank, and the others cover its bet. Reuse the Baccarat cards and the poker table's hidden hands. Computer players fill the seats when solo.
  - Done when: the stage 6 list is met, no hidden card reaches another player, and the bank passes on properly when its holder drops out.

- [ ] **CS42. Build the Keno lounge. [junior] [needs decision]**
  Depends on: `CS11`, `CS29`. Settle `ROADMAP.md` `Q75` first.
  - Everyone in the lounge shares one draw of 20 numbers from 80 on a timer. A player can pick numbers, then walk the floor while the draw runs.
  - Done when: the stage 6 list is met.

- [ ] **CS44. Build pachinko in a Japanese parlour. [senior]**
  Depends on: `CS14`, `CS29`, `CS43`.
  - A wall of machines with a launch dial, pegs and a centre gate. The path of the ball decides the win, so measure the return over millions of simulated balls and tune the pegs to the band in `Q62`.
  - Done when: the stage 6 list is met, with the measured return in place of an exact one.

### Stage 8. The Alley: social games (M19)

**Every game in this stage:**

- Is a free match against another person or the computer, solo in the page or online, over
  one engine, one scene and one session (`D28`). The computer player has easy and hard levels.
- Starts with pure rules in `src/games/<id>/rules/`. Link the published rules it follows, and
  list the versions players know from home (`D27`).
- Has a sign with its name, a short description, Rules, and Coming Soon until it can be
  played (`CS68`). Descriptions go in `StationKinds` and rules in `GameRules`.
- Can be played with a mouse, touch and the keyboard, keeps a dropped player's place
  (Directive 3), and loads as its own chunk (`CS5`).
- Shows the match to people who walk past, but nothing hidden (`Q143`).
- Ends with a **[needs human]** row in section V for feel and looks on a desktop and a
  landscape phone.

- [ ] **CS79. Build snooker. [senior]**
  Depends on: `CS46`, `CS98`.
  - Use the walk, the stance and the cue from pool on a full-size table, with its own rules and scoring.
  - Done when: rule tests cover fouls, free balls, scoring and the end of a frame, and **[needs human]** the long table can be read and aimed at on a phone.

- [ ] **CS93. Build carrom. [senior]**
  Depends on: `CS47`, `CS98`. Read: `src/scenes/crokinole/`, `src/scenes/cues/CueControl.ts`.
  - Flick a striker across a square board with four pockets. Share the flick, the sway of the hand and the board scene with crokinole. Its table already stands on the floor.
  - Done when: rule tests cover fouls, the queen, scoring and the end of a board, and **[needs human]** flicking feels good on a desktop and a phone.

**More casual games (`Q150`)** follow `CS93`. The order below is the planner's, with small
games and shared parts first, and can change. Each is done when the list at the top of this
stage is met and rule tests cover scoring, illegal moves and the end of a game.

- [ ] **CS83. Build shut the box and liar's dice. [senior]**
  Depends on: `CS45`. Both use the dice and toss from Craps, which stay pure chance. Liar's dice keeps each player's dice hidden (`D15`).
- [ ] **CS89. Build mancala and nine men's morris. [senior]**
  Depends on: `CS45`. They set the pattern for board games: choosing a piece, showing legal moves, and a computer player that looks ahead.
- [ ] **CS80. Build table shuffleboard and shove ha'penny. [senior]**
  Depends on: `CS47`. They reuse the simulator and the flick control.
- [ ] **CS84. Build cribbage and gin rummy. [senior]**
  Depends on: `CS45`. Hands stay hidden (`D15`). Cribbage also needs its pegging board.
- [ ] **CS81. Build backgammon and dominoes. [senior]**
  Depends on: `CS89`. Backgammon uses the shared dice. Dominoes keeps each hand hidden (`D15`).
- [ ] **CS82. Build chess and draughts. [senior]**
  Depends on: `CS89`. The computer player must not hold up drawing while it thinks.
- [ ] **CS86. Build bar billiards and three-cushion billiards. [senior]**
  Depends on: `CS46`. They reuse the cue and the walk round the table. Bar billiards adds holes in the table and pegs, and three-cushion has no pockets.
- [ ] **CS87. Build skee-ball, cornhole and ring the bull. [senior]**
  Depends on: `CS78`. They reuse the throw from darts. Ring the bull swings a ring on a string onto a hook.
- [ ] **CS85. Build hearts and spades. [senior]**
  Depends on: `CS84`. Four players, with the computer in empty seats. Hands stay hidden (`D15`).
- [ ] **CS91. Build pachisi. [senior]**
  Depends on: `CS89`. Two to four players, with the computer in empty seats.
- [ ] **CS88. Build mini golf. [senior]**
  Depends on: `CS46`. Start with flat holes, which the simulator can already play.
- [ ] **CS90. Build Go, xiangqi and shogi. [senior]**
  Depends on: `CS82`. A strong computer player is hard, above all for Go, so say plainly how good it is.
- [ ] **CS92. Build air hockey. [senior] [needs decision]**
  Depends on: `CS43`, `CS45`. Settle `ROADMAP.md` `Q151` first. Both players move at once, which nothing else here does.
- [ ] **CS100. Build bowling. [senior] [needs decision]**
  Depends on: `CS78`, `CS98`. Settle `ROADMAP.md` `Q176` first. Ten-pin, with aim, speed and spin on the ball. The lanes already stand in the main hall.

- [ ] **CS48. Let two players agree on a stake. [senior] [needs decision]**
  Depends on: `CS46` or `CS47`. Settle `ROADMAP.md` `Q74` first.
  - Matches stay free unless both players accept the same stake. The server holds it from the first shot and pays it out in one ledger transaction.
  - Done when: tests cover a win, a draw, a dropped player, a player who leaves and a server restart, and no chips appear or vanish.

### Stage 9. Mahjong (M20)

- [ ] **CS49. Plan mahjong and split it into tasks. [senior] [needs decision]**
  Depends on: everything in stages 1 to 8. Settle `ROADMAP.md` `Q76` first.
  - It stands in The Alley's board game room and is a free match (`Q174`).
  - Likely parts: tiles and the wall, claiming tiles, hand scoring, computer players, a four-sided table with hidden hands, and online play.
  - Done when: each part is a task here with its own finish line.

### Before stage 10: what the first playtest asked for (M14, M16, M19)

Read `ROADMAP.md` `Q179`–`Q189` first. Take the tasks in order (`Q181`), each with solo and online
play in one scene (`D28`). Everything a hand does also has a button and a key, and every new way to
play ends with a **[needs human]** row in section V.

- [ ] **CS112. Offer pool tables of other lengths and shapes. [senior]**
  Depends on: `CS104`. Not planned yet: list which ones when its turn comes (`Q187`).
  - Done when: the table is a rule that players choose, and the walk, the cue and the computer work round each one.

### Stage 10. Overhaul of both floors (M22)

Read `ROADMAP.md` `D29`, `M22`, `Q166`–`Q175` and `Q190`–`Q195` first. `M22` lists the halls and
which games stand in each. Take the tasks in this order: `CS96`, `CS97`, `CS57` (in stage 2), `CS98`,
`CS99`, `CS115`, `CS116`, `CS117`, `CS118`, `CS28`, `CS29`.

**Every task in this stage:**

- Keeps the ids of stations, because saved seats, online tables and `?game=` links use them.
- Keeps the map data and its checks free of Babylon, reads older maps, and works in the editor.
- Makes everything in code (`Q170`), with one builder for each model, so that a model from
  Blender can replace it later without a change elsewhere.
- Puts every costly effect in a `QualitySettings` row. Low stays as fast as it is today.

- [ ] **CS96. Light and draw large halls well. [senior]**
  Depends on: `CS95`. Read: `src/scenes/floor/`, `src/casino/floor/FloorView.ts`, `ROADMAP.md` M9.
  - First have the maintainer time today's floor on a landscape phone, and set the drawing limit from that.
  - Draw only the halls that can be seen through an archway. Build a hall when a player comes near, and let it go when they are far away.
  - Improve the light: soft shadows under and beside things, lamps that light what is near them, reflections in brass and polished floors, and materials for felt, wood, leather, carpet and metal.
  - Done when: the estimate in `FloorView` is never below what is drawn, visits leave nothing behind, and **[needs human]** High looks clearly better while Low is as smooth as today on a phone.

- [ ] **CS97. Lay out The Alley. [senior]**
  Depends on: `CS95`.
  - Rename the casual floor to The Alley and lay it out as in `M22`, with a spot for every game there. Use plain rooms for now.
  - Games that are not built yet get their table and a Coming Soon sign (`Q172`). Add the missing kinds to `StationKinds`, with their size and description.
  - Take the empty floors out of the elevator, so that it has two.
  - Give the kinds the space they need in `SpaceChecker`, such as the run-up to a bowling lane (`Q175`), and have a test run it on this map.
  - Done when: the map checker and `SpaceChecker` find nothing wrong, old links and saved matches still lead to their tables, and **[needs human]** the maintainer has walked through the plan and approved it.

- [ ] **CS98. Build The Alley in 3D. [senior]**
  Depends on: `CS57`, `CS96`, `CS97`.
  - Furnish every room, and build the bars (`Q193`): the pub's counter, the snack bar and the tea house's. Leave clear ways between things for people to walk.
  - The main hall is a 1960s American bowling alley with lanes, ball returns, seats and a snack bar. Bring the pub, tea house, cabin, carrom lounge and garden looks into the new rooms and nooks.
  - Done when: walking through every room keeps to the drawing limit, and **[needs human]** each place is easy to find, feels roomy and looks like its region without caricature.

- [ ] **CS99. Make tables, machines and furniture finer. [senior]**
  Depends on: `CS96`. Read: `src/scenes/floor/StationShells.ts`, `docs/TASKS.md` `X2`, `X3`.
  - Rounded edges, turned legs, rails, trim, proper stools and chairs, and signs with depth, for the still tables and for the ones people play at. A table must not change its look when somebody sits down.
  - Add the furniture that halls need: benches, sofas, plants, pillars and rails. Share the catalogue of `CS57`.
  - Done when: a full hall keeps to the drawing limit, and **[needs human]** the set looks right together, close up and from across the hall.

- [ ] **CS115. Give players a name over their heads. [senior] [needs decision]**
  Depends on: `CS105`. Settle the colour in `ROADMAP.md` `Q190` first. Read: `src/multiplayer/FloorProtocol.ts`, `src/ui/TableCompany.ts`, `server/src/`, `ROADMAP.md` `Q191`.
  - Offer names made of two friendly words, checked so that no pair is rude. The server draws and keeps the name with the guest, and the page only asks for another. Limit how often it can ask.
  - Send a name as its own field, beside the id that seats and tables use. A username can then take its place, and a page or a saved table without one still works.
  - Show it over heads on the floor and at the tables, readable from across a room and never over cards or buttons. Use it where the game now says "Seat 3" as well.
  - Done when: tests cover the draw, a reload, a reconnect and an older page, and **[needs human]** names are readable on a landscape phone and do not clutter a full room.

- [ ] **CS116. Put staff at their posts. [senior]**
  Depends on: `CS106`, `CS98`. Read: `src/scenes/seats/`, `src/scenes/figures/`, `ROADMAP.md` `Q89`.
  - Dealers in a waistcoat at the card and dice tables, bartenders behind the bars, and a cashier at the desk. They stand with the weight of `Q188`, and look at who comes near.
  - At the table that somebody plays at, the dealer's hands deal, turn and collect the cards and chips at the pace that the table already has. A hurried round never waits for a hand.
  - Done when: tests show that no round takes longer than before, the halls keep to the drawing limit, and **[needs human]** the hands and the cards belong together, solo and online.

- [ ] **CS117. Serve drinks at the bars. [senior]**
  Depends on: `CS98`, `CS116`. Read: `ROADMAP.md` `Q193`.
  - Walk up, take a stool and pick from a short menu of drinks with and without alcohol that suits the bar. The bartender puts it down, and the mannequin holds it and sips. It is free, touches no chips and changes nothing in any game.
  - Every step has a button and a key. Others online see the glass. It stays at the bar when the player gets up.
  - Done when: a browser test orders a drink and leaves by keyboard alone, chips stay as they were, and **[needs human]** the sip looks natural in one's own eyes and from behind.

- [ ] **CS118. Bring guests to the floor. [senior]**
  Depends on: `CS115`, `CS116`, `CS117`. Read: `src/scenes/floor/FloorPeople.ts`, `src/casino/floor/FloorRoute.ts`, `ROADMAP.md` `Q190`, `Q192`, `Q195`.
  - What guests do is worked out apart from the drawing, from the map alone: walk between places on the usual routes, stop to look, sit at a bar, play for a while, and go. They have ordinary names in grey.
  - They play at any free table or machine, also at Coming Soon ones, with cards, dice and reels that move for show only. They leave as soon as a player walks up, and never delay Sit Down.
  - The server never hears of them. The floor map, seat counts and the screen reader text leave them out. They make way for players and never block a doorway.
  - A setting offers Empty, Quiet and Lively. How many come also depends on the quality level, after real players are counted. With reduced motion they stay where they sit or stand.
  - Done when: tests prove that no guest walks through a wall, a table or another guest, that none keeps a seat that a player wants, and that nothing counts them as players; the hall keeps to the drawing limit with 15 of them; and **[needs human]** the floor feels alive and not in the way.

- [ ] **CS28. Lay out the casino floor. [senior]**
  Depends on: `CS98`.
  - Lay out the Concierge hall and the five halls of `M22`, each one archway away, with a spot for every game of M13 to M18, in the nook of its region.
  - Games that are not built yet get their table and a Coming Soon sign (`Q172`), as in `CS97`.
  - From then on `MapChecker` reports what `SpaceChecker` finds, on every map and in the editor.
  - Done when: the map checker finds nothing wrong, seats at online tables survive the server update, and **[needs human]** the maintainer has walked through the plan and approved it.

- [ ] **CS29. Build the casino floor in 3D. [senior]**
  Depends on: `CS28`, `CS99`.
  - Furnish every hall, and build the cocktail bar in the Concierge hall. Staff and guests of `CS116`–`CS118` find their places here from the map alone.
  - Give each hall a character of its own and each nook the look of its region: carpet, lamps, ceiling, dividers and sign. The building itself stays Googie.
  - Done when: walking through every hall keeps to the drawing limit, visits leave nothing behind, and **[needs human]** the halls are easy to tell apart, feel roomy and show each region without caricature.

- [ ] **CS101. Replace models made in code with our own from Blender. [senior] [needs human]**
  Depends on: `CS61`, `CS99`. Not planned yet: it starts when the maintainer has set up Blender or similar software (`Q170`).
  - Replace one model at a time, beginning with what players see from closest. The one in code stays as the stand-in while the file loads, or if it cannot.
  - Done when: broken into tasks once the first model has gone through.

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
| Elevator (CS70) | The dial and floor buttons are legible, the doors open smoothly and reduced motion skips sliding. | Enter on desktop and a landscape phone. Use the test build in `e2e/elevator.spec.ts` to ride upstairs and back. | **[needs human]** Check timing, touch targets and the view through the doors. |
| Split 8-8 | Both hands animate fully before the next hand activates and the active hand is correct | [Set a pair of eights](TOOLS.md#2-browser-diagnostics), split and play both hands | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Split A-A | Each Ace gets exactly one card and auto-stands. A winning 21 pays 1:1 | [Set a pair of Aces](TOOLS.md#2-browser-diagnostics), then split | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Card stacking (K6) | Later cards and the dimmed or busted tint lie on top of the cards below, and a dealer card leaving the deck is not darkened by the deck's shadow | Split a pair, bust one hand, and watch the dealer draw to a long hand | Headless Edge 2026-12-22 at 1280 × 720 drew each in the right order, also after a reload mid-hand. **[needs human]** Check it on real hardware. |
| Card textures (U14) | Card faces draw after a quality change, and `scene.materials.length`, `scene.textures.length` and the count of `#cardmeister-internal-temp-container` stay flat once each card has been seen | Play 12 rounds, then switch quality in Settings several times | Headless Edge 2026-12-22: 12 rounds and four Settings visits kept one card back, one face per different card and one container. Headless Firefox drew the faces after a change to High. **[needs human]** Check it on real hardware. |
| Solo Leave (U3) | Leave and Q work while betting and after a round, and Leave is hidden during a hand | Play one solo round | Headless Edge 2026-12-22 passed at 1280 × 720. **[needs human]** Check it on real hardware. |
| Keyboard and screen reader (U15) | A round plays from page load through Sit Down, betting, play and Leave by keyboard alone, and a screen reader reads each change once without the countdown | Turn on NVDA or Narrator, load the page and play solo, then online | Playwright in headless Edge 2026-12-22 played both by keyboard and checked the text. **[needs human]** Listen with a real screen reader. |
| Per-frame layout (U16) | Seat badges and chip glides settle in the right place, also after resizing or turning the device | Resize the window during a split, and online or in the [seat preview](TOOLS.md#2-browser-diagnostics) | Headless Edge 2026-12-22: badges and chips landed exactly where they did before the change, with six and seven seats at 1280 × 720, 1024 × 768 and 844 × 390. **[needs human]** Check it on a real phone. |
| One shared interface texture (U17) | Every panel, badge and dialog looks and clicks as before, at all four UI scales | At each UI scale, play a solo and an online hand, then choose Leave during the online hand | Headless Edge 2026-12-22 at 1440 × 810 and 844 × 390 (3× density): the same layout as before at all four scales, with seat badges within two pixels at Large and X-Large. `e2e/hud-layers.spec.ts` checks the Leave dialog. **[needs human]** Check it on a real desktop and phone. |
| Moving between tables (`CS2`) | Joining and leaving the online table looks clean: nothing from the last table stays on screen, and signs, dialogs and Settings draw over the new one | Join, play a hand, open Settings, leave, and repeat, at each UI scale on a desktop and a landscape phone | Headless Edge 2026-12-22, 1440 × 810: four round trips left the same meshes, materials, textures, lights, cameras and page elements as at the start. **[needs human]** Check it on a real desktop and phone. |
| Table from the floor (`CS3`) | The table looks solid from every side at eye level, and the solo and online tables look as they did before | Play a solo and an online hand now. Walk round a table once `CS8` has built the floor | Headless Edge 2026-12-22: today's screens matched the old build apart from the pulsing sign. A test build with the floor at table height showed a skirt, two pedestals and closed rail ends from five eye-level spots. **[needs human]** Check both on real hardware. |
| Settings over the table (`U2`, `X12`) | Settings opens over a dimmed table with Display, Game and Online tabs and no dead buttons. It fits at every UI scale. Quality, UI scale, currency and Reset Funds show on the table at once. Online, the message and countdown stay readable above the panel | Open Settings on the welcome sign, during a hand, while cards are moving and at an online table. Try every tab and UI scale, then close it with Back, Escape and a click outside | Headless Edge 2026-12-22: at 1280 × 720, 932 × 390, 844 × 390 and 844 × 340 every tab fits at all four scales. Changing quality mid-deal redrew every card, Reset Funds mid-hand kept the bet, and an online table came through a redeemed code and a server restart with Settings open. **[needs human]** Check it on a real desktop and phone. |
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
| Round settlement outcomes (R4) | One full round at each outcome (3:2 natural, win, loss, push, dealer bust, both blackjack) pays accurately | Play or force each outcome and verify funds delta | Headless pass 2026-11-01: state and payouts only; timing still needs eyes |
| Player natural (U4) | The dealer turns the hole card and stops at two cards; the natural is paid 3:2 | Play rounds until the player is dealt a natural | Not checked |
| Standalone & touch viewport (P3) | Long-press/pinch on mobile or touch screens does not select text or zoom the page | Open on mobile/touch device or DevTools touch emulation, long-press and pinch | Not recorded |
| Offline Service Worker (P2) | Reload and play offline after the first load | [Serve a production build](TOOLS.md#5-checking-the-production-bundle) | Headless passes on 2026-11-01, 2026-12-17 and 2026-12-22 (`e2e/offline.spec.ts`) |
| Service worker updates (`L12`) | After a rebuild (or editing `index.html`), reloading serves the updated HTML and bundle with no old cache left, and offline play still works | Serve a production build, load it, rebuild or edit `index.html`, reload, check DevTools Application > Cache Storage, then go offline and reload | Headless pass 2026-12-22 (`e2e/offline.spec.ts`) with a changed game file; an edited `index.html` and a real browser profile not recorded |
| Casino floor look (`CS8`) | Rooms, signs, lamps, tables and stools look right from eye height. Bulbs chase round the signs, or stay still with reduced motion. The frame rate is smooth | `npm start` | Headless Edge 2026-12-22 at 1280 × 720, stills only. **[needs human]** Check the look and frame rate on a real GPU and a landscape phone |
| Casino map editor (`CS53`) | Finding your way round the plan and the 3D view feels easy, by mouse and by keyboard. Dragging a table keeps up with the pointer in both | `npm start`, then `?editor=1` ([keys](TOOLS.md#2-browser-diagnostics)). Move the plan, zoom, walk, fly, and drag a table in each view | Headless Edge 2026-12-22 at 1440 × 810: `e2e/casino-editor.spec.ts`, and stills of both views, of flying and of the warning before replacing a changed file. **[needs human]** Try it on a real GPU |
| Laying out a room (`CS54`) | Drawing a room, shaping its walls, and adding a doorway and tables feels quick, by mouse and by keyboard. Both views keep up with the pointer, and things snap where you expect | `npm start`, then `?editor=1` ([keys](TOOLS.md#2-browser-diagnostics)). Add a room and a round room beside the others, drag corners, sides and bends, and add doorways and tables. Undo it all, or do not save | Headless Edge 2026-12-22 at 1440 × 810: `e2e/casino-editor.spec.ts`, and stills of a new round room, a bent wall and the problem list. Drawing the 3D view again took a few milliseconds for a table and some 20 for a wall. **[needs human]** Try it on a real GPU |
| Colours and lights of rooms (`CS55`) | The panel is pleasant to use, and changing a colour feels direct. The six ceilings, the colour schemes and the four wallpapers look right | `npm start`, then `?editor=1`. Choose a room, try each scheme and wallpaper, open some colours, and copy a look to another room. Then walk through every room and look up. Undo it all, or do not save | Headless Edge 2026-12-23 at 1440 × 810: `e2e/casino-editor.spec.ts`, and stills of the six rooms, the four wallpapers and the open colour sheet. **[needs human]** Try it on a real GPU, and in Firefox |
| Rooms of any shape (`CS51`) | The Rotunda's wall looks round, with no flat spots, gaps or flicker, also at its doorways and in the rooms round it. Walking along it is smooth | `npm start`. Walk once round the Rotunda, close to the wall, and through every doorway | Headless Edge 2026-12-22 at 960 × 540: stills of the Rotunda and every room next to it. Stills of a test map with a garden, a terrace and slanted walls also looked right. **[needs human]** Check the round Rotunda on a real GPU |
| Casino floor walking (`CS8`) | Walking, turning, looking round and tapping to walk feel smooth and easy to control, at a comfortable speed, and nobody feels queasy | `npm start`, with a mouse, by keyboard and on a landscape phone | Headless Edge 2026-12-22: keys, drags, and taps on carpet, table and sign at 1280 × 720 and 844 × 390 with emulated touch, and reduced motion. The maintainer said on 2026-12-22 that walking feels good, without naming the device. **[needs human]** Check it on a landscape phone |
| Sitting down from the casino floor (`CS8`) | The camera glides down to the table and back up smoothly and at a comfortable speed. The table does not change its look on the way, and nothing blinks in or out. The card at the table is easy to read and press | `npm start`. Tap a Blackjack table and press Sit Down, play a hand, then Leave. Do the same with Join Open Table while a local server runs, and once with reduced motion | Headless Edge 2026-12-22: stills of the glide at 1280 × 720, and `e2e/casino-floor.spec.ts` for solo, online, reloads and reduced motion. The maintainer said on 2026-12-22 that the glide feels good, without naming the device. **[needs human]** Check it on a landscape phone, and the frame rate at each graphics quality on both |
| Floor map (`CS9`) | The Floor Map button is easy to read and tap, and covers nothing: not the dealer's score, the message sign, the funds or your own cards. The map is easy to read and scroll | `npm start`. At each UI scale, open the map on the floor, while betting and after a hand, solo and online, on a desktop and a landscape phone | Headless Edge 2026-12-24: `e2e/floor-map.spec.ts` measured the button at all four scales at 1440 × 810 and 844 × 390. **[needs human]** Tap it on a real phone |
| Out of chips (`L5`) | The message in the betting panel is easy to notice and read, and fits the panel | `debug.setFunds(0)` while betting, then Reset Funds in Settings, at each UI scale | Headless Edge 2026-12-24: `e2e/keyboard.spec.ts` checks the words, the reset and the next round. **[needs human]** Read it on a desktop and a landscape phone |
| Signs on the casino floor (`CS68`) | Each sign looks like a cast marker in the Googie style, the Coming Soon barrier does not look like a button, and the text is easy to read. The rules are easy to scroll by touch | `npm start`. Use the floor map to visit every kind of game, press Rules, and try each UI scale | Headless Edge 2026-12-24: `e2e/station-signs.spec.ts` checks that the words fit and that nothing is covered at all four scales at 1440 × 810 and 844 × 390. Stills at Normal and X-Large looked right. **[needs human]** Read the signs on a landscape phone and a real GPU |
| Slot machines (`CS14`, `CS110`) | The machine looks like a real one, and the pay table on its glass is easy to read. Pulling the handle feels natural with a mouse and with a finger, and a quick pull spins the wheels harder. The wheels look heavy, and clunk into place one after another. The buttons on the console are easy to hit, and the hands that press them look natural. The lamps are lively without being tiring. Winning lines are easy to follow. With reduced motion the result appears at once and nothing moves | `npm start`, then `?game=slots-classic` and `?game=slots-video`. Bet with left and right clicks, and with taps and long presses on a phone. Pull the handle gently, hard and halfway, and press Spin and Stop, at each UI scale | Jest covers the wheels at every strength, the handle, the lamps, the pay glass and the framing. `e2e/slots.spec.ts` bets with the machine's buttons, pulls its handle, and checks exact balances, reloads and button sizes at every UI scale. **[needs human]** Check all of it on a real GPU and a landscape phone |
| The touch screen slot machine (`CS111`) | The screen is clear and lively, and everything on it is easy to read. Chips are easy to touch, and the button feels like the only real one. The last reels keep you in suspense when two moons are showing. Big wins feel big without being tiring, and free spins are easy to follow. With reduced motion nothing flies or flashes | `npm start`, then `?game=slots-touch`. Bet with left and right clicks, and with taps and long presses on a phone. Play until free spins come, and reload in the middle of them, at each UI scale | Jest covers the exact return, the plan of a spin, the celebrations and the framing. `e2e/slots.spec.ts` touches the chips, and checks that free spins survive a reload and cost nothing. **[needs human]** Check all of it on a real GPU and a landscape phone |
| Baccarat (`CS16`) | The felt, the scoreboard and the totals are easy to read. The cards come out and turn at a pace that builds suspense without dragging, and a press hurries them. Tapping a spot puts the chosen chip where you expect, and holding it takes one back. With reduced motion the result appears at once | `npm start`, then `?game=baccarat`. Play until a third card, a tie and a pair have come up, at each UI scale, on a desktop and a landscape phone | Headless Edge with SwiftShader, 2026-12-25: `e2e/baccarat.spec.ts` checks exact balances, reloads, taps, holds and right-clicks with a mouse, and the size of every button and spot at all four scales at 1440 × 810 and 844 × 390. Stills of betting, dealing and the result looked right. **[needs human]** Check the pace on a real GPU, and tap and hold the spots on a real phone |
| Craps and its dice (`CS73`) | Holding, shaking and flicking the dice feels natural with a mouse and with a thumb. A gentle and a hard throw look different. The spots are easy to read and tap, the line on the felt says what to do next, and the pace is right. Changing the rules is easy to understand | `npm start`, then `?game=craps`. Toss gently, hard and to each side, and let go without a flick. Play until a point is made and a seven ends a round, with Odds, Come and Place bets. Pick another version under Rules, then your own mix | Headless Edge with SwiftShader, 2026-12-27: `e2e/craps.spec.ts` checks exact balances by mouse toss, touch, button and key, reloads, changed rules, and the size of every button and spot at all four scales at 1440 × 810 and 844 × 390. Stills looked right. **[needs human]** Toss on a desktop GPU and a real landscape phone, and judge the pace |
| Craps with others (`CS26`) | The chips and seats of the others are easy to tell from your own. It is clear when to press Ready and whose turn it is. Tossing with a slow connection still feels like your throw, and the wait between rolls is right | Two people on different networks, one on a phone, join the open table at Craps. Take turns with the dice, turn a phone's connection off and on while holding a point, and leave with a bet on the Pass Line | Headless Edge with SwiftShader, 2026-12-28: `e2e/craps-online.spec.ts` plays two browsers, one of phone size, with exact balances, a hand toss, a reload with a point and a bet that plays on after leaving. Stills at 1440 × 810 and 844 × 390 looked right. **[needs human]** Play it with a friend |
| Betting spots on the felt (`CS15`) | A tap on a spot puts a chip exactly there. Holding it takes one back and opens no menu. Stakes and winnings are easy to tell apart | At the Baccarat table (`CS16`), with a mouse and on a touch phone: bet on every spot, take chips back, clear them, and play until several bets win at once | Unit tests cover the layout and the press. **[needs human]** Try it on a desktop and a real phone |
| Calling shots and spin in pool (`CS103`) | A new player finds the spin without being told, and draws the cue ball back. The rings make it clear which ball and pocket are called, and naming others is easy. The table looks right for each game | Play Pool alone on a desktop and a landscape phone. Drag the red dot down and hit the cue ball firmly at a ball close by. Then pick Call-Shot Eight-Ball under Rules, and try British Blackball and World Nine-Ball for their tables | Jest covers called and uncalled balls, the messages and how a call follows the aim. The controls were seen in headless Edge at 1280 × 720 and 844 × 390 on 2026-12-29 |
| Jumping the cue ball (`CS104`) | A jump over a ball is possible but not easy, and the dotted way is easy to follow. The figure holds a steep cue naturally. A ball that flies off the table lands on the floor where you expect | Play Pool alone. Lean in, raise the cue with the slider beside the white ball or with E and F, and jump over a ball at different strengths. Add side spin to curve round one. Then try it on a landscape phone | Jest covers hops, energy, fouls, re-spotted balls, the dotted way and how the hands hold the cue |
| Your own body on the floor (`CS105`) | Looking down shows your legs and feet, which step as far as you walk. From Behind shows the whole figure and never looks through a wall. Others walk smoothly, in the same colour that they see themselves in | Walk and look down on a desktop and a landscape phone. Press V or From Behind, and turn next to walls and in the elevator. Then open the casino in two browsers and walk past each other, sit down in one, and ride to another floor | Jest covers the steps, the camera behind the player and how visitors follow the server's news |
| Your own seat at the card tables (`CS106`) | Blackjack and Baccarat open with your own eyes on a desktop and from above on a phone, and the page remembers a change. Your hands put chips down, take them back, knock for a card and wave to stand. Dragging looks round, and the view comes back. Cards, bets and signs are readable from the seat | Play a few hands of each on a desktop and a landscape phone, split a pair, and press T or From Above in between. Join an open Blackjack table in two browsers and watch each other bet | Jest covers what the view must hold on three shapes of screen, the way of the hands, and the seats. |
| Throwing darts from the line (`CS107`) | You walk to the line, and your own hand holds the dart in sight. A flick throws it, and the arm, the dart and the board belong together. The board is easy to aim at from the real distance. Others stand aside, and everyone can see who throws and what is left on the slate | Play Darts alone on a desktop and a landscape phone. Walk up with the keys, with a tap and with the button, step along the line, and throw with a flick and with Throw. Try The Board and From Behind. Then play in two browsers and watch each other | Jest covers the walk, the stance behind the line, the grip, the timing of the arm and what others are sent. Seen in headless Edge at 1280 × 720, 844 × 390 and 390 × 844 on 2026-12-29 |
| Bodies with weight (`CS113`) | A walk, a run, a turn and a stop look and feel like a person with weight, and never like a delay. Feet stay where they stand, and hips follow the eyes | Walk, run and stop on the floor in your own eyes and From Behind, circle the pool table, step along the darts line, and watch another player do the same in a second browser | Jest proves that no planted foot slides, that nothing jumps and that everybody comes to rest |
| Steering with the mouse (`CS114`) | Looking round needs no button, and its speed feels right. It is easy to find out how to free the mouse, and the list of keys says all that is needed. From behind, the camera goes round the figure | Walk off with W, look round, run with Shift, open the floor map and close it, sit down with a click and stand up again. Play Pool and Darts the same way, press V, and try each speed under Settings, Controls | `e2e/casino-floor.spec.ts` steers with the mouse in headless Edge, frees it with a menu and sits down with a click |
| The elevator car (`CS108`) | The car looks like polished brass, red velvet and a moulded ceiling. The buttons are easy to hit with a finger, and the hand that presses one looks natural. The doors no longer cut into the walls | Tap a button on the panel from the back of the car and from close by, on a desktop and a landscape phone, in your own eyes and From Behind. Then ride with the Elevator button and with E, and watch the doors open and close | Jest covers where the rider stands, what each point of the panel means and the timing of the hand. `e2e/elevator.spec.ts` rides by tapping a button |
| The hand that holds the dice (`CS124`) | The fingers close round the dice as the hand takes them, stay closed while it shakes them, and open as it lets go. No die shows through a finger | `npm start`, then `?game=craps`. Take the dice, shake them slowly and fast, and throw, in your own eyes and from above. Watch another player do the same in a second browser | Jest covers how far the fingers are from the dice from every place. **[needs human]** Watch it on a desktop and a phone |
| Leaning over the pool table (`CS125`) | The cue and the arms stay beside the body in every shot, also for the broadest characters. A leg goes up on the rail smoothly for a far ball, the other foot stays on the floor, and it looks natural | Play Pool as the Tourist and as the Rancher, in your own eyes and From Behind. Lean in for balls near the rail, along the rail, and a little out of reach across the table, and turn round the ball while down | Jest covers shots in every direction from all over the table for three bodies. **[needs human]** Watch it on a desktop and a phone |
| The characters (`CS122`) | They look like people from a late nineties game, near by and across the hall. Nothing tears or sticks out when they walk, run, sit, lean over a pool table or throw dice, and looking down shows your own body and feet | Pick each character under Settings, Character. Walk and run in your own eyes and From Behind, then play Pool, Darts, Craps, Blackjack and a slot machine. Watch another player do the same in a second browser | Jest covers the height, the bones, the hands on the table and the view of one's own feet. Seen in headless Edge at 1100 × 620 on 2026-12-30 |
| The signs over the doors (`CS119`) | Each room is easy to tell by its sign from across the hall. The flashing words draw the eye without being a nuisance, and nothing sticks through a wall or the ceiling | Walk round both floors on a desktop and a landscape phone, look at every sign from both sides, and ride the elevator between them. Then ask the system for less motion and check that the words stay lit | Jest covers how the words flash, the space beside every sign and the choice in the map editor. Seen in headless Edge at 1280 × 720 on 2026-12-30 |
| The Craps table with your own body (`CS109`) | The table looks like a real one, and every spot can be read from where you stand and from above. Taking the dice, shaking them and letting them go feels natural with a mouse and with a finger, and the numbers are easy to read where the dice stop | `npm start`, then `?game=craps`. Bet with left and right clicks, throw gently, hard and to each side, let go without a flick, and press Roll. Do the same from above, on a landscape phone, and with a second player who watches | Jest covers the flight, the reach of the hand from every place and the layout. `e2e/craps-online.spec.ts` checks that two browsers see the same hand and the same throw |
| Settings button (`U18`) | The gear is easy to tap, and stays clear of the funds panel and the action buttons | On a landscape phone at each UI scale: open Settings while betting, during a hand, online and on the casino floor | Headless Edge 2026-12-24: `e2e/floor-map.spec.ts` measured it at all four scales at 1440 × 810 and 844 × 390. **[needs human]** Tap it on a real phone |
| Play-money notice (`U8`, `CS67`) | "Play money only. No real gambling." is easy to read on the loading sign and at the entrance, and goes once you walk into the next room | Load the game at each UI scale, on a desktop and a landscape phone | Headless Edge 2026-12-25: `e2e/floor-map.spec.ts` checks at all four scales at 1440 × 810 and 844 × 390 that it covers nothing. **[needs human]** Read it on a landscape phone |
| Shared casino floor (`CS11`) | The number seated beside Open Table in the floor map is easy to read. The words that offer another table are clear, and moving there does not feel abrupt. On the playtest server, the connections of everyone on the floor fit within what Apache can carry | Open the map on a desktop and a landscape phone while others sit down. Fill a table with seven browser profiles, then try to join it. After installing on the server, repeat the steps in [Size it](HOSTING.md#5-size-it) | Headless Edge 2026-12-26: `e2e/shared-floor.spec.ts` checks the counts, the offer and the way back to a seat. A local load test ran 35 players and 20 walkers. **[needs human]** Read it on a real phone, and check the server |
| Cashier and Concierge (`CS10`) | The register and marquee are easy to spot, the refill is clear and the seat timer stays readable | Visit from the floor and from an online table on a desktop and a landscape phone. Refill, check the rules and return | **[needs human]** Check the booth, feedback, scrolling and touch targets at each UI scale |
| Opening the casino (`CS67`) | The page opens at the entrance in reasonable time. The floor runs smoothly, and so does sitting down at each game. The new icon and the name Damn Simple Casino show in the tab and once installed | Load a production build on a real landscape phone and a desktop GPU. Install it on the phone, then open it with the connection off and play each game | Headless Edge 2026-12-25: `e2e/offline.spec.ts` opened the casino and all three games with the site out of reach, and through an update. **[needs human]** Check speed, frame rate and the installed icon on real devices |
| House rules (`U7`) | The Rules tab in Settings is easy to read | Open Settings at a table, then Rules, at each UI scale | Headless Edge 2026-12-24: `e2e/dialogs.spec.ts` checks that the text fits at 1440 × 810 and 844 × 390, and stills at Small, Normal and X-Large looked right. **[needs human]** Read it on a landscape phone |
| Bet chips | A click or tap adds a chip; a right-click or a long press takes one off without opening a menu or adding it back; Clear empties the bet; Confirm waits for the minimum | Betting panel, with a mouse and on a touch phone, at each UI scale | Headless pass 2026-11-16 at the default scale: values and enabled states only |
| Loading sign and dialog marquees | The sign fades into the casino entrance. Bulbs chase around each dialog and stay lit and still with reduced motion. The recovery code is visible on opening. | Throttle the network and reload. Open Reset Funds, Redeem Recovery Code and `debug.setFunds()`. | Headless Edge 2026-12-20 at 1440 × 810 and 844 × 390, confirmation at Small, Normal and X-Large, reduced motion, and headless Firefox passed layout, bulbs and the error sign. Edge 159 also passed `e2e/dialogs.spec.ts` and emulated touch scrolling to Done at 568 × 320, 844 × 390 and 320 × 568. **[needs human]** Check chase pace and smoothness during loading on a real GPU and a phone. Check touch scrolling and Copy on the phone. |
| Chips on the table (X4) | Each hand's stake sits as chips above its cards and matches the bet through a double, a split to four hands and insurance; a loss clears it, a push leaves it, a win adds winnings beside it; the panel's bet shows on the felt while betting | Bet, double, split to four, take insurance and win a natural, at all four UI scales, then reload mid-hand | Headless Edge 2026-12-17 at Normal scale in 1440 × 810, 1024 × 768 and 844 × 390, and one natural in headless Firefox: placement, amounts, ½ and $1 chips and reload pass. A tall stack's lean reaches the result sign on a phone, which draws over it. **[needs human]** Check the look and the glide on a real GPU, and how much of the betting preview the bet panel hides at Large and X-Large |
| Dialog theme | Settings, the reset-funds confirmation, the bet panel, and the debug windows are readable, unclipped, and consistent; Cancel, Escape, and a click outside all dismiss the confirmation | Settings at each UI scale, Reset Funds, `debug.setFunds()` | Headless pass 2026-11-14 at all four UI scales (1280x720) and at 844x390; real GPU and touch not tried |
| Deck stack | The deck sits fully on screen beside the dealer, reads as a stack of cards, and gets shorter as the shoe empties and taller after a reshuffle | Play several rounds, then `debug.forceReshuffle()` | Headless pass 2026-11-14 at 16:9 and 844x390. Headless 2026-12-17 at 1024 × 768: the wider camera keeps the deck fully on screen |
| Deal animation | A card leaves the top of the deck face down, arcs over the table, turns over in the air, and lands square; the pace feels right and nothing flickers | Deal, hit, double, split, and a dealer draw | Headless pass 2026-11-14 in slow motion: path, turn, and final pose only; feel and frame rate need eyes |
| Googie UI & 1960s Vegas table | The script signs and Righteous captions are legible; the half-moon felt's legend reads unmirrored; the padded armrest, brass nails, chip rack, discard holder, carpet and lamp pool look right on a real GPU; the red card backs and the status sign on the felt stay clear of the cards at every UI scale | Open the table, bet panel, an active and a split hand, Settings, Reset Funds confirmation, and `debug.setFunds()` at all four UI scales (16:9, 4:3 and mobile landscape) | Headless Edge 2026-12-17 at Normal and X-Large, 16:9, 4:3 and 844 × 390. **[needs human]** Check colour, contrast, text crispness and the lamp's falloff on a real GPU and a phone |
| Solo card rendering (`X1`) | Cards land and flip correctly, split hands and chips stay aligned, and faces reload at the selected quality. | Deal, hit, split, reveal the hole card, reload a hand and change quality in Settings. | Headless Edge with SwiftShader, 1024 × 650 window, 2026-12-18 passed mesh, face texture and orientation checks through split, hit, dealer reveal and settlement. **[needs human]** Check timing, chip alignment, reload and quality changes on a WebGL device. |
| Multi-seat layout prototype (`MP23`) | All 7 (and fallback 6) occupied spots align over their painted felt circles (`MP39`), fixed hands with 2–4 splits, projected seat labels and bets, active-seat highlight, and betting panel stay readable and unclipped on a landscape phone | Run `?game=blackjack&previewSeats=7` and `?game=blackjack&previewSeats=6` (or `window.debug.previewMultiSeatTable(7)`) on desktop and a real landscape phone | Headless Edge with SwiftShader, 1440 × 810, 2026-12-19 (`MP39`): 6 and 7 circles line up under their seats, and switching from 7 to 6 repaints the felt. Automated Edge 159.0.4402.55 (Node v26.13.1), 2026-12-20: `?previewSeats=7` and `?previewSeats=6` render 7/6 badges at 1440 × 810 and 844 × 390, and a live `MAX_SEATS=6` two-player round passed (`e2e/multiplayer-recovery-and-modes.spec.ts`). **[needs human]** Check a real landscape phone, the betting panel, and visual alignment; First Decision Point (`ROADMAP.md` Q25) |
| Online Settings round trip (`MP27`) | Opening Settings mid-online-hand and returning keeps the WebSocket alive and redraws live table state (including 6-seat felt spots) without dropping the seat | Join an online table, open Settings during betting/turn, change UI scale or quality, click Back to Game | Automated Edge 159.0.4402.55 with SwiftShader, 2026-12-20: opening Settings mid-turn and returning kept the WebSocket open (`wsCloseCount === 0`) and completed the pending Double (`e2e/multiplayer-gameplay.spec.ts`). **[needs human]** Check quality/UI-scale changes and redraw on real hardware. |
| Online two-browser play & offline fallback (`MP28`) | Two browsers play full rounds (Bet, Pass, Same Bet, Hit, Stand, Double, Split, Insurance, Leave warning, reconnect banner) with smooth mid-round and dealer animations (`MP40`) and accurate non-turn `StatusUI`/`SeatHudUI` scores and outcomes (`MP41`); stopping the service leaves Solo playable offline; empty `<meta name="dsb-multiplayer-url">` hides Join with zero network requests | Run local `server/` + dev client in two browser profiles and a landscape phone; stop `server/` to verify Solo fallback | Automated Edge 159.0.4402.55 with SwiftShader (Node v26.13.1), 2026-12-20: baseline round, socket drop/reload/restart resilience, Insurance/Split/Double/Hit/Stand/Pass/Same Bet/Leave, outage Solo fallback, and online-disabled zero-network Solo all passed (`npm.cmd run test:mp-e2e`). Fixed `NavigationUI` keeping `joinOnlineButton.isHitTestVisible = false` when first-frame `deltaTime === 0` (`fe9bb47`). **[needs human]** Check real-GPU animation pacing, touch, and landscape-phone readability. Compare time to first action and frame rate at seven and six occupied seats. |
| Online guest recovery (`MP29`) | Generating a recovery code in Browser A and redeeming it from Solo Settings in Browser B (`MP42`) transfers exact online balance, immediately disconnects Browser A's live WebSocket (`MP37`), seats Browser B directly with no throwaway ghost seat, rotates the code, and leaves solo saves untouched | Settings > Online Guest Recovery across two clean browser profiles | Automated Edge 159.0.4402.55 with SwiftShader, 2026-12-20: code generated in A, redeemed from Solo Settings in C, revoked A (`session_replaced`), rotated code, restored exact `2050` half-chip balance with one seated seat, and kept Solo `damnSimpleBlackjack_funds` (`"777"`) untouched (`e2e/multiplayer-recovery-and-modes.spec.ts`). **[needs human]** Check dialog layout and copy button on real devices. |
| Hosted playtest (`MP34`, `Q33`) | The published image installs, the password guards the page, two people play from different networks, and an update mid-round keeps seats and bets | Follow [HOSTING](HOSTING.md) from the top on the real server, run its load test there, then run `update.sh` again during a round | Container rehearsal 2026-12-21: install, update, automatic return from a broken version, rollback and restore passed. Bots played through the Apache, Nginx and Caddy examples and kept their seats after disconnects. Real server 2026-12-21 (`fd8c0c5`, Apache behind Cloudflare): the image installed without signing in to the registry, the certificate and password worked, and the load test passed with 35 clients. Two headless Edge profiles played a round, then kept their seats and bets through an `update.sh` during another. **[needs human]** Two people on different networks, and phones on mobile data. |
| Multiplayer seat perspective (D16, Q21) | From both ends and the centre, check the same deal stays at the same numbered spots. Read the dealer, local hand, split totals and timer. Inspect another seat’s splits, resize, reopen Settings and reconnect. | [Preview](TOOLS.md#2-browser-diagnostics) and [local multiplayer](LOCAL-MULTIPLAYER-TESTING.md) on desktop and a landscape phone, including X-Large. | Headless Edge 159 with SwiftShader, 2026-12-21, 1440 × 810 and 844 × 390 passed the end-seat preview checks and return to Solo. Two browsers saw different views. The player who opened Settings returned to the same view. **[needs human]** Check readability, touch targets and dealing speed on real hardware. |
| Casual floor and elevator (`CS45`) | Each room looks like its region, signs are easy to read, and the elevator's needle, button light and doors keep time with the ride | Ride to Casual Games, walk through all rooms on a desktop and a landscape phone | Headless Edge with SwiftShader, 2026-12-29: every room, the ride and the button light were seen in screenshots. Real graphics cards and phones are open. |
| Pool from the ground (`CS46`, `CS94`) | Walking, aiming and the push of the cue feel good by mouse, touch and keys. Figures move like people, and the picture is smooth on a phone. The easy computer can be beaten | Play a frame of each version in first and third person, alone and with a second browser, and reload during a turn | Headless Edge with SwiftShader, 2026-12-29: every view was seen in screenshots, at desktop and phone size, and `matches.spec.ts` passed. Feel and frame rate are open. |
| Darts (`CS78`) | A flick and the button both feel good, and neither has a clear advantage | Play 301 both ways on a desktop and a phone | Headless Edge with SwiftShader, 2026-12-29: played by keyboard, alone and online. The flick is open. |
| Crokinole (`CS47`) | The finger's sway makes a 20 a matter of timing, neither easy nor hopeless | Play a game on a desktop and a phone | Headless Edge with SwiftShader, 2026-12-29: played by keyboard, alone and online. Feel is open. |
| Solo curved table-surface status (`Q34`) | Curved luminous lettering sits cleanly between "BLACKJACK PAYS 3 TO 2" and the double insurance arc without clipping or mirroring; cards (resting and flying) and chip stacks draw above the text; 2D felt-surface sparkles/waves/embers and 3D rising pop-out bursts (Win/Blackjack) match quality levels (`Low` off, `Medium` reduced, `High`/`Ultra` full) and respect `prefers-reduced-motion` | Play solo hands covering Your Turn, Insurance, Win, Blackjack, Bust, Push, and Dealer Wins across Low/Medium/High quality and reduced motion | **[needs human]** Check curve alignment, legibility, draw order under cards/chips, 2D/3D particle feel and frame rate on a real GPU and landscape phone. |

## Found while working

Note anything out of scope here instead of fixing it in the current task.
Include the file or symbol, what you saw, and why it matters.

- A mouse that another computer shares over the network with Deskflow does not turn the camera
  on the floor (`MouseLook.ts`), although the page tells a caught mouse without movement from a
  working one. The maintainer has set it aside (2026-12-30). Find out first which events reach
  the page.

- `CRAPS_RULES` has no version for Macau. Its official rules are in dispatch 53/2010 of
  the Secretary for Economy and Finance, but the site of the Official Gazette could not
  be reached on 2026-12-27. Add a version if they differ from Singapore's. Britain's
  regulations of 1994 seem to pay Any Craps a fraction more than 7:1, but it is garbled in
  the published text, so the British version keeps 7:1.

- Server tests that start a real server can fail with `fetch failed` and `bad port`. They
  take any free port, and `fetch` refuses some, such as 6000 and 10080. Windows can hand
  those out when its range of ports starts at 1024. `startTestServer` in
  `e2eHelpers.ts` and `startLocalServer` in `ServerUnderTest.ts` could take another port.

- `CardTextureCache` keeps every face seen until the quality changes. A full deck
  is about 100 MB of video memory at Medium, 400 MB at High and 1.6 GB at Ultra,
  and Babylon keeps each texture's canvas in ordinary memory too. A card covers
  roughly 100 pixels at 1280 × 720, so consider smaller sizes for High and Ultra
  or dropping the faces unused for longest. Worth doing before phones enter a
  3D floor (`CS8`).

- `CardLayout` spaces dealer cards evenly however many there are. On 2026-12-22 a
  nine-card dealer hand, forced with a shoe of twos, ran under the deck, the
  discard holder and the action buttons at 1280 × 720. Real shoes almost never
  deal eight cards to a dealer. Overlap the cards once a hand is that long.

- The message-limit test in `server/src/__tests__/Security.test.ts` failed once
  on 2026-12-21 (Windows) with `TypeError: fetch failed` while creating its
  guest. Type checks and lint were running at the same time. Six repeats of the
  suite and four of the whole server suite passed, so the cause is unknown. If it
  returns, log the error's `cause` in `bootstrapGuest` first.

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

- A guest removed for idling is seated again at once. `closeBetting` releases
  the seat after `idleMissedWindowsLimit` missed windows and `TableActor` closes
  the connection, but `OnlineClient` ignores the close code and reconnects, and
  `SeatRegistry` seats whoever joins. An open tab can hold a seat indefinitely,
  which defeats `ROADMAP.md` `Q28`. Found on 2026-12-20 by running the engine
  and reading the client, not yet in a browser. The `seat_released` message from
  `AD8` could carry an idle reason; what the player then sees needs a decision.

- A save from before `GameState` gained `Dealing` (June 2025) uses the older
  state numbers. A round in progress still loads and plays (`OldSaves.test.ts`),
  but a finished one loads as the dealer's turn and settles a second time, so a
  winning hand is paid twice. It needs an 18-month-old prototype save, so weigh
  that before adding code for it. Found on 2026-12-22.

- Some code still assumes the default rules, which matters once `AD4` can change
  them. `DebugManager` pays forced results through `Payouts` without the game's rules
  and adds hands up to `Constants.MAX_SPLIT_HANDS`. `index.ts` sets
  `MAX_RENDERINGGROUPS` from the same constant, and each hand draws in a group of its
  own, so a rule that allows more than four hands needs more groups. Found on 2026-12-24.

- Online tables ignore `ALLOW_RESPLIT_ACES`: `resolveIfFinished` in `TableRoundFlow`
  stands split Aces before they can be split again. Solo follows it (`ROADMAP.md`
  `Q101`). No online table turns it on. Found on 2026-12-24.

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
