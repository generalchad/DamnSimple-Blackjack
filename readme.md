# Damn Simple Blackjack

Play Blackjack against the dealer at a 3D table in your browser. No account
needed. **Play money only. No real gambling.**

![Two eights against a dealer six, with the $10 stake in chips above them. Hit, Stand, Double and Split are available.](docs/media/table.png)

[Run locally](#run-locally) · [Play a hand](#play-a-hand) ·
[Controls](#controls) · [Documentation](#documentation)

## Run locally

The public demo is still [planned](docs/ROADMAP.md#7-feature-index).
Use a browser with WebGL and the Node.js version in
[.nvmrc](DamnSimple-Blackjack/.nvmrc). From a fresh checkout, the first
directory is the repository and the second is the npm project.

```sh
git clone https://github.com/generalchad/DamnSimple-Blackjack.git
cd DamnSimple-Blackjack
cd DamnSimple-Blackjack
npm ci
npm start
```

The dev server opens [the table](http://localhost:5555/). If you already
have the repository open, start with just one `cd DamnSimple-Blackjack`
from its root. See [TOOLS](docs/TOOLS.md#1-commands) for a different port.

## Play a hand

1. Select **Sit Down**. Click or tap a chip to add it. Right-click or hold
   to subtract it. **Clear** empties the bet. Select **Confirm Bet** to deal.
   Your bet sits on the felt as chips above your cards, and a win's payout
   lands beside it.
2. Get closer to 21 than the dealer without going over. **Hit** draws a
   card. **Stand** keeps your total. **Double** matches your stake, draws
   one card and ends that hand.
3. **Split** a matching pair to play two hands for equal stakes. In the
   example above, splitting the eights gives the first hand a queen for
   18. The other eight waits for its turn.
4. After settlement, choose **Same Bet** to deal again or **Change Bet**
   to return to the chips. The gear opens graphics quality and UI scale.

| Choose a stake | Play the first split hand | Adjust the display |
|:---:|:---:|:---:|
| [![Betting panel with chips, Clear and Confirm Bet](docs/media/betting.png)](docs/media/betting.png) | [![The active hand shows an eight and queen. A second eight waits on the left, each with its stake in chips.](docs/media/split.png)](docs/media/split.png) | [![Settings with Medium graphics quality and Normal UI scale selected](docs/media/settings.png)](docs/media/settings.png) |

### House rules

The dealer stands on soft 17. A natural blackjack pays 3:2. Double after
split is allowed. Split Aces receive one card each and cannot be split
again. A winning 21 from split Aces pays 1:1.

When the dealer shows an Ace and you have no natural, insurance costs
half the original bet and pays 2:1 if the dealer has blackjack. Taking
another action declines the offer. The dealer does not peek, so doubling
against a dealer blackjack can cost both stakes.

### Open tables

Open tables are optional. The game shows **Join an open table** only where its
host runs the [online service](docs/HOSTING.md). Up to seven players share a
dealer, and no account is needed. Online chips are separate from your solo funds.

The table assigns you a numbered seat marked **You**. Your view looks over
that spot toward the dealer. The top strip shows whose turn it is and the
time left. Your cards and split totals appear beside the dealer score.
Tap another player's small split pile to inspect their hands. Tap again to
close it.

If your connection drops, the game reconnects you to your seat. To move your
online chips to another browser, open the **Online** tab in Settings. Select
**Get Recovery Code** on the old browser, then **Redeem Recovery Code** on the
new one. Keep the code private, because anyone who has it can take over your
chips.

## Controls

Click or tap an enabled action, or use its keyboard shortcut. You can play a
whole round without a mouse.

| Key | Before the hand |
|-----|-----------------|
| `Enter` or `Space` | Sit Down |
| `J` | Join an open table |
| `1` to `4` | Add a $5, $25, $100 or $500 chip |
| `Shift` + `1` to `4` | Take that chip off |
| `-` | Take a $5 chip off |
| `Backspace` or `Delete` | Clear the bet |
| `Enter` | Confirm Bet |
| `P` | Pass (online) |
| `R` | Same Bet (online) |

| Key | During play | After the round |
|-----|-------------|-----------------|
| `W` | Hit | Same Bet |
| `S` | Stand | Change Bet |
| `A` | Double | |
| `E` | Split | |
| `F` | Take insurance | |
| `D` | Decline insurance | |
| `Q` | Leave table (online) | Leave table |

When the game asks you to confirm something, `Enter` confirms and `Escape`
cancels. Screen readers hear the bet, scores, turns and results.

`Q` and **Leave** also work while you are betting. In solo play you leave
between hands. Online you can leave at any time.

### Saving and known issues

The game saves funds and round progress in this browser. Use the same
profile and address to resume. If you reload in the middle of a hand, it
continues with your cards and stake.

[Report a bug](https://github.com/generalchad/DamnSimple-Blackjack/issues/new/choose)
or read what is [left to fix](docs/TASKS.md#l-launch-blockers-roadmap-m6) before
version 1.0. Report security problems [privately](SECURITY.md).

## Documentation

The game uses TypeScript for the model, Babylon.js for the 3D table and
Babylon GUI for the interface. To follow one action through all three,
see [what happens when you hit](docs/CONTEXT.md#6-animation-flow).

| I want to… | Start here |
|------------|------------|
| Make a first contribution | [Contributing](CONTRIBUTING.md) · [Setup and checks](docs/ENGINEERING.md#1-setup-and-commands) |
| Understand the code | [Architecture](docs/CONTEXT.md#3-architecture) · [File map](docs/TASKS.md#file-map) |
| Reproduce a bug | [Tools and diagnostics](docs/TOOLS.md) · [Manual checks](docs/TASKS.md#v-awaiting-manual-check) |
| Find work or review a decision | [Tasks](docs/TASKS.md) · [Roadmap](docs/ROADMAP.md) |
| Host online tables | [Hosting](docs/HOSTING.md) · [Local multiplayer testing](docs/LOCAL-MULTIPLAYER-TESTING.md) |
| Check the rules for a change | [Engineering](docs/ENGINEERING.md) · [Agent instructions](AGENTS.md) |
| Look up earlier work | [Changelog](CHANGELOG.md) · [Archive](docs/archive/README.md) |

## License

Free to use, change and share under the [MIT license](LICENSE). The fonts, card
art and libraries it ships have [their own licenses](THIRD_PARTY_NOTICES.md).
