# TOOLS

The tools this project uses and how to use them: commands, browser
diagnostics, the game's own debug console, and the recipes that found real
bugs. `ENGINEERING.md` section 1 owns the gate commands; this file owns
everything else. Add a tool here in the same commit that starts depending on
it, and say what it is for, how to run it, and what it can break.

Anything below that deletes or overwrites state falls under Directive 1 in
`AGENTS.md`: ask first, every time.

## 1. Commands

Run these in the npm root, `DamnSimple-Blackjack/`.

| Command | Covers |
|---------|--------|
| `npm ci` | install exactly what `package-lock.json` records |
| `npm start` | webpack dev server, hot reload, opens `http://localhost:5555` |
| `npx webpack serve --config webpack.dev.js --port <port> --no-open` | dev server on another port, without opening a browser |
| `npm test` | Jest, `testEnvironment: "node"` |
| `npm run test:watch` | re-run affected tests while editing |
| `npx jest src/game/rules/__tests__/Payouts.test.ts` | one suite |
| `npx jest -t "soft"` | tests whose name matches |
| `npm run test:coverage` | Jest with the coverage gate in `jest.config.js` |
| `npx tsc --noEmit` | type-check the whole `src` tree |
| `npm run lint`, `npm run lint:fix` | ESLint, and its automatic fixes |
| `npm run format`, `npm run format:check` | Prettier, writing or only checking |
| `npm run build` | production bundle in `dist/`; empties `dist/` first |
| `npm run build:dev` | development bundle in `dist/` |

`package.json` owns the scripts.

There is no Rust or native toolchain here. The `rust` MCP server and any
Windows-only scripts do not apply.

## 2. Browser diagnostics

The dev server serves the game at `http://localhost:5555`. Open DevTools
before playing.

- **Console commands.** `DebugManager` exposes `window.debug`, `window.game`,
  `window.scene`, `window.cardViz`, and `window.gameUI`. Type
  `debug.help()` for the full list.
- **Scenarios.** `debug.debugStartNormalHand()`,
  `debug.debugStartSplitHand()`, and `debug.debugStartInsuranceHand()` set up
  a table deterministically. They are the fastest way to reach a split or an
  insurance offer without waiting for a lucky deal.
- **Force outcomes.** `debug.forceWin(true|false)`, `debug.forcePush()`, and
  `debug.setGameResult(...)` settle a hand without playing it.
- **Deck control.** `debug.setDeckToTwos()` makes every split a pair, and
  `debug.forceReshuffle()` refills the shoe.
  `game.getHandManager().findAndDrawCard("A", "Hearts")` removes an exact
  card from the shoe (it does not add it to a hand); use it from the console
  when a scenario needs a specific next card.
- **State.** `debug.getState()` prints the state, hands, dealer, funds, and
  insurance. Prefer it to adding temporary logging.
- **Visuals.** `debug.toggleHandDisplay()`, `debug.toggleDeckInspector()`,
  `debug.logHandVisuals(...)`, `debug.logSceneRenderOrder()`, and
  `debug.toggleCardDepthWrite()` cover the 3D side.
- **Babylon Inspector.** `debug.toggleInspector()` opens the scene graph,
  materials, and mesh transforms.

## 3. localStorage

All game state is under keys prefixed `damnSimpleBlackjack_`; the debug menu
visibility uses `blackjack_debugMenuVisible`. Read them in DevTools:

```js
Object.keys(localStorage).filter(k => k.startsWith("damnSimpleBlackjack_"))
```

A save-shape experiment should use a scratch browser profile or a copied key,
not the only save you have. `GameStorage.clearAllGameData()` and
`debug.resetGame()` delete state; ask before running either on someone else's
browser.

To reproduce a restore bug, play to the state, copy the keys somewhere safe,
then reload. A "restored" state must not clear the keys.

## 4. Finding an animation or timing bug

`GameActions` awaits each visual step through `AnimationSink`
(`src/game/animation.ts`), and `GameController` adapts that sink to
`CardVisualizer`. A step that resolves too early lets the model run ahead of
the screen, so timing bugs look like logic bugs. Narrow it in this order:

1. **Reproduce it in Jest first.** `AnimationSequencing.test.ts` drives
   `BlackjackGame` through `ControllableAnimationSink`, which records every
   `cardDealt`, `renderCards`, and `flipCard` and resolves them one at a time.
   If the model advances before the step you hold is resolved, the bug is in
   round flow, not in the renderer.
2. **Is the model or the view ahead?** Put a breakpoint in the sink adapter
   in the `GameController` constructor, or after the `await` in
   `DealingSequencer.dealCardToHand`, and compare `debug.getState()` with the
   cards on screen.
3. **Did the visual finish?** `cardViz.isAnimationInProgress()` is true while
   any promise in `CardVisualizer.activeAnimations` is pending or any card
   mesh still has an animatable. If it is true after the model moved on, the
   `CardVisualizer` method behind that sink call resolved before its Babylon
   animation ended; check that it goes through `trackAnimation` and resolves
   on the animation's end.
4. **Slow it down.** `scene.animationTimeScale = 0.12` in the console stretches
   every animation so you can watch the order. Set it back to `1` after.
5. **Record the reproduction** as a manual row in `TASKS.md` section V,
   including the scenario (`debug.debugStartSplitHand()`), the observed order,
   and the expected order.

## 5. Checking the production bundle

`npm run build` empties `dist/` before it writes. To keep an existing `dist/`,
build somewhere else:

```sh
npx webpack --config webpack.prod.js --output-path <another folder>
```

Then check:

- `bundle.js` size. It was 11,880,100 bytes on 2026-11-01, much of it the
  Babylon Inspector (`TASKS.md` L10).
- Serve the folder over HTTP, not `file://`: the service worker registers only
  in a production build served from `http://localhost` or HTTPS. Use a new
  browser profile each time, because
  the cache-first service worker keeps serving an old bundle to a profile that
  has loaded one.
- The console at boot. Production should print nothing below Warn and leave
  `window.debug` undefined; today it does neither (`TASKS.md` L8, L11). Do not
  grep the bundle for `console.`, because Babylon has its own calls.

## 6. Test recipes

- A pure rule test imports only from `src/game/rules/` and `Card`; it must run
  with no Babylon and no DOM.
- A test of round flow or persistence builds a `BlackjackGame` over an
  in-memory `localStorage`, as `Insurance.test.ts` does. It gets
  `NOOP_ANIMATION_SINK` unless it sets a fake one; set one when the order of
  visual steps matters (`AnimationSequencing.test.ts`).
- Build a hand with `new Card(Suit.Hearts, Rank.Ace)` and
  `card.setFaceUp(true)`. Use `setFaceUp`, not `flip`, when the test is about
  scoring; `flip` notifies listeners.
- For payout tests, pass a `HandForPayout` object literally. Do not import
  `BlackjackGame` into a rule test; that pulls in `PlayerFunds` and storage.
- `tsconfig.jest.json` extends the app config and switches the module format
  to CommonJS. Do not add Babylon to a Jest-only path.
