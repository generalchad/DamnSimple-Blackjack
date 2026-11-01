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
| `npm install` | install dependencies from `package.json` |
| `npm start` | webpack dev server, hot reload, opens `http://localhost:5555` |
| `npm test` | Jest, `testEnvironment: "node"` |
| `npx tsc --noEmit` | type-check the whole `src` tree |
| `npm run build` | webpack production bundle in `dist/` |
| `npx jest --watch` | re-run affected tests while editing |
| `npx jest src/game/rules/__tests__/Payouts.test.ts` | one suite |
| `npx jest -t "soft"` | tests whose name matches |

`package.json` owns the scripts. M5 adds `lint`, `lint:fix`, `format`,
`typecheck`, `test:watch`, and `test:coverage`; until then, use the `npx`
forms above.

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
- **Deck control.** `debug.setDeckToTwos()` makes every split a pair.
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

The current renderer reports completion through one callback, so timing bugs
look like logic bugs. Narrow it in this order:

1. **Is the model or the view ahead?** Add a breakpoint (or a `debugger`
   statement) in `GameActions.onAnimationComplete` and check `lastAction`, the
   active hand index, and the number of cards in each hand. If the index
   advanced before the cards landed, the callback fired early.
2. **Did the visual finish?** In DevTools, call
   `cardViz.isAnimationInProgress()`. It scans animatables by target; it is
   not the same question as "did the promise resolve".
3. **Which card fired?** Log the card id in `CardVisualizer`'s completion path
   and compare it with the cards the split created. The first card to finish
   wins today.
4. **Is a `setTimeout` responsible?** Search `setTimeout` in
   `CardVisualizer` and `GameController`. The 10 ms and 100 ms delays are
   repairs; a bug that disappears when a delay grows is a sequencing bug, not
   a fixed one.
5. **Record the reproduction** as a manual row in `TASKS.md` section V,
   including the scenario (`debug.debugStartSplitHand()`), the observed order,
   and the expected order.

## 5. Checking the production bundle

```sh
npm run build
```

Then check:

- `dist/bundle.js` size. Today it is tens of MiB because of inline source
  maps; a healthy production build is far smaller.
- `rg -c "console\.(log|debug|info)" dist/bundle.js`. Production should not
  ship the debug chatter (M5).
- Open `dist/index.html` through a static server, not `file://`, because the
  CardMeister script is loaded from `/assets/`.

## 6. Test recipes

- A pure rule test imports only from `src/game/rules/` and `Card`; it must run
  with no Babylon and no DOM. If it needs `localStorage`, it belongs in a
  manual check or needs a storage seam first.
- Build a hand with `new Card(Suit.Hearts, Rank.Ace)` and
  `card.setFaceUp(true)`. Use `setFaceUp`, not `flip`, when the test is about
  scoring; `flip` notifies listeners.
- For payout tests, pass a `HandForPayout` object literally. Do not import
  `BlackjackGame` into a rule test; that pulls in `PlayerFunds`, storage, and
  the browser.
- `tsconfig.jest.json` extends the app config and switches the module format
  to CommonJS. Do not add Babylon to a Jest-only path.
