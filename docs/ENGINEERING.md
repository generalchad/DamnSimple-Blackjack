# ENGINEERING

Start with [First 15 minutes](../CONTRIBUTING.md#first-15-minutes).
The [architecture](CONTEXT.md#3-architecture) explains the layers.
The [file map](TASKS.md#file-map) and recipes show where to make a change.

## 1. Setup and commands

Use the Node.js version in [.nvmrc](../DamnSimple-Blackjack/.nvmrc)
and a WebGL browser. From the Git root, enter the nested npm project.
Install in a fresh checkout with the committed lockfile.

```sh
cd DamnSimple-Blackjack
npm ci
npm start
```

`npm start` opens the game on port 5555. For another port or a session
without an automatic browser launch, see [TOOLS](TOOLS.md#1-commands).

**Before every commit**, run these checks in the npm project.

```sh
npm test
npx tsc --noEmit
npm run lint
npm run format:check
```

Run `npm run build` too when a change can affect bundling, including
webpack configuration, the entry point, assets and imports.
[CI](../.github/workflows/ci.yml) runs all of these checks on pull requests and
pushes to main, with `npm run test:coverage` as its test run. Because
`tsconfig.json` excludes `src/**/__tests__/**`, run
`npx tsc -p tsconfig.jest.json --noEmit` to type-check tests directly. When a
change touches `src/multiplayer/`, `src/casino/floor/` or `server/`, also run the `server/` gates
(`npm run typecheck`, `npx tsc -p tsconfig.jest.json --noEmit`, `npm run lint`,
`npm run format:check`, `npm test`, and `npm run build`). To reproduce server
CI, run `npm run test:coverage` in `server/` in place of `npm test`, then run
`docker build -f server/Dockerfile .` from the Git root. The image needs the
shared multiplayer modules from the sibling client package.

The client [coverage gate](../DamnSimple-Blackjack/jest.config.js) checks the
shared multiplayer engine separately so that coverage elsewhere cannot hide a
drop there. Jest excludes that directory from the global threshold, even though
the report's "All files" row includes it.
The [server coverage gate](../server/jest.config.js)
covers production code and maintenance scripts. The
[commit hooks](TOOLS.md#commit-hooks) run most of these checks and look for
secrets, and CI looks again. Report only checks that ran.

**Protect existing work.** `npm ci` replaces an existing `node_modules/`.
Both webpack builds clean their output folder. Use a
[fresh output folder](TOOLS.md#5-checking-the-production-bundle) to keep
an existing `dist/`. Agents follow [Directive 1](../AGENTS.md#directive-1-ask-before-anything-destructive)
before destructive actions.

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
  seams rather than adding to it.
- **Maintainable.** One source of truth per fact. Option lists are tables
  (`QualitySettings`, `UIScaleSettings`, `ActionButtonDescriptor`), so a new
  entry is one row. Delete dead code instead of keeping it "just in case".
  Keep pure logic apart from Babylon so it can be tested in Node. When code
  and docs disagree, fix the docs in the same commit.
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
  `game -> { Constants, GameStorage, core, utils }`. `src/game` never imports
  `@babylonjs/*`, a scene, or a UI module. `src/game/rules` imports only
  `Card`, the enums in `GameState`, `Constants`, and other rule modules.
  `GameBoundary.test.ts` enforces both.
- Casino floor math (`src/casino/floor/`), the map editor's edits
  (`src/casino/editor/`), the simulator for balls and discs (`src/casino/motion/`) and
  each game's rules (`src/games/<id>/rules/`) import only their own folder and a few
  pure shared modules, and use no browser or Node global. The editor may also import
  the floor, but never the other way round. A game never imports another game's rules.
  `CasinoBoundary.test.ts` enforces this and lists the shared modules.
- `src/game/rules/` is pure. It returns values; it does not mutate hands,
  funds, or storage, and it does not read `localStorage`.
- The view reads the model and calls its actions. It does not compute payouts,
  decide a split, or reorder cards. `GameActions` owns round flow;
  `GameStorage` owns persistence; `BlackjackGame` is the facade the view holds.
- A new rule goes in `src/game/rules/` with a test before a call site adopts
  it. A rule that exists in two places is not done (`ROADMAP.md` D2).
- Route persisted game data through `GameStorage`. For round data, also
  update `LoadedGameState` and give older saves a default. See the
  [persistence recipe](TASKS.md#recipe-a-new-persisted-field).
- Babylon types stay in `src/scenes/` and `src/ui/`. `LayoutConstants.ts` is
  the one place that turns numeric layout constants into `Vector3`; keep it
  that way, because a Babylon import in `Constants.ts` breaks the Node test
  environment.
- Import Babylon from the file that holds the name, such as
  `@babylonjs/core/scene`. The package root bundles the whole engine, so lint
  rejects it.
- Prefer a callback or an injected interface over a `window` global. The
  debug globals are a development affordance, not an architecture.
- Tests sit beside the module as `*.test.ts` under `__tests__/`, and the Jest
  environment is `node`. A test that needs a browser belongs in the manual
  matrix (`TASKS.md` section V), not in Jest.
- Log through `Logger` (`src/utils/Logger.ts`), not `console.*`; only debug
  tooling calls the console directly. Use `Logger.debug` for per-frame or
  noisy paths.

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
5. Explain unidiomatic code, so nobody simplifies it away. The
   `MutationObserver` that waits for CardMeister's image in `CardTextureCache`
   and the `setTimeout(..., 0)` deferral in `GameUI.onAction` are current
   examples.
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

- **A reload mid-animation can lose state.** `DealingSequencer` saves each
  dealt card before awaiting its animation. Preserve that ordering when
  adding an await in round flow.
- **A round can be deleted by a bad load.** `GameStorage.loadGameState` clears
  the round keys for an invalid active-game snapshot while keeping funds and
  settings. Test both the old and new shapes when changing persistence.
- **Babylon in `Constants.ts` breaks Jest.** The rule modules load under
  `testEnvironment: "node"`. One `Vector3` import in `Constants.ts` pulls in
  Babylon and the suite fails. Keep layout vectors in `LayoutConstants.ts`.
- **A Babylon feature can be missing until the game runs.** Some files add
  methods to `Scene` or the engine when imported, and the types show those
  methods either way. `index.ts` imports the ones the game needs. When you
  first use shadows, collisions, glow layers or another feature, import its
  file there and try it in the browser.
- **Not every Babylon GUI pixel follows the UI scale.** `StackPanel.spacing`
  and the width of a `resizeToFit` `TextBlock` are device pixels, so a layout
  that fits at one UI scale overflows at another. Build rows and wrapped text
  with the helpers in `ThemedControls.ts`, and look at every scale.
- **The npm root is nested.** Running `npm test` from the Git root fails.
- **"Coverage data for ./src/multiplayer/ was not found" is about the folder's
  spelling.** Jest compares paths letter by letter, so on Windows it fails when the
  terminal started in `c:\` instead of `C:\`. Change to the folder again, with its
  real spelling.
- **Line numbers drift.** The original plan's line numbers were wrong within
  ten days. Cite a function or type name, never a line.
- **`FeltTexture` mirrors horizontal X.** `feltUvAt` flips `U` (`1 - u`) so
  lettering reads left-to-right under the top-down camera (`+X` is
  screen-left). Place felt artwork that must line up with a 3D position by
  passing that position through `feltUvAt`, as `feltSpotCentres` does, or
  anything asymmetric is painted on the opposite side.
- **`SameSite=Strict` cookies require same-site multiplayer hosting.**
  Browsers withhold `dsb_session` on cross-site `fetch` and `WebSocket`
  upgrades (for example, static GitHub Pages pointing at an external domain),
  so the game page and `/api/` + `/ws` routes must share a site
  ([HOSTING](HOSTING.md), `MP42`).
- **A narrow cookie `Path` breaks behind a subpath proxy.** The proxy strips the
  prefix (`ROADMAP.md` `Q32`), so the server sees `/api/...` while the browser
  sees `/<prefix>/api/...` and never returns a cookie set with `Path=/api/...`.
  Use `Path=/`, or omit `Path` to scope the cookie to the request's directory.
- **Only a dynamic import keeps debug code out of production.** Load anything
  under `src/debug/` with `import()` inside a
  `process.env.NODE_ENV !== "production"` branch, as `GameScene` loads
  `DebugManager`. A static import ships even when nothing calls it.

## 7. Documentation

Keep each fact in one place and link to it from the other guides.

| Fact | Home |
|------|------|
| Types, fields, defaults, ranges, variants, keys | [Source code](../DamnSimple-Blackjack/src/) and JSDoc |
| Architecture, runtime behavior, browser quirks | [CONTEXT](CONTEXT.md) |
| Rules, gate commands, gotchas | This file |
| Tooling, diagnostics, debug recipes | [TOOLS](TOOLS.md) |
| Running the online service on a server | [HOSTING](HOSTING.md) |
| Decisions (`Dx`), milestones, feature status (`F-xx`) | [ROADMAP](ROADMAP.md) |
| Open work, recipes, manual checks | [TASKS](TASKS.md) |
| Completed tasks and historical notes | [Archive](archive/README.md) |
| What we ship under other licenses | [Third-party notices](../THIRD_PARTY_NOTICES.md) |
| How to report a security problem | [Security](../SECURITY.md) |
| Player instructions and controls | [Readme](../readme.md) |
| Screenshots of the running game | [Media](media/) and the [capture procedure](TOOLS.md#7-updating-screenshots) |

- Never copy a list the code holds (fields, variants, `ActionButtonDescriptor`
  rows, keys with their "next free" value). Name the item and its file; the
  compiler keeps it true.
- No hand-kept counts (tests, methods, lines). A dated measurement in a task
  is fine; a number every commit must update is not.
- A rule a test can check gets the test, and the doc points at it.
- Change or delete a sentence in the same commit as the code it describes.
  When in doubt, delete it.
- Short sentences, one parenthetical at most, plain words.
