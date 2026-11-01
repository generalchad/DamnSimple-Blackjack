# AGENTS.md

A brief for automated agents working in this repository. The rules themselves
are in `docs/ENGINEERING.md` and bind agents and humans alike; human
contributors start at `CONTRIBUTING.md`.

DamnSimple-Blackjack is a browser Blackjack game built with TypeScript,
Babylon.js, and Babylon GUI. The Git root holds the docs; the npm project is
nested one level down in `DamnSimple-Blackjack/`.

## Directive 1: ask before anything destructive

Every destructive action waits for the user's explicit go-ahead in the
conversation, every time. Destructive means anything that deletes, overwrites,
moves, or empties files or folders you did not create in this session, or that
cannot be undone: `Remove-Item`, `rm`, `git reset --hard`,
`git checkout -- <file>` over someone's edits, `git push --force`, clearing
`localStorage` for a real save, and running a script or a copy of one with a
flag that deletes. Say what will be lost, then wait. Approval covers that one
action, not the next. Scratch files you made yourself are yours to remove.
When unsure, it is destructive.

## Directive 2: grill the user with interactive questions

Whenever a question for the user arises, ask it through your tool's built-in
interactive question feature (`AskUserQuestion` in Claude Code), as multiple
choice or single answer. The maintainer calls this `/grill-me`. Do not leave
questions in prose at the end of a reply. This covers open decisions in
`docs/ROADMAP.md` section 8 and the "stop and ask" cases in `docs/TASKS.md`.

- Ask one decision per question, and make each question stand on its own.
- Put your recommended answer first and say why.
- If several questions are open, ask them all, in batches if the tool limits
  how many fit in one call.
- Do not ask what the code, the docs, or a sensible default can answer.
- Record each answer where its fact belongs, such as `ROADMAP.md` section 8.

## Read first

1. `docs/ENGINEERING.md`: commands, gates, design priorities, architectural
   rules, comments, commits, and gotchas. Read all of it.
2. `docs/CONTEXT.md`: architecture and current behavior. Read sections 3-6,
   then only the sections your change touches.
3. `docs/TASKS.md`: "How to work a task", the file map, and the recipes;
   section V lists what still awaits a manual check. `docs/ROADMAP.md` is the
   plan. `docs/archive/` is history; skip it unless a task points there.

## Non-negotiables

- Run the gates from the npm root (`DamnSimple-Blackjack/`) before calling a
  change done: `npm test` and `npx tsc --noEmit`. Run `npm run build` too when
  bundling could break.
- Commit after every change, one logical unit per commit; for a `TASKS.md`
  task, include the task id, tick it, and move it to
  `docs/archive/TASKS-done.md` in the same commit.
- If a task needs a design decision it does not state, or no extension point
  fits, stop and ask (Directive 2). Do not improvise.
- Follow the four rules at the top of `ENGINEERING.md` section 2: data
  structures first, no special cases, never break players, and the compiler
  and tests enforce while docs explain. Never copy into a doc a list the code
  holds (`ENGINEERING.md` section 7).
- Keep `src/game` free of Babylon, scenes, and UI imports. The rule modules
  must stay runnable under Jest's `node` environment.
- You cannot see the rendered WebGL scene. Implement, then hand the visual or
  timing check to a human as a **[needs human]** item (`TASKS.md` rule 8).

## Tooling

`docs/TOOLS.md` lists the commands, the browser diagnostics, the game's own
debug console (`debug.help()`), and the recipes for finding an animation or
timing bug. Use the debug console before adding temporary logging. All npm
commands run in `DamnSimple-Blackjack/`; running them from the Git root fails.
