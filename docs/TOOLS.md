# TOOLS

Use the [setup and gates](ENGINEERING.md#1-setup-and-commands) for a
fresh checkout. The recipes below assume the nested npm directory.
Check [Directive 1](../AGENTS.md#directive-1-ask-before-anything-destructive)
before any action that replaces work or clears a save.

## 1. Commands

For a second session, choose an unused port. This starts the development
server on the local machine without opening a browser.

```sh
npx webpack serve --config webpack.dev.js --host 127.0.0.1 --port 17841 --no-open
```

Open [the local table](http://127.0.0.1:17841/) in a fresh profile.
The host and port are part of the browser's storage origin. Switching
between this address and `localhost:5555` gives you different saves.

| While working | Command |
|---------------|---------|
| Watch affected suites | `npm run test:watch` |
| Run the payout suite | `npx jest --runInBand src/game/rules/__tests__/Payouts.test.ts` |
| Trace a split or reveal | `npx jest --runInBand AnimationSequencing` |
| Check old and current storage paths | `npx jest --runInBand GameStorage Insurance` |
| Type-check test files directly | `npm run typecheck:tests` |
| Type-check E2E tests | `npm run typecheck:e2e` |
| Run multiplayer E2E baseline | `npm run test:mp-e2e:baseline` |
| Run full multiplayer E2E suite | `npm run test:mp-e2e` |
| Run anything heavy on half the computer | `node scripts/half-cpu.js <command>` |
| Inspect the scripts available here | `npm run` |

The npm test scripts already keep to half the computer
([Directive 4](../AGENTS.md#directive-4-leave-the-computer-usable)). `half-cpu.js`
caps processor and memory on Windows, and processor only on Linux. On macOS it
just lowers the command's priority. In CI it does nothing.

On Windows hosts where PowerShell disables `.ps1` scripts, invoke `npm.cmd` and
`npx.cmd` instead of `npm` and `npx`.

To start a fresh game server on Windows, run `.\start-live-server.cmd` from
the npm project directory. It finds this project's listening webpack dev
servers on any port and asks before stopping them. Declining leaves them
running and does not start another server. Unrelated processes occupying port
5555 are left untouched. The script does not clear browser saves.

A page that runs an older build than the dev server has says so faintly in its lower
left corner. Pages reload by themselves, but not after they lost touch with the server.

To play online tables locally, start the service in one PowerShell window, from
`server/` after `npm ci`. Its database goes in the ignored `tmp/` folder.

```powershell
$env:ALLOWED_ORIGINS = 'http://localhost:5555'
$env:DB_PATH = 'tmp/dev.sqlite'
npm.cmd run build
npm.cmd start
```

In a second window, start the client from the npm project. The slash turns
online play on, and the dev server forwards the service's routes to port 3001.

```powershell
$env:DSB_MULTIPLAYER_URL = '/'
npm.cmd start
```

If port 3001 or 5555 is taken, or you want two players, follow
[local multiplayer testing](LOCAL-MULTIPLAYER-TESTING.md#prepare-the-checkout).

`npm run lint:fix` and `npm run format` write to the source tree.
Review the diff separately from diagnostics. The
[package manifest](../DamnSimple-Blackjack/package.json) defines the scripts.

The browser test `flat-motion` compares the simulator's shots in Edge or Chromium with those in
Node. It also uses Firefox and WebKit where `npx playwright install firefox webkit` has put them.
Run it after any change to `src/casino/motion/`.

### Commit hooks

Turn them on once per clone, from the npm project. The setting covers every
worktree of the clone.

```sh
npm run hooks:install
```

| Hook | What it runs |
|------|--------------|
| Before a commit | The secret scan, then type checks, lint and format for the client, the server or both, depending on what you staged. A docs-only commit runs just the scan |
| Before a push | Every client unit test, and every server one if the pushed commits touch the server, `src/multiplayer/` or `src/casino/floor/` |

- Each package needs `npm ci` before its checks can run.
- The scan reads the staged files. The other checks read the files on disk, so
  stage everything you mean to commit.
- If [gitleaks](https://github.com/gitleaks/gitleaks) is installed, it checks the
  staged files too.
- If the scan stops a harmless line, put `secret-scan:allow` in a comment on it.
- `node scripts/secret-scan.js --all` checks every file git tracks.
- `git config --unset core.hooksPath` turns the hooks off.

## 2. Browser diagnostics

`npm start` opens the casino at its [entrance](http://localhost:5555/). Tap the carpet, a table or a sign to
walk there, and drag to look round. Or walk with W, A, S and D or the up and down
arrows, and turn with the left and right arrows. At a Blackjack table, press Enter
to sit down, or J to join an open table if a server is set up. Q stands you up. A
reload puts you back in your seat for as long as the browser tab stays open; run
`sessionStorage.clear()` first to start at the entrance.

Press M, or Floor Map at the top, to go straight to any table or desk. This works at a
table too, except during a hand. A link can name a game, such as
[`?game=blackjack`](http://localhost:5555/?game=blackjack), which is the quickest way to a table. The names
are the kinds in [StationKinds](../DamnSimple-Blackjack/src/casino/floor/StationKinds.ts).
A hand under way or a seat at an open table comes first, so the link then leads back there.

To change the casino, run `npm start` and open
[`?editor=1`](http://localhost:5555/?editor=1). It shows a plan beside the 3D casino,
and what you choose in one is chosen in the other.

- **On the plan:** drag the background to move it, or drag anywhere with the right
  button, and turn the wheel to zoom. Click a room, a nook, a doorway or a table to
  choose it. Double-click a place to go there in 3D. By keyboard, Tab goes from one thing to
  the next, the arrow keys nudge what is chosen (further with Shift) or move the
  plan, `+` and `-` zoom, and `0` shows everything.
- **To add something:** pick Room, Round Room, Nook, Doorway or a table from the top row.
  Then drag or click on the plan, or press Enter to put it at the cross. Tables also
  go in with a click in 3D. A new room is cut to fit round the rooms beside it.
- **To shape a room:** choose it, then drag its white corners, its sides, or the
  yellow dot that bends a side. Rooms that share a wall change together.
- **To set a part of a room apart:** add a nook inside it. Shape it like a room and give it a
  look of its own. Choose one of its sides to stand a low divider there, and type a height to
  hang a ceiling over it.
- **To change how a room looks:** choose it, then pick its sign, a colour scheme, a wallpaper or
  single colours below the plan. A colour's sheet offers the schemes' colours first,
  then the theme's, then any other. Copy Look From takes over another room's look.
- **To place things exactly:** type the numbers below the plan. A side's length is
  measured straight from corner to corner. Dragged things snap to walls, to each
  other and to a grid, unless you hold Alt.
- **For what is chosen:** R turns a table, Ctrl+D copies it, S splits a side, F fits a
  room to its neighbours, and Delete removes it.
- **In 3D:** walk with the same keys as on the floor, and drag to look round. After
  Fly, Q and E go down and up. Click a table or a doorway to choose it, then drag it.
- **Problems:** the list below the 3D view says what is wrong with the map. Click one
  to go there. The red ones break the casino, and the tests fail while any are listed.
- **Anywhere:** Ctrl+Z undoes, Ctrl+Y redoes, Ctrl+S saves, and Escape lets go.

Save writes `casino-map.json` in the checkout that the dev server runs from. Review
it with `git diff` and commit it like any other change. Until then the browser keeps
unsaved work, also after a reload. To try things on a copy, set
`DSB_CASINO_MAP_FILE` to the copy's path before `npm start`.

For an offline seat preview in development, open
[`?game=blackjack&previewSeats=7&previewSeat=1`](http://localhost:5555/?game=blackjack&previewSeats=7&previewSeat=1).
Change `previewSeat` to the one-based seat number. Omit it for the centre.
Use the preview toolbar to replay the deal, change the seat count or return
to Solo. This preview shares the camera and seat badges with live play.
Check personal prompts and hand readouts in the [two-browser test](LOCAL-MULTIPLAYER-TESTING.md).


Start on the game scene. Open DevTools and run `window.debug.help()`.
Inspect the current hand before adding logging.

```js
window.debug.getState()
console.table({
    offerOpen: game.isInsuranceOfferOpen(),
    resolved: game.isInsuranceOfferResolved(),
    stake: game.getInsuranceBetAmount(),
    moving: cardViz.isAnimationInProgress()
})
```

`getState()` prints the hands, dealer cards, active index and funds. It
reveals the hole card. The extra queries distinguish a declined offer
from an offer the player never saw. DevTools can also define a `debug`
helper, so qualify the game's commands with `window`.

**Forced hands reset the game.** Use only a disposable profile. The
`debugStart` methods call `resetGame()`, which clears the round, funds
and settings and resets the balance. The [implementation](../DamnSimple-Blackjack/src/debug/DebugManager.ts)
shows which operations write to storage.

| Reproduce | In the scratch profile |
|-----------|------------------------|
| Normal deal | `window.debug.debugStartNormalHand()` deals a shuffled hand. |
| Repeated splits | `window.debug.debugStartSplitHand()` starts with a pair of twos and a shoe full of twos. Split until four hands exist to check L6. |
| Insurance | `window.debug.debugStartInsuranceHand()` gives the dealer a face-up Ace. Check that the player has no natural before testing the offer. |
| Deck height | Compare the stack before and after `window.debug.forceReshuffle()`. |
| Layout | `window.debug.logHandVisuals(true, 0)` inspects the first player hand. `window.debug.toggleInspector()` opens the Babylon scene inspector. |

To check a particular pair, start the split scenario, then run these
commands one at a time, letting each redraw finish. Substitute `"A"` for
both ranks to exercise split Aces. The rest of the shoe still holds twos.

```js
window.debug.clearCards(true, 0)
window.debug.addCard(true, 0, "Hearts", "8", true)
window.debug.addCard(true, 0, "Spades", "8", true)
```

For an exact sequence in a test, follow `startHandWithCards` in
[Insurance.test.ts](../DamnSimple-Blackjack/src/game/__tests__/Insurance.test.ts).
`findAndDrawCard` removes a card from the shoe without scheduling the next
draw. Forced wins and pushes can exercise the UI but cannot verify payouts.

## 3. localStorage

All game state is under keys prefixed `damnSimpleBlackjack_`; the debug menu
visibility uses `blackjack_debugMenuVisible`. Read them in DevTools:

```js
Object.keys(localStorage).filter(k => k.startsWith("damnSimpleBlackjack_"))
```

To compare a reload, record the active hand, funds, per-hand bets and
insurance in a scratch profile, then reload on the same origin. Repeat
with a deal paused using the next recipe. Compare cards by rank, suit
and facing because restored instances have fresh IDs.

For a legacy save test, build two `BlackjackGame` instances over the same
in-memory storage. Give the second instance a snapshot using the old
single-hand format or the old insurance flag. Check that play can continue
and unrelated settings survive. See [GameStorage](../DamnSimple-Blackjack/src/game/GameStorage.ts)
for the fallback order and T6 for the outstanding fixtures.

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
   any promise in `CardAnimator.activeAnimations` is pending or any card
   mesh still has an animatable. Identify the mesh for the step in question.
   A different card may still be moving. Check `trackAnimation` and where
   the specific promise resolves.
4. **Slow it down.** `scene.animationTimeScale = 0.12` in the console stretches
   every animation so you can watch the order. Set it back to `1` after.
5. **Record the reproduction** as a manual row in `TASKS.md` section V,
   including the scenario (`debug.debugStartSplitHand()`), the observed order,
   and the expected order.

## 5. Checking the production bundle

Webpack cleans the selected output path. Pick an unused directory for
each build. For example, if `../tmp/pwa-check` does not exist, run

```sh
npm run build -- --output-path ../tmp/pwa-check
```

1. Run `node scripts/check-bundle.js ../tmp/pwa-check/bundle.js` to check the
   production size budgets and the debug marker. Pass the same path to
   `node scripts/check-multiplayer-isolation.js` to check server dependencies.
   Both scripts also check the game files beside the bundle, and default to
   `dist/bundle.js`. Compare production builds with
   the same config. A development bundle includes source maps.
2. Serve that directory over HTTP on a fresh localhost port. With Python 3
   available, `python -m http.server 17842 --bind 127.0.0.1 --directory ../tmp/pwa-check`
   serves [the production build](http://127.0.0.1:17842/). Use a separate
   browser profile. The service worker can delete other caches on its origin.
3. Inspect the console at boot. The release target is no game output below
   Warn and `typeof window.debug === "undefined"`.
4. In DevTools, wait for the service worker to activate, reload once online,
   then select Offline and reload again. Play a hand. Restore network access.
5. To check updates, serve a visibly different build at the **same** origin
   in that profile. Reload once and confirm the updated HTML and bundle appear
   with no old cache entry left in DevTools Application > Cache Storage.

`npm run test:mp-e2e -- offline` makes a build of its own and covers steps 4 and 5
and a game file that fails to load.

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
  to CommonJS. Keep Babylon out of Jest-only paths.

## 7. Updating screenshots

The [readme](../readme.md) uses PNGs from [media](media/). Capture the
running game in a fresh profile, hide DevTools and debug dialogs, and
keep one landscape viewport across the set. The current examples use
1440 × 810 at normal UI scale.

1. Select **Sit Down** and capture the betting panel before confirming.
2. Capture a playable pair with the dealer's hole card down. For a repeatable
   pair, use the scratch procedure in [browser diagnostics](#2-browser-diagnostics).
3. Split, wait for the layout and replacement card to settle, and capture
   the active and waiting hands.
4. Check that the captions and alternative text match the cards and controls
   in the captures. Keep these assets out of the production bundle.

Software WebGL captures illustrate a state. Record timing, touch and real
GPU results separately in [section V](TASKS.md#v-awaiting-manual-check).
