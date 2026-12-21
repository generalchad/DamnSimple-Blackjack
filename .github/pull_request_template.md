## What changed

<!-- One or two sentences. Link the task id if there is one. -->

## Why

<!-- The problem this solves. The diff already shows the what. -->

## Checks

- [ ] Client gates (`DamnSimple-Blackjack/`): `npm test`, `npx tsc --noEmit`, `npx tsc -p tsconfig.jest.json --noEmit`, `npm run lint`, `npm run format:check`
- [ ] Production bundle check (`npm run build`, `node scripts/check-bundle.js`, `node scripts/check-multiplayer-isolation.js`), when bundling, imports, or assets changed
- [ ] Server gates (`server/`): `npm run typecheck`, `npx tsc -p tsconfig.jest.json --noEmit`, `npm run lint`, `npm run format:check`, `npm run test:coverage`, `npm run build`, and `docker build -f server/Dockerfile .`, when `src/multiplayer/` or `server/` changed
- [ ] Full diff reviewed (architecture, edge cases, tests, docs) and review summary posted on the PR
- [ ] Manual check recorded in `docs/TASKS.md` section V, if WebGL or timing is involved

## Documentation

- [ ] The owning doc is updated in this PR (`CONTEXT`, `ENGINEERING`, `ROADMAP`, `TASKS`, `TOOLS`, or `readme.md`)
- [ ] A finished task is ticked and moved to `docs/archive/TASKS-done.md`

## Notes

<!-- Anything a reviewer should know, including follow-ups left under
     "Found while working". -->
