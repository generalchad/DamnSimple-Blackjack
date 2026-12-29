# Local multiplayer testing

Run two independent players through the same round with the browser client,
webpack proxy, WebSocket service and SQLite. Keep local runs on `127.0.0.1`
with disposable profiles and a fresh database.

## Automated Playwright suite

Run from `DamnSimple-Blackjack/` with PowerShell:

```powershell
npm.cmd run test:mp-e2e:baseline   # Two-browser baseline round
npm.cmd run test:mp-e2e            # Baseline plus Follow-up Scenarios 1-6
```

The harness allocates free loopback ports and builds `server/` once per worker
in an ignored folder under `server/tmp/`. Live rounds use isolated browser
contexts and a fresh SQLite database to check hidden cards and balances to
the cent. Each test cleans up its own processes and scratch directory in `finally`.

- Windows uses installed Microsoft Edge (`channel: "msedge"`) with SwiftShader
  WebGL flags; Linux uses Playwright's Chromium. Set
  `DSB_E2E_BROWSER_CHANNEL` to override (`""` selects Chromium) or
  `DSB_E2E_HEADED=1` to watch the run.
- Specs live in `DamnSimple-Blackjack/e2e/`:
  `multiplayer-baseline.spec.ts` (baseline round),
  `multiplayer-resilience.spec.ts` (Scenarios 1–2),
  `multiplayer-gameplay.spec.ts` (Scenario 3), and
  `multiplayer-recovery-and-modes.spec.ts` (Scenarios 4–6).
- `shared-floor.spec.ts` counts the players at each table on the floor map, and
  sits down at the table that the server offers when one is full.
- `keyboard.spec.ts` plays solo and online by keyboard alone and checks what a
  screen reader is told.
- `solo-insurance.spec.ts` stacks the solo shoe, then takes and declines
  insurance.
- `hud-layers.spec.ts` checks that the panels share one GUI texture and that a
  dialog keeps clicks from the buttons under it.
- `dialogs.spec.ts` checks modal controls, reduced motion and small screens.
  It supplies a synthetic recovery code so the layout check can run without
  a live seat or a real credential.
- `casino-floor.spec.ts` walks the casino floor preview by key, tap and drag, limits
  how much it draws, and checks that leaving it removes everything. It also sits
  down at a solo and an online table, reloads there, and stands up again.
- `casino-editor.spec.ts` moves tables in both views of the map editor, undoes,
  saves and reloads, and saves over a file that changed. It also builds a round room
  with a doorway and a table, shapes a room's walls, goes to a problem, and changes and
  copies a room's colours. It works on a copy of the map, so the real one never changes.
- `matches.spec.ts` plays pool, darts and crokinole against the computer, and some shots of pool
  between two players, one of whom reloads on their turn.
- `offline.spec.ts` plays a production build offline, after an update, and when a
  game file fails to load.
- Traces, videos, and screenshots stay off so cookies and recovery codes are
  never written to artifacts. Real-hardware visual layout, touch, and animation
  timing remain **[needs human]** in [section V](TASKS.md#v-awaiting-manual-check).

## Prepare the checkout

Use three fresh PowerShell terminals in the same checkout. Replace the repo
path in each block if working in a worktree. Follow [AGENTS.md](../AGENTS.md) and
[the engineering gates](ENGINEERING.md#1-setup-and-commands). Use Node 24
from [the project pin](../DamnSimple-Blackjack/.nvmrc) for a fresh install.
Use `npm.cmd` and `npx.cmd` if PowerShell blocks npm scripts.

```powershell
Set-Location 'D:\Projects\DamnSimple-Blackjack'
git status --short --branch
git rev-parse --short HEAD
node --version
npm.cmd --version
Get-NetTCPConnection -State Listen -LocalPort 17840,17841 -ErrorAction SilentlyContinue
Test-Path '.\server\node_modules'
Test-Path '.\DamnSimple-Blackjack\node_modules'
```

- Both ports should be free. If either has a listener, pick a free pair
  and change every reference below together. This machine can already have
  a service on webpack's default proxy target, port 3001.
- In each package **missing** `node_modules`, run `npm.cmd ci` from that
  package directory. Reuse working installs. If the SQLite native module
  fails after a Node version change, use a fresh checkout with the pinned
  runtime or get approval before replacing dependencies.
- For a quick server baseline, run
  `npm.cmd test -- --runInBand MultiplayerServer.e2e` in `server/`.
  The [existing tests](../server/src/__tests__/MultiplayerServer.e2e.test.ts)
  use real sockets, isolated databases and deterministic shoes.

## Terminal A — start the game service

The unique directory under `server/tmp/` keeps compiled output beside the
package's dependencies and gives each run a fresh database. Keep this
terminal for restarts. These HTTP cookie settings are for loopback only.

```powershell
Set-Location 'D:\Projects\DamnSimple-Blackjack\server'
$run = Join-Path "$PWD\tmp" ("mp-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $run -ErrorAction Stop | Out-Null
$env:NODE_ENV = 'test'
$env:HOST = '127.0.0.1'
$env:PORT = '17840'
$env:DB_PATH = Join-Path $run 'table.sqlite'
$env:ALLOWED_ORIGINS = 'http://127.0.0.1:17841'
$env:COOKIE_SECURE = 'false'
$env:TRUST_PROXY = 'false'
$env:MAX_TABLES = '2'
$env:MAX_SEATS = '7'
Write-Output $run
npm.cmd run build -- --outDir "$run\out"
if ($LASTEXITCODE -ne 0) { throw 'Server build failed' }
$entry = Join-Path $run 'out\server\src\index.js'
node $entry
```

## Terminal B — start the browser client

The single slash enables online play at the page's origin. This launcher
uses [webpack.dev.js](../DamnSimple-Blackjack/webpack.dev.js) and changes
the proxy target in memory. It serves a fresh compilation with no disk
output. Wait for webpack to compile successfully.

```powershell
Set-Location 'D:\Projects\DamnSimple-Blackjack\DamnSimple-Blackjack'
$env:NODE_ENV = 'development'
$env:DSB_MULTIPLAYER_URL = '/'
@'
const webpack = require("webpack");
const DevServer = require("webpack-dev-server");
const { devServer, ...config } = require("./webpack.dev.js");
devServer.proxy[0].target = "http://127.0.0.1:17840";
const options = { ...devServer, host: "127.0.0.1", port: 17841, open: false, static: false };
new DevServer(options, webpack(config)).start().catch(err => {
    console.error(err);
    process.exit(1);
});
'@ | node -
```

## Terminal C — check readiness and open two players

```powershell
Invoke-RestMethod 'http://127.0.0.1:17840/healthz'
(Invoke-WebRequest -UseBasicParsing 'http://127.0.0.1:17841/').StatusCode
```

Expect `status = ok`, zero active tables on a fresh database and HTTP 200
for the page. Only the service exposes `/healthz`. Both players use
[the client origin](http://127.0.0.1:17841/). Keep the numeric host
consistent across the page, proxy and allowed origin.

For a manual run, open two disposable Edge profiles. For automation, use
two isolated Playwright browser contexts. Two tabs sharing cookies exercise
guest takeover and will disconnect the earlier player.

```powershell
$edge = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
$profiles = Join-Path $env:TEMP ("dsb-players-" + [guid]::NewGuid().ToString("N"))
foreach ($player in 'A','B') {
    $profile = Join-Path $profiles $player
    & $edge "--user-data-dir=$profile" --no-first-run --no-default-browser-check 'http://127.0.0.1:17841/'
}
```

### First passing round

1. Take both players to a Blackjack table before either joins. In DevTools
   Network, watch Fetch and WS. Select **Join an open table** in both
   profiles before confirming either bet. A sole bettor can start early.
2. Each join should get a successful `POST /api/session` and a `/ws`
   upgrade through **17841**. Ignore webpack's `/webpack-hmr` socket.
   Verify the two welcomes share a table ID, the guests and private seats
   differ, and the service reports one active table.
3. Confirm 25 chips once per player in the same betting window. Check both
   acknowledgements and both stakes. Each balance falls by 2,500 cents
   before settlement. Compare seat IDs across views since each player sees
   their own seat at the bottom.
4. Decline insurance if offered. Stand on each eligible turn. A natural
   can skip a turn. Check that only the acting hand offers play controls
   and the dealer's hidden card exposes no rank or suit before reveal.
5. Match the round ID, dealer cards and results in both clients. Verify
   each final balance equals its opening balance minus its stake plus its
   total payout, all in cents. A payout already includes any returned
   stake. Wait for the next betting window and check both seats can play.

### Settlement and hidden cards

[MultiplayerCorrectness.test.ts](../DamnSimple-Blackjack/src/multiplayer/__tests__/MultiplayerCorrectness.test.ts)
compares two deals with different hole cards. Both players must see identical
events and views until reveal. It also checks an insured double against a
dealer natural, a disconnect after doubling and a restart after settlement.
[MultiplayerServer.e2e.test.ts](../server/src/__tests__/MultiplayerServer.e2e.test.ts)
checks balances when the client retries the double over a real socket.

## Extending the browser suite

- Use the browser approach in [G6](TASKS.md#g-go-live-pipeline-roadmap-m6).
  Check whether Playwright is installed before relying on it. Use real
  pointer clicks on the Babylon canvas. For example, locate
  `joinOnlineButton` via the GUI texture and map the control's center to
  the canvas bounds. Inspect [NavigationUI](../DamnSimple-Blackjack/src/ui/NavigationUI.ts)
  and [browser diagnostics](TOOLS.md#2-browser-diagnostics). Solo debug
  commands cannot arrange the server shoe.
- Observe events before clicking. Wait for a specific state with a bounded
  timeout, including the latest phase and seat in failures. Keep both
  players active within [server deadlines](../DamnSimple-Blackjack/src/multiplayer/TableTypes.ts).
  Avoid sleeps and assumptions about the first random deal.
- For forced cards, use the injected shoe in
  [the test helpers](../server/src/__tests__/e2eHelpers.ts). Supply the
  actual browser origin to the test service. Keep fixtures out of production.
  Reuse the existing exact-balance and duplicate-request assertions.
- Give each automated run its own database and browser contexts. Start
  only the services it owns, check readiness, then close them in a
  `finally` block even if an assertion fails. Keep the worker's artifacts
  under an ignored scratch directory.

## Follow-up scenarios

| Priority | Exercise | Evidence of success |
| --- | --- | --- |
| 1 | Interrupt A's socket during an unfinished hand, then reconnect promptly. Separately reload and select Join again if needed. | Same guest, seat, wager and round. A pending choice remains available until its deadline. No duplicate debit or credit. B continues normally. |
| 2 | Stop the shared service in Terminal A with Ctrl+C during play and run `node $entry` again in that terminal with the same database. Repeat just after settlement. | Both clients recover the saved table. The hand resumes or the settled result stands with exact balances. |
| 3 | Exercise Hit, Double, Split, Insurance, Pass, Same Bet and deliberate Leave. Open Settings and return during an online round. | Legal controls and balances agree with the server. Settings preserves the connection. A deliberate exit follows the warning and wager rules. |
| 4 | Generate a recovery code in A. Redeem it from Solo Settings in a fresh profile C before joining. | A's socket is revoked. C takes over the original balance with a rotated code and no extra seat. Solo saves stay intact. |
| 5 | Stop the service with webpack running. Separately restart webpack in Terminal B with `$env:DSB_MULTIPLAYER_URL = ''` in place of the slash. | Solo works during an outage. With online mode disabled, Join is hidden and no game API or game socket is contacted. |
| 6 | Compare `?game=blackjack&previewSeats=7` and the same link with `6`. Test live six-seat play using a fresh run with `MAX_SEATS` set to `6`. | Record layout issues separately from network results. The preview is synthetic. Real phone readability, touch and animation timing remain **[needs human]**. |

Development webpack does not register the production service worker.
Use [the production offline recipe](TOOLS.md#5-checking-the-production-bundle)
in a separate profile to verify cached Solo play.

## Hosting checks

Before measuring capacity, run the [server security tests](../server/src/__tests__/Security.test.ts).
Check allowed origins, seat ownership, message size and rate limits, heartbeat
expiry and log redaction against the [OWASP WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).

Run the load test from `server/`. It starts the real service on a throwaway
database, seats bots in waves and takes about a minute. The bots reach their tables
through the shared casino floor, while others only walk about on it (`--walkers`).

```sh
npm run load-test
npm run load-test -- --clients 70 --disconnect-rate 1
npm run load-test -- --game craps
```

It exits non-zero if a balance disagrees with the ledger, a player is shown a
different result than the ledger holds, a short disconnect costs a seat, the
server logs an error, a full server accepts another player, or a table stays
open after everyone leaves. The [script](../server/scripts/load-test.ts) lists
every flag.

- Size the service from a run on the intended host. Pass `--db-dir` with a folder
  on the disk that will hold the database. On hosts where the temporary folder is
  in memory, the default makes SQLite look faster than it is.
- "Floor step" is the time from a step until its sender hears of it with everyone
  else's. The lobby waits up to 220 ms to send steps together, so about that much is normal.
- The bots share the server's process, so memory and latency include their work.
  Read them as upper bounds. Bots also answer at once, which is a heavier load
  than the same number of people.
- Play runs in real time. Only the final wait for empty tables is sped up.
- `--target <url> --origin <allowed origin>` plays against a running server. It
  leaves out the ledger, SQLite, memory and full-server checks, and it counts
  against that server's guest creation limit. It needs `/healthz`, which a proxy
  set up from the hosting guide does not forward, so point it at the service's
  own address on that machine.

Each process owns its seat registry and table writers, so the measurements apply
to a single process. [HOSTING](HOSTING.md) covers deployment and what the proxy
adds to these figures.

## Diagnose and finish

| Symptom | Check |
| --- | --- |
| Join missing | Stand at a Blackjack table, with `DSB_MULTIPLAYER_URL` set before webpack started. Restart Terminal B after changing it. |
| HTTP 403 or socket rejected | Exact page origin in Terminal A, including scheme and port. Check the session cookie was issued and sent on the upgrade. |
| Proxy error or no game frames | Direct health check, matching proxy target, then the `/ws` socket. Hot reload alone proves only webpack is running. |
| Second player replaces the first | Separate profile directories or independent browser contexts. |

Close the scratch browsers and use Ctrl+C in B and A. Check both ports
again. Remove only scratch data created by your own run. Keep real saves
and unrelated processes intact.

Report the commit, rerun command, runtime and browser versions, checks
actually run, pass/fail results and any reproduction steps. Redact cookies,
recovery codes and private payloads from logs and screenshots. Run the
[required gates](ENGINEERING.md#1-setup-and-commands) before committing.
Record observed browser results and outstanding **[needs human]** checks
in [the manual matrix](TASKS.md#v-awaiting-manual-check).
