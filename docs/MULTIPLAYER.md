# Optional multiplayer open tables

Feasibility study · 2026-12-17 · DSB checkout `c692dbe`

**Feasible, with substantial work.** A website owner could run **one game
service for many tables**. Creating and retiring tables is a relatively
small part of the job. The larger tasks are coordinating a shared round,
keeping guest chips correct across disconnects and making seven seats
readable on a phone.

Budget **1–2 developer-weeks for a proof of concept** and **10–16 total
developer-weeks for a first self-hosted release**, including the prototype.
These are planning estimates for one experienced TypeScript developer.
No multiplayer implementation, device test or load test underlies them.
Start with the prototype before committing to the full release.

The requested scope is six or seven seats, a service operated by each
site, and returning guests with persistent play chips, automatic recognition
in the same browser and an optional recovery code. This study uses seven
seats. The architecture, timings and rollout below are recommendations.
Multiplayer is currently [outside the release scope](CONTEXT.md#1-what-this-is).

## What the website owner runs

Keep the existing static game and offline solo mode. With no service
address configured, hide **Join an open table** and make no game-service
requests. With an address, offer it alongside solo play. A service outage
should leave solo available and show reconnect status for online players.

Package the service as one TypeScript/Node container with a persistent
data directory. The owner routes HTTPS requests for guest sessions and
secure WebSocket connections for play to that container under the site's
own domain. The site still serves the game files. Start with a local
[SQLite database](https://www.sqlite.org/transactional.html) for atomic
updates. Mount its data outside the container and test backup and restore
before inviting players.

```text
One website
  Browser choosing Solo  ──► existing local game and save
  Browsers choosing Join ──► one site service
                                ├── guest balances and recovery
                                └── seat assignment
                                      ├── table A   7 players
                                      ├── table B   7 players
                                      └── table C   6 players
```

That example assumes 20 simultaneous arrivals and no departures. Each
table has an independent dealer, shoe, clock and round. Opening another
table creates game state inside the service. No extra container is needed.
The owner maintains one deployment, including updates, uptime and backups.
Players and chips stay with that website.

[GitHub Pages serves static files](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages).
It can still host solo DSB. A static-only owner would need somewhere to run
the service. A simple option is to link to the online game hosted together
with its service on a separate domain. Keep the address configurable.
A shared DSB-operated service would add site isolation, billing or cost
allocation and central support. Leave that out of the first release.

### Returning guests

On first online play, create a random guest ID and grant starting chips once.
Issue a persistent, host-only `Secure`, `HttpOnly`, `SameSite=Strict` cookie over
HTTPS. Renew and expire sessions on the service. The cookie grants access
to the balance. The amount lives in the database. Follow the
[OWASP session guidance](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

Offer a private recovery code to save outside the browser. Generate a
high-entropy code, show it once and store only its hash. Redemption on
the same site restores the original guest, invalidates old sessions and
issues a fresh code. Rate-limit attempts. Explain that anyone with the
code can claim the balance. Without the cookie or a saved code, a returning
guest starts over. No email, password or transfer from solo funds is needed.

## What DSB can reuse

The [house rules](../readme.md#house-rules) give all seats the same game.
The [rule modules](../DamnSimple-Blackjack/src/game/rules/) already run under
Node without Babylon. Use those exact functions for scoring, legal splits and
doubles, dealer play and payouts. Keep the rule configuration fixed for a
round. Extract any common decisions still inside the solo coordinator, such
as insurance eligibility and hand outcomes, into tested rules once.

The larger changes are in who owns each decision.

| Evidence in this checkout | Consequence for a shared table |
| --- | --- |
| [BlackjackGame](../DamnSimple-Blackjack/src/game/BlackjackGame.ts) builds one shoe and one bankroll. Its hands belong to one player who can split. | Give the table one shoe and dealer. Each seat owns its bet, insurance, hands and results. A guest's balance survives the table. A split consumes no seat. |
| [GameActions](../DamnSimple-Blackjack/src/game/GameActions.ts) starts the deal on confirmation. [RoundSettlement](../DamnSimple-Blackjack/src/game/actions/RoundSettlement.ts) credits one player. | Collect bets together. Advance by seat and then by hand. Settle every stake against the same dealer exactly once. |
| [DealingSequencer](../DamnSimple-Blackjack/src/game/actions/DealingSequencer.ts) reveals the hole card immediately for a player natural. | Mark that seat finished, defer its credit and keep the card hidden while anyone can still act. Even an early push would disclose dealer blackjack. |
| [Card](../DamnSimple-Blackjack/src/game/Card.ts) embeds suit and rank in its ID. [GameStorage](../DamnSimple-Blackjack/src/game/GameStorage.ts) saves both even for face-down cards. | Send only an opaque placeholder until reveal. The renderer needs a back-only mesh. Keep the shoe, internal IDs and hidden score private. |
| [PlayerFunds](../DamnSimple-Blackjack/src/game/PlayerFunds.ts) can use another storage provider, but [solo balance and round writes are separate](CONTEXT.md#7-persistence-and-round-restoration). | A remote balance alone could double-charge a player after a crash. Store the wager and the resulting round together. |
| [GameScene](../DamnSimple-Blackjack/src/scenes/GameScene.ts) constructs a local game. [Settings replaces the scene](CONTEXT.md#boot-and-scene-switching). | Choose the mode before creating the model. Keep an online connection above the scene so returning from Settings simply redraws the latest state. |

Running one solo game per browser would give every seat a different dealer.
Replacing local storage with cloud storage would still leave the browsers in
charge of the cards. Build a small, headless TypeScript table coordinator
beside the solo flow. Keep sockets, clocks and database access outside the
pure rules. Protect [solo save compatibility](ROADMAP.md#2-decisions-locked)
and leave the [accounts decision](ROADMAP.md#8-open-questions) separate.

Keep the service in a separate build so the browser bundle never imports
database or server code. Let [GameUI](../DamnSimple-Blackjack/src/ui/GameUI.ts)
read a table view and submit actions through a small interface. A solo
adapter calls the current game. An online adapter sends requests and
displays the server's answers. This also lets the card renderer display
a shared table without creating a second game in the browser.

## How an open table would play

These are proposed timings for a playtest. The service owns every deadline.

1. **Sit down.** Return a reconnecting guest to their existing seat first.
   Otherwise reserve a spot at the fullest table with room. Select and
   reserve in one operation so two arrivals cannot both take the last spot.
   Create a table on demand when none fits. One player can play without
   waiting for a second guest. Player eight opens table B. If someone then
   leaves A, player nine fills that vacancy. Never move seated players
   to merge tables.
2. **Bet together.** Allow 15 seconds, closing early when everyone has bet
   or passed. Same Bet enters the next round only. Lock the participants
   before drawing. Later arrivals watch until the next betting window.
   Skip anyone who passes or times out. With no bets, deal nothing.
   Release an idle seat after two consecutive missed windows.
3. **Deal in seat order.** Deal the hole card, one card per bettor, the
   upcard, then each bettor's second card. This reduces to DSB's solo order
   with one bettor. On an Ace, give eligible seats one shared 10-second
   insurance window. Silence declines. Keep the no-peek rule.
4. **Take turns.** Highlight the acting seat. Give it 15 seconds per
   decision, then stand. Finish its split hands before advancing. Apply
   mandatory draws and automatic stands even if a player has gone away.
   Reveal once, play the dealer once and settle every seat. A natural can
   still push. A bust stays lost even if the dealer busts.
5. **Leave or reconnect.** A deliberate exit releases an uncommitted seat.
   With a live wager, finish the hand by standing at remaining choices.
   A dropped connection instead reserves the seat for 30 seconds while
   normal deadlines continue. After grace, finish outstanding play
   automatically. Hold a committed seat until settlement in either case.
   Never refund a bet just for leaving.
6. **Close.** Once all wagers are settled and no occupied or reserved
   seats remain, start a 60-second empty timer. Reuse the table if a guest
   joins. On expiry, recheck occupancy and timer identity before discarding
   the table. Balances survive. The site can return to zero tables.

## Seven seats need a layout and pacing test

[FeltTexture.paintSpots](../DamnSimple-Blackjack/src/scenes/components/FeltTexture.ts)
already draws seven circles. They are artwork. The current
[card layout](../DamnSimple-Blackjack/src/scenes/components/CardVisualizer.ts)
centres one player's hands and parks waiting splits together. Use the same
arc for seat anchors, keep the local hand large and show compact cards,
totals, bets and turn indicators for neighbours. Expand split details on
demand. Test six seats as a fallback.

Two estimates from the [current dimensions and timings](../DamnSimple-Blackjack/src/Constants.ts)
show why this deserves an early prototype.

- Adjacent spots are about 1.45 table units apart. Three fanned cards span
  1.60 units. Simply moving the existing hands over the circles risks
  overlap even before splits. A full table can reach 28 hands.
- A sequential opening deal would take 16 × 520 ms, or 8.32 seconds before
  overhead. Starting a card every 120 ms would finish in about 2.32 seconds.
  Six earlier players each using one full 15-second turn add another
  90 seconds of waiting. Measure time to first action as well as frame rate.

Keep the [awaited animations](CONTEXT.md#6-animation-flow) in solo play.
Online, let each browser animate ordered updates locally and skip old
animations when behind. Give everyone the same short deal interval before
starting the first decision clock. A background tab must never pause play.

## Keeping the game and the chips consistent

**Give each table one writer.** A server process can run many tables.
Serialize each table's actions, joins and deadlines. Give the whole site
one seat registry so a guest cannot bet at two tables. A second tab may
take over the existing seat, revoking the old connection. Use stable round,
seat and hand identities so a split or seat reuse cannot redirect an action.

**Send choices to the service.** For a Hit, the browser sends the round,
hand, decision and a unique request ID. The service checks the session,
seat, deadline, available actions and stakes. Retry the same request and
receive its recorded result. Reject stale actions. A shared betting window
needs a per-seat decision ID so someone else's bet cannot invalidate yours.

**Send a limited view back.** Broadcast ordered public changes with a
sequence number. Send private balances and legal actions to the owner only.
On a gap, reload or reconnect, replace the view from a fresh snapshot
including the current deadline. Check protocol versions because the
[installed app](../DamnSimple-Blackjack/src/sw.js) can have an older bundle.
Keep live responses out of the offline cache and never queue offline bets.

**Keep the shoe private.** [Deck.drawCard](../DamnSimple-Blackjack/src/game/Deck.ts)
can reshuffle during a round. At 15 cards remaining the current check lets
a 16-card opening deal begin. For online tables, check capacity before
dealing and reserve room for hits and splits. Define an emergency refill
from cards outside the current round. Inject server randomness such as
[Node's randomInt](https://nodejs.org/api/crypto.html#cryptorandomintmin-max-callback)
into the shuffle and use fixed draws in tests.

**Save before acknowledging.** Record the accepted action, balance change
and private table state together, including shoe order and deadlines.
Settle the round in one transaction with a unique credit per hand and
insurance stake. [Payouts](../DamnSimple-Blackjack/src/game/rules/Payouts.ts)
already includes returned stakes. On restart, restore the last committed
state before accepting joins, allow a reconnect window and resume.
A crash after a credit but before delivery must only resend the result.

Proposed online bets use whole chips and balances use integer half-chips.
This preserves exact insurance and natural payouts. Check the all-in case
explicitly because [addChip](../DamnSimple-Blackjack/src/ui/BetChips.ts)
can currently cap a stake at a fractional balance. Offer a server-controlled
reset below the minimum between rounds. Keep solo Reset Funds, local saves
and debug commands completely separate.

## Delivery plan and decision points

Estimates assume one site per installation, a single service process,
DSB's current play-money rules, desktop browsers and landscape phones.
They exclude chat, accounts, public rankings, a managed hosting platform
and uninterrupted operation across multiple servers.

| Stage | Developer-weeks | Evidence to proceed |
| --- | ---: | --- |
| Prove the shared round and screen layout | 1–2 | Two browsers bet, hit and stand against one dealer. A scripted seven-seat scene shows split hands. An eighth guest opens a second table. |
| Complete table play | 2–3 | Fixed draws cover all actions, naturals, insurance and dealer outcomes. Simulated clocks cover seat races, idle players and closure. |
| Persist guests and live rounds | 2–3 | Recovery, reconnect, duplicate messages and forced restarts preserve the same shoe and exact balances. |
| Integrate the Babylon controls and layout | 3–5 | All seats, input paths, settings changes, slow devices and reconnects work alongside untouched solo saves. |
| Package and test hosting | 2–3 | A fresh host can install, upgrade, restore and measure capacity. A disconnected service leaves solo playable offline. |

**First decision point.** Put the prototype on a landscape phone before
polishing the network layer. Check seven occupied spots, multiple local
split hands, the active seat and a full betting panel. If the view is crowded
or waits are too long, try six seats with the same scripted round.
Mark these visual and timing checks **[needs human]** in the
[manual matrix](TASKS.md#v-awaiting-manual-check) when implemented.

**Correctness test.** Two guests bet 20 each against an Ace. Give the
first a natural and the second an eleven. The second buys insurance for
10 and doubles for another 20. Reveal a dealer natural. The first pushes
and gets 20 back. The second loses 40 on the hand and receives 30 from
insurance, finishing 20 below the starting balance. Compare both views before
reveal with a run using a different hole card. They must be identical
apart from unrelated identifiers and timing. Repeat with a disconnect
just after the double and a restart just after settlement. Check every
balance. Extend the [existing round tests](../DamnSimple-Blackjack/src/game/__tests__/)
and run the [repository gates](ENGINEERING.md#1-setup-and-commands) for
both solo and online code.

**Hosting test.** Verify allowed origins, session ownership on each
action, input size and rate limits, heartbeat expiry and redacted logs
using the [OWASP WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html).
Simulate joins in waves, concurrent bets, reconnects and departures on
the intended host. Measure 95th-percentile response time, database write time,
memory per table and return to zero tables. Set a host limit and show a
busy message at capacity. Only size a larger deployment after measurement.
Multiple processes would need shared seat assignment and exactly one
owner for each live table.
