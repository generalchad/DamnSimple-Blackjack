# ENGINEERING

The rules every change follows, whoever writes it. New here? Start with
"First 15 minutes" in `CONTRIBUTING.md`. `CONTEXT.md` describes the
architecture and current behavior, `ROADMAP.md` the plan, and `TASKS.md` a
step-by-step recipe for each kind of change.

## 1. Setup and commands

You need Node.js (with npm) at the version in `DamnSimple-Blackjack/.nvmrc`, and
a browser with WebGL. Nothing else.

All commands run in the npm root, `DamnSimple-Blackjack/`, not the Git root.
The Git root holds the docs.

| Task | Command |
|------|---------|
| Install | `npm install` |
| Run | `npm start` (webpack dev server on port 5555, opens a browser) |
| Test | `npm test` |
| Type-check | `npx tsc --noEmit` |
| Build | `npm run build` |
| Coverage | `npm run test:coverage` (added by `TASKS.md` S7) |
| Lint | `npm run lint` (added by `TASKS.md` S8) |
| Format | `npm run format` (added by `TASKS.md` S9) |
| Format check | `npm run format:check` |

**The gates.** Before a change is complete, and before every commit:

```sh
npm test
npx tsc --noEmit
```

Run `npm run build` as well when the change touches `webpack.config.js`, the
entry point, assets, or an import that could break bundling. Once M5 lands,
`npm run lint` and `npm run test:coverage` join the gates. There is no CI yet;
do not claim a gate passed unless you ran it.

`npm run build` currently writes a very large bundle because
`devtool: 'inline-source-map'` is in the shared config. That is a known defect
(`ROADMAP.md` M5), not a reason to skip the build when bundling could break.

## 2. Design priorities

Readability, maintainability, and extensibility come before cleverness and
before saving a few lines. This codebase is small enough to keep legible and
large enough that a race or a duplicated payout has already caused real bugs.
Every change leaves the code easier to read and extend than it found it.

Four rules come first, because the rest follow from them:

1. **Data structures first.** Get the types right and the code follows.
   Prefer a type that cannot hold a wrong state over code that checks for one.
   `HandScore` carries softness instead of making every caller recompute it;
   `RulesConfig` carries rule toggles instead of reading a mutable global;
   three insurance facts replace one overloaded boolean.
2. **No special cases.** A branch for one kind of hand or one caller means an
   abstraction is missing. Split-aces behavior, dealer blackjack, and payout
   math each get one home. If a new `if` says "the other kind", stop and name
   the abstraction.
3. **Never break players.** A save that loaded yesterday loads today. Keys
   and serialized shapes are compatibility surfaces: add fields with defaults,
   keep reading the legacy single-hand key, and do not clear a valid save
   because a new field is absent. A regression is a bug even when the new
   behavior is "better"; changing behavior on purpose is a recorded decision
   (`ROADMAP.md` section 2).
4. **The compiler and tests enforce; docs explain.** If a rule can be a type,
   a private field, an enum, or a test, make it one and delete the prose. Docs
   keep only what code cannot say: why, browser behavior, decisions, and the
   plan.

- **Readable.** Small functions with descriptive names, early returns, named
  constants instead of magic numbers, one concept per module. When a file
  passes roughly 800 lines of non-test code, split it along its existing
  seams (`TASKS.md` M5) rather than adding to it. `GameActions`,
  `CardVisualizer`, and `DialogFactory` are past that line today.
- **Maintainable.** One source of truth per fact. Option lists are tables
  (`QualitySettings`, `UIScaleSettings`, `ActionButtonDescriptor`), so a new
  entry is one row. Delete dead code instead of keeping it "just in case";
  `MainMenuScene`, `PlayerFunds.instance`, and `SplitRules.isSplitAcesHand`
  are currently dead. Keep pure logic apart from Babylon so it can be tested
  in Node. When code and docs disagree, fix the docs in the same commit.
- **Extensible.** New behavior plugs into an extension point instead of a
  special case: a pure function in `src/game/rules/`, a `GameState` or
  `GameResult` variant, a `PlayerHandInfo` field, a `Constants` value read
  through `RulesConfig`, or an `AnimationSink` method. If a feature fits none,
  stop and design one rather than bolting it on.
- **Consistent.** Copy the nearest existing pattern (naming, error handling,
  module layout, test style) instead of inventing one. Ids other code or docs
  cite (`F-xx`, `Mx`, `Dx`, task ids) are never renumbered.

## 3. Architectural rules

The layers and what each owns are in `CONTEXT.md` section 3.

- Dependencies point downward: `index -> scenes/ui -> game -> rules`,
  `game -> { Constants, GameStorage }`. `src/game` never imports
  `@babylonjs/*`, a scene, or a UI module. `src/game/rules` imports only
  `Card` and `Constants`.
- `src/game/rules/` is pure. It returns values; it does not mutate hands,
  funds, or storage, and it does not read `localStorage`.
- The view reads the model and calls its actions. It does not compute payouts,
  decide a split, or reorder cards. `GameActions` owns round flow;
  `GameStorage` owns persistence; `BlackjackGame` is the facade the view holds.
- A new rule goes in `src/game/rules/` with a test before a call site adopts
  it. A rule that exists in two places is not done (`ROADMAP.md` D2).
- A new persisted field goes through `GameStorage` and
  `LoadedGameState`, with a default for old saves. No other module calls
  `localStorage` for game state.
- Babylon types stay in `src/scenes/` and `src/ui/`. `LayoutConstants.ts` is
  the one place that turns numeric layout constants into `Vector3`; keep it
  that way, because a Babylon import in `Constants.ts` breaks the Node test
  environment.
- Prefer a callback or an injected interface over a `window` global. The
  debug globals are a development affordance, not an architecture.
- Tests sit beside the module as `*.test.ts` under `__tests__/`, and the Jest
  environment is `node`. A test that needs a browser belongs in the manual
  matrix (`TASKS.md` section V), not in Jest.
- Use `console.debug` or `console.trace` for per-frame or noisy paths, never
  `console.log`. Once the logger lands (`TASKS.md` S3), use it instead of
  `console.*` outside bootstrap and debug tooling.

## 4. Code style and comments

TypeScript with `strict: true`, target ES2020, four-space indentation,
semicolons, and double quotes. Keep the existing class style: explicit
`public` / `private`, small methods, and JSDoc on public methods whose
behavior is not obvious.

Code says how; a comment says why, and only when the code cannot. A bad
comment is worse than none: it clutters, costs reading time, and goes stale
faster than the code. The rules, adapted from "Best practices for writing code
comments" (Stack Overflow, 2021; see it for nuance:
https://stackoverflow.blog/2021/12/23/best-practices-for-writing-code-comments/):

1. Do not duplicate the code: no restating the next line, no per-line
   narration, no closing-brace comments.
2. Do not excuse unclear code: rename or split instead.
3. If you cannot write a clear comment, the code is probably wrong; rewrite
   it until the intent is obvious.
4. Do not cause confusion: a comment that needs explaining gets deleted.
5. Explain unidiomatic code, so nobody simplifies it away. The animation
   callback chain, the `lastAction` state machine, and the `setTimeout`
   repairs are the current examples.
6. Cite copied code: a snippet adapted from a forum, gist, or another project
   gets its URL.
7. Link external references where they help: the Babylon API beside the call
   it explains, the Blackjack rule beside the branch that enforces it.
8. Comment bug fixes: the observed behavior, the reason for the fix, and the
   issue when one exists.
9. Mark incomplete work as `// TODO(name):` or `// FIXME(name):` with a short
   description. Reuse existing markers.
10. Keep task ids (`R4`, `H2`) and dates out of new comments: say the why in
    the comment and put the id in the commit message. Ids age as tasks are
    archived.

Delete commented-out code when you touch it. The current tree has a great
deal of it; do not add more.

## 5. Commits

Commit after every change; never leave finished work uncommitted. One logical
unit per commit; split unrelated edits. Messages are imperative and lowercase
with a type prefix: `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `perf:`,
`ci:`, `build:`, `release:`. The body says why; the diff already shows what.

Working from `TASKS.md`, make one commit per task and include the task id in
parentheses (`refactor: route settlement through Payouts (R4)`). In the same
commit, tick the box and move the task, verbatim, to the end of
`docs/archive/TASKS-done.md`. Run the gates first.

## 6. Gotchas

- **One global animation callback.** `CardVisualizer` has a single completion
  callback, and `GameActions.onAnimationComplete` interprets it as "the action
  finished". During a split, the first card to finish fires it and the hand can
  advance early. Do not add another callback; M4 replaces the mechanism.
- **The promises mean the wrong thing.** `createCardMesh` resolves on material
  load, `renderCards` is `void` and discards its `Promise.all`, and every call
  site passes `isPrimaryAnimation = false`. Awaiting `createCardMesh` today
  does **not** wait for the card to move.
- **`LastAnimatedAction` drives logic.** `onAnimationComplete` dispatches on
  it, and `dealCardToHand` rejects any preceding action outside
  `validPrecedingActions`. A new action must fit that list or the deal is
  dropped with a console error.
- **Four insurance fields, three facts.** `BlackjackGame.insuranceTakenThisRound`
  and `insuranceBetPlaced` mirror `GameActions.roundInsuranceTaken` and
  `roundInsuranceBetAmount`. `DebugManager` writes the first pair directly.
  Changing one without the other desynchronizes the offer.
- **A save can be deleted by a bad load.** `loadGameState` calls
  `clearAllGameData()` for an invalid active-game snapshot. Test both the old
  and new shapes when changing persistence.
- **`window.gameController` is unset.** `GameActionUI.isGameBusy` reads it and
  silently gets `undefined`, so its animation check never blocks. Do not rely
  on it; B1 records the fix.
- **Default deck count is inconsistent.** `Constants.DEFAULT_NUM_DECKS` is 6,
  `GameStorage.loadNumDecks()` returns 1. Pick one deliberately (open question
  8).
- **Babylon in `Constants.ts` breaks Jest.** The rule modules load under
  `testEnvironment: "node"`. One `Vector3` import in `Constants.ts` pulls in
  Babylon and the suite fails. Keep layout vectors in `LayoutConstants.ts`.
- **Not every Babylon GUI pixel follows the UI scale.** `StackPanel.spacing`
  and the width of a `resizeToFit` `TextBlock` are device pixels, so a layout
  that fits at one UI scale overflows at another. Build rows and wrapped text
  with the helpers in `ThemedControls.ts`, and look at every scale.
- **The npm root is nested.** Running `npm test` from the Git root fails.
- **Line numbers drift.** The original plan's line numbers were wrong within
  ten days. Cite a function or type name, never a line.
- **The production build is not small.** `devtool: 'inline-source-map'`
  produces a ~70 MiB bundle; `console.*` is not stripped. Do not deploy it
  as-is.

## 7. Documentation

Docs drift; code does not. Every fact has one home, and the doc that does not
own it links to it instead of copying it.

| Fact | Home |
|------|------|
| Types, fields, defaults, ranges, variants, keys | The code, with JSDoc |
| Architecture, where code lives, non-obvious behavior, browser quirks | `CONTEXT.md` |
| Rules, gate commands, gotchas | This file |
| Tooling, scripts, diagnostics, debug recipes | `TOOLS.md` |
| Decisions (`Dx`), milestones, feature status (`F-xx`) | `ROADMAP.md` |
| Open work, recipes, manual checks | `TASKS.md` |
| What a player sees and does | `readme.md` |

- Never copy a list the code holds (fields, variants, `ActionButtonDescriptor`
  rows, keys with their "next free" value). Name the item and its file; the
  compiler keeps it true.
- No hand-kept counts (tests, methods, lines). A dated measurement in a task
  is fine; a number every commit must update is not.
- A rule a test can check gets the test, and the doc points at it.
- Change or delete a sentence in the same commit as the code it describes.
  When in doubt, delete it.
- Short sentences, one parenthetical at most, plain words.
