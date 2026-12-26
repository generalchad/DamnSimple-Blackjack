# CONTRIBUTING

Thanks for taking a look. This file is the human on-ramp; the rules every
change follows are in `docs/ENGINEERING.md`.

## First 15 minutes

1. Install Node.js (which includes npm) at the version in
   `DamnSimple-Blackjack/.nvmrc`. An older Node stops at the install step.
2. Fork the repository on GitHub, clone your fork, and enter the npm project:
   `cd DamnSimple-Blackjack/DamnSimple-Blackjack`.
3. `npm ci`, then `npm run hooks:install` to check each commit for mistakes and
   secrets ([what the hooks do](docs/TOOLS.md#commit-hooks)).
4. `npm start` and play one hand. The dev server opens
   `http://localhost:5555`.
5. In another terminal, `npm test`. Every suite should pass.
6. Open `docs/CONTEXT.md` section 3 and `docs/TASKS.md`'s file map. Pick a
   task tagged **[intern]** if you want something small. Some docs are being
   corrected (`docs/TASKS.md` section W), so trust the code when they disagree.

## What the project is

A browser casino with a Babylon.js 3D floor, tables and GUI. TypeScript holds
the model and rules, `src/scenes` draws the casino, tables and cards, `src/ui` builds
the 2D interface, and `src/game/rules` holds the pure rule functions.

The npm project is nested one level below the Git root. All npm commands run
in `DamnSimple-Blackjack/`; the docs live at the Git root in `docs/`.

## The loop

```sh
cd DamnSimple-Blackjack
npm start          # hot-reloading dev server
npm test           # Jest, node environment
npx tsc --noEmit   # type-check
npm run build      # production bundle in dist/
```

Before a commit, run `npm test` and `npx tsc --noEmit`. Run `npm run build`
too if you touched bundling, the entry point, assets, or an import. Run
`npm run lint` and `npm run format:check` as well; CI runs them on every pull
request, and `npm run format` fixes what the second one finds.

## Picking work

- `docs/ROADMAP.md` says what to build and in what order.
- `docs/TASKS.md` says how, one task per commit. Each task's title gives its
  level: **[intern]**, **[junior]**, **[senior]**, or **[maintainer]**. Skip
  anything marked **[needs decision]** until the maintainer answers.
- Claim a task by opening a draft pull request with the task id in its title on
  the day you start. Before you pick one, check the open pull requests: a task
  that already has one is taken. If you stop, close your draft.
- If no task fits, open an issue or ask before designing a new extension
  point. `docs/ENGINEERING.md` section 2 explains the four rules that decide
  the shape.

## Making a change

Work on a branch in your fork, such as `task/U5`, started from the newest `main`.

1. Read the task and the `CONTEXT.md` sections it names.
2. Find code by symbol name, not line number.
3. Keep the change inside the task's scope. Note unrelated findings under
   **Found while working** in `docs/TASKS.md` instead of fixing them.
4. Add a test for new pure logic. If the behavior needs WebGL, timing, or
   eyes, add a row to `docs/TASKS.md` section V and say what to check.
5. Update the doc that owns the fact in the same commit. One fact has one
   home (`docs/ENGINEERING.md` section 7).
6. Commit with a type prefix and the task id:
   `refactor: route settlement through Payouts (R4)`.
7. Tick the task and move it to `docs/archive/TASKS-done.md` in the same
   commit.

## Pull requests

- Push your branch to your fork and open the PR against `main` here. GitHub may
  hold the checks on your first PR until the maintainer starts them.
- One logical change per PR.
- `main` takes changes only through pull requests. Both CI jobs
  (`build-and-test` and `server-build-and-test`) must pass on the latest commit.
- Only the maintainer merges a pull request from anyone else. AI agents may
  review it, and may merge the maintainer's own pull requests. Every merge
  requires a thorough review of the full diff (architecture, edge cases,
  tests, and docs) recorded on the PR before merging; agents do not wait for a
  human reviewer (`AGENTS.md`, "Reviewing and merging pull requests").
- PRs are squash-merged, so the PR title becomes the commit message. Write it in
  the commit style, with the task id: `fix: render the fourth split hand (L6)`.
- Say what changed, why, and how you checked it. Include the manual check if
  one is needed.
- Keep `npm test` and `npx tsc --noEmit` green.
- Do not commit `node_modules/`, `dist/`, or a real `localStorage` export.

## Code and docs conventions

- TypeScript strict, four spaces, semicolons, double quotes.
- `src/game` does not import Babylon, scenes, or UI.
- Prefer a small pure function in `src/game/rules/` over a branch in
  `GameActions`.
- Comments explain why, not what. Delete commented-out code when you touch it.
- Cite symbols, never line numbers. The original plan's line numbers were
  stale within ten days.
- Short sentences, plain words, one parenthetical at most.

## Reporting a bug

Include the browser, what you did, what you expected, what happened, and any
console output. If the bug is timing-related, mention whether a split was in
progress and what `debug.getState()` printed. Do not attach a save that
contains personal data; the game only stores funds and cards, but check
before sharing a localStorage dump.

Report security problems [privately](SECURITY.md), not as an issue.

## License

By contributing, you agree that your contribution is licensed under the MIT
License in [LICENSE](LICENSE). If you add a font, image, sound or library, check
that its license allows sharing it and add it to
[THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md).
