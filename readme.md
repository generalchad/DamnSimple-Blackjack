# Damn Simple Casino

Walk round a 3D casino from the 1960s in your browser, and sit down to
Blackjack, Baccarat, Craps or the slot machines, or a match of pool, darts or crokinole. No account needed. **Play money only.
No real gambling.**

![The entrance of the casino. A neon sign leads to a round hall with the concierge desk, and to the Card Pit and the Poker Room behind it.](docs/media/floor.png)

[Run locally](#run-locally) · [Find a game](#find-a-game) · [Play Blackjack](#play-blackjack) ·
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

The dev server opens [the casino](http://localhost:5555/). If you already
have the repository open, start with just one `cd DamnSimple-Blackjack`
from its root. See [TOOLS](docs/TOOLS.md#1-commands) for a different port.

## Find a game

The elevator opens onto the main casino. Inside it, press a button on the brass
panel beside the doors, or select **Elevator** or press `E` to see the floors. A floor marked **Coming Soon** opens when its
first game is ready. Walk with `W`, `A`, `S`
and `D`, and hold `Shift` to run. From your first step or click, the mouse looks round.
Escape frees it, and so does every menu. A click takes you to the table in the middle of
the view, and a list at the side shows the other keys. On a phone, tap
the carpet to walk and drag to look round. Stop at a table or a machine to read its sign, then select **Sit
Down**. **Floor Map** lists everything in the casino and takes you straight there.

At Blackjack and Baccarat you see the table from your seat, and dragging looks round.
**From Above** shows the whole table instead, which is how a phone starts.

- **Blackjack** is explained [below](#play-blackjack).
- **Baccarat:** choose a chip, then tap the spots to bet on. Right-click or hold a
  spot to take a chip back. **Deal** starts the round.
- **Craps:** bet on the Pass Line, then toss the dice yourself. Press them and hold,
  shake, flick away from you and let go. **Roll** throws them for you. Your hand never
  changes the numbers. Under **Rules** you can choose how Las Vegas, Reno, Atlantic City
  or Britain plays it, or mix your own.
- **Lucky Atom** and **Starlight** are slot machines with real wheels. Left-click the buttons
  on the machine to add chips and right-click to take them back, then pull the handle.
- **Neon Orbit** is a touch screen with one real button. Three moons win free spins.

Take the elevator to **Casual Games** for games without bets, against the computer or a friend:

- **Pool:** walk round the table as you do on the floor. **To the Ball** takes you to
  a good place. **Lean In** puts you down over the cue, with a leg up on the rail when the ball
  is far away. Drag to aim, then pull the cue back, or the small one at the side, and push it through. The faster you push, the harder you hit.
  Tap the white ball at the side to spin the shot. **From Above** shows how the balls lie, and
  **From Behind** shows you too. Under **Rules** you can choose eight-ball, nine-ball or
  British blackball, and how much of the shot a line shows you.
- **Darts:** walk up to the line, or press **To the Line**. Press and hold to aim, then flick up
  and let go. **Throw** does it for you. Your hand sways, so timing matters. **The Board** shows
  the darts from close by.
- **Crokinole:** drag your disc along the line, drag on the board to aim, then pull the power
  bar back and let go.

Each sign's **Rules** button explains its game. The other games say **Coming Soon**.
You play every game on your own, and the casino games share the same funds. Blackjack, Craps
and the casual games also have [open tables](#open-tables).

### Cashier & Concierge

Find the **Concierge** on the Floor Map. Choose **Open Cashier** for the rules
of any game or to refill a solo balance below 1,000 chips. The desk works offline.
Where online play is available, the desk also offers online chips and recovery codes.

From an online table, choose **Concierge** on the map between bets. **Return to
Table** takes you back to your seat, which the server holds for one minute.

## Play Blackjack

![Two eights against a dealer six, with the $10 stake in chips above them. Hit, Stand, Double and Split are available.](docs/media/table.png)

1. Sit down at a table. Click or tap a chip to add it. Right-click or hold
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

Open tables are for Blackjack, Craps and the casual games, and are optional. The sign at a table shows **Join
an open table** only where the game's host runs the [online service](docs/HOSTING.md). Up to seven players share a
table, and no account is needed. Online chips are separate from your solo funds.

At Blackjack, the table assigns you a numbered seat marked **You**. Your view looks over
that spot toward the dealer. The top strip shows whose turn it is and the
time left. Your cards and split totals appear beside the dealer score.
Tap another player's small split pile to inspect their hands. Tap again to
close it.

At Craps, you see everyone's chips, and who is ready. Press **Ready** once your bets are
down. The dice go round the table: whoever has them tosses them for everyone. If that takes
longer than ten seconds, they are thrown for that player. Some bets stay until the dice
decide them. If you leave before that, you still get what they win.

At a casual game, the match starts once everyone has pressed **Ready**. The first player at the
table chooses the rules, and can give free seats to the computer under **Players**. If somebody
loses their connection, the match waits two minutes for them. Then the others choose how it goes on.

If your connection drops, the game reconnects you to your seat. To move your
online chips to another browser, open the **Online** tab in Settings. Select
**Get Recovery Code** on the old browser, then **Redeem Recovery Code** on the
new one. Keep the code private, because anyone who has it can take over your
chips.

## Controls

Click or tap an enabled action, or use its keyboard shortcut. You can play every
game without a mouse. `M` opens the floor map on the floor and between hands, and
`Q` leaves a game. If you run out of chips online, the Chip Runner can bring some: press
`C` at Blackjack, or `Enter` at Craps.

| Key | On the casino floor |
|-----|---------------------|
| `W` `S` or `↑` `↓` | Walk |
| `A` `D` | Step to the side |
| `←` `→` | Turn |
| `E` | Open or close the floor buttons inside the elevator |
| `E`, `Enter` or `Space` | Sit Down or Open Cashier |
| `Q` or `J` | Join an open table |
| `F` | Rules |
| `V` | See yourself from behind, or look through your own eyes |

### Blackjack

| Key | Before the hand |
|-----|-----------------|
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

`T` changes between your own eyes and the view from above at any time. `Q` and **Leave** also
work while you are betting. In solo play you leave
between hands. Online you can leave at any time.

### Baccarat

| Key | At the table |
|-----|--------------|
| `1` to `4` | Choose a $5, $25, $100 or $500 chip |
| Arrows | Choose a spot |
| `Space` or `+` | Put the chip there |
| `-` | Take it back |
| `Backspace` or `Delete` | Clear all bets |
| `Enter` | Deal, or hurry the cards |
| `R` | Rules |
| `T` | Look from above, or through your own eyes |

### Craps

| Key | At the table |
|-----|--------------|
| `1` to `4` | Choose a $5, $25, $100 or $500 chip |
| Arrows | Choose a spot |
| `Space` or `+` | Put the chip there |
| `-` | Take it back |
| `Backspace` or `Delete` | Clear the bets that can come down |
| `Enter` | Roll, or hurry the dice. Ready, while others are betting (online) |
| `R` | Rules |

### Pool, darts and crokinole

| Key | In a match |
|-----|------------|
| `←` `→` | Aim, faster with `Shift` |
| `↑` `↓` | Change the power. In darts, aim up and down |
| `W` `A` `S` `D` | Spin the shot in pool, or slide your disc in crokinole |
| Arrows, `W` `A` `S` `D` | Walk in pool and darts. At the line in darts, `A` and `D` step along it and `S` steps back |
| `C` | Lean in or stand up in pool, or go to the line or back in darts |
| `T` | See the pool table from above, or the dartboard from close by, and back |
| `V` | See yourself from behind in pool and darts, or look through your own eyes |
| `Enter` or `Space` | Shoot, throw, get ready, or hurry a move |
| `X` | Choose the next pocket for the last ball in pool |
| `P` | Players |
| `R` | Rules |

### Slot machines

| Key | At the machine |
|-----|----------------|
| `Space` or `Enter` | Spin, or stop the reels |
| `+` or `↑`, `-` or `↓` | Raise or lower the stake |
| `R` | Rules |

When the game asks you to confirm something, `Enter` confirms and `Escape`
cancels. Screen readers hear the bets, scores, turns and results.

### Saving and known issues

The game saves funds and round progress in this browser. Use the same
profile and address to resume. If you reload in the middle of a hand, it
continues with your cards and stake.

After one visit, the whole casino also opens without a connection. Only open
tables need one.

[Report a bug](https://github.com/generalchad/DamnSimple-Blackjack/issues/new/choose)
or read what is [left to fix](docs/TASKS.md#l-launch-blockers-roadmap-m6) before
version 1.0. Report security problems [privately](SECURITY.md).

## Documentation

The game uses TypeScript for the model, Babylon.js for the 3D casino and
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
