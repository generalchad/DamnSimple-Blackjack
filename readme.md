# Damn Simple Blackjack

**A modern, 3D Blackjack game built with TypeScript and Babylon.js.**

> For current project status, architecture, and open work items, see [ROADMAP.md](docs/ROADMAP.md), [CONTEXT.md](docs/CONTEXT.md), and [TASKS.md](docs/TASKS.md).

*(Screenshot placeholder)*

This project is a Blackjack game rendered in a 3D environment. It separates core game logic from visual presentation, using Babylon.js for rendering and UI, and TypeScript for the game rules and state management.

## 📚 Documentation

| Document | Covers |
|----------|--------|
| [ROADMAP](docs/ROADMAP.md) | Vision, decisions, milestones, feature status, risks |
| [TASKS](docs/TASKS.md) | Concrete next steps, recipes, manual checks |
| [CONTEXT](docs/CONTEXT.md) | Architecture, domain model, current behavior |
| [ENGINEERING](docs/ENGINEERING.md) | Commands, gates, design rules, gotchas |
| [TOOLS](docs/TOOLS.md) | Commands, debug console, browser diagnostics |
| [CONTRIBUTING](CONTRIBUTING.md) | The first 15 minutes and how to make a change |
| [AGENTS](AGENTS.md) | A brief for automated agents |
| [CHANGELOG](CHANGELOG.md) | What changed, per release |

---

## ✨ Features

*   **Full 3D Gameplay**: Experience Blackjack on a 3D table with animated card dealing, flipping, and repositioning.
*   **Responsive UI**: The user interface, built with Babylon.js GUI, adapts to different screen sizes.
*   **Complete Game Loop**: Implements standard Blackjack rules including Hit, Stand, Double Down, Push, Splitting (including split Aces), Insurance, and 3:2 Blackjack payouts.
*   **Persistent State**: Your funds and current game progress are automatically saved to local storage, so you can pick up where you left off.
*   **In-Game Settings**: Adjust graphics quality and UI scale on the fly.
*   **Powerful Debug Console**: A comprehensive debug manager is available in the browser console for easy testing and state manipulation.

## 🎮 Controls

| Key | Action |
|-----|--------|
| `W` | Hit (or Same Bet on round end) |
| `S` | Stand (or Change Bet on round end) |
| `A` | Double Down |
| `E` | Split |
| `F` | Take Insurance |
| `D` | Decline Insurance |
| `Q` | Leave Table |

## 🔧 Current State & Roadmap

To avoid status drift, project status and technical architecture are maintained in `docs/` as the single sources of truth:

*   **[ROADMAP.md](docs/ROADMAP.md)**: Milestones, house-rule decisions, feature status index, and roadmap.
*   **[CONTEXT.md](docs/CONTEXT.md)**: System architecture, domain model, animation contract, and module layout.
*   **[TASKS.md](docs/TASKS.md)**: Active work queue, verification recipes, and manual check items.

## 🚀 Live Demo

*Not yet deployed.* To try it locally, follow the [Getting Started](#-getting-started) instructions below.

---

## ⚙️ Getting Started

Follow these instructions to get a copy of the project up and running on your local machine for development and testing purposes.

### Prerequisites

You need [Node.js](https://nodejs.org/) (which includes npm) at the version in `DamnSimple-Blackjack/.nvmrc`.

### Installation & Running

1.  **Clone the repository:**
    ```sh
    git clone https://github.com/your-username/damn-simple-blackjack.git
    ```

2.  **Install dependencies:**
    The application source lives in the `DamnSimple-Blackjack/` subdirectory.
    ```sh
    cd DamnSimple-Blackjack
    npm install
    ```

3.  **Available npm scripts (run inside `DamnSimple-Blackjack/`):**

    | Command | Description |
    |---------|-------------|
    | `npm start` | Start the webpack dev server with hot-reloading |
    | `npm test` | Run the Jest unit test suite |
    | `npm run test:coverage` | Run the Jest suite with coverage thresholds enforced |
    | `npm run typecheck` | Run `tsc --noEmit` strict type-checking |
    | `npm run lint` | Run ESLint across `src/` |
    | `npm run format` | Format source files with Prettier |
    | `npm run format:check` | Check formatting without changing files |
    | `npm run build` | Build the minified production bundle into `dist/` |
    | `npm run build:dev` | Build an unminified development bundle into `dist/` |

---

## 🏗️ Architecture and Design

The project follows a decoupled architecture that separates core logic from the view layer, loosely based on the Model-View-Controller (MVC) pattern. The full architecture and domain model are documented in [CONTEXT.md](docs/CONTEXT.md).

*   **Game Logic (Model)**: The `src/game` directory contains TypeScript classes and pure rule modules (`src/game/rules`) that manage the game's state, rules, deck, and player funds, while `src/core` holds game-agnostic primitives (`KeyValueStorage`, `Logger`). Both layers are completely free of Babylon.js, scene, and UI imports so they run under Jest's `node` test environment.
*   **Scene & Visuals (View)**: The `src/scenes` and `src/ui` directories contain all the visual components. `CardVisualizer` and `TableEnvironment` handle the 3D objects, while the UI classes handle the 2D GUI.
*   **GameController (Controller & `AnimationSink`)**: The `GameController` class acts as a **mediator** between the game logic and the visual components and implements `AnimationSink`, returning `Promise<void>` for each visual card operation so game actions can `await` animations directly.

### UML Class Diagrams

#### Game Logic (Model)

```mermaid
graph TD
    subgraph "User"
        Player([Player])
    end

    subgraph "View (Babylon.js)"
        style UI fill:#f9f,stroke:#333,stroke-width:2px
        style Visuals fill:#ccf,stroke:#333,stroke-width:2px
        UI("Game UI\n(Buttons, Scores, Status)")
        Visuals("3D Visuals\n(Cards, Table, Animations)")
    end

    subgraph "Application Logic"
        style Controller fill:#9f9,stroke:#333,stroke-width:2px
        style Model fill:#fcf,stroke:#333,stroke-width:2px
        Controller("GameController\n(Mediator & AnimationSink)")
        Model("BlackjackGame (Model)\n(Rules, State, Deck)")
    end
    
    subgraph "Persistence"
        style Storage fill:#f96,stroke:#333,stroke-width:2px
        Storage("GameStorage / KeyValueStorage\n(localStorage)")
    end

    %% Relationships
    Player -- Interacts with --> UI

    UI -- User Actions --> Controller
    Controller -- Updates UI --> UI
    
    Controller -- Calls Game Logic --> Model
    Model -- Awaits AnimationSink & Notifies State --> Controller
    
    Controller -- Awaits Visual Promises --> Visuals
    
    Model -.->|Saves & Loads State| Storage
```

#### Player "Hit" Action Sequence

```mermaid
sequenceDiagram
    participant P as Player
    participant UI as GameUI
    participant M as BlackjackGame / PlayerActions
    participant C as GameController (AnimationSink)
    participant V as CardVisualizer (3D)

    P->>+UI: Clicks 'Hit' Button
    UI->>+M: playerHit()

    M->>M: Draws card into active hand
    M->>+C: await animateDealCard(newCard, ...)
    C->>+V: await createCardMesh(newCard, ...)
    V->>V: Plays 3D deal animation
    V-->>-C: Resolves Promise<void>
    C-->>-M: Resolves Promise<void>

    M->>M: Evaluates hand via HandEvaluator
    
    alt Player Busts or Reaches 21
        M->>M: Advances hand or settles round
        M-->>C: notifyStateChange()
        C->>UI: update()
        UI->>UI: Displays result / next state
    else Player Can Act Again
        M-->>C: notifyStateChange()
        C->>UI: update()
        UI->>UI: Displays updated score & actions
    end
    deactivate M
    deactivate UI
```

---

## 🤝 Contributing

Contributions are welcome! Read [CONTRIBUTING.md](CONTRIBUTING.md) for the first 15 minutes, the commands, and the change loop.

1.  Fork the project.
2.  Create your feature branch (`git checkout -b feature/AmazingFeature`).
3.  Pick a task from [TASKS.md](docs/TASKS.md), or open an issue first if no task fits.
4.  Commit your changes using the style in [ENGINEERING.md](docs/ENGINEERING.md) section 5.
5.  Open a pull request.

The rules every change follows are in [docs/ENGINEERING.md](docs/ENGINEERING.md); `npm test` and `npx tsc --noEmit` must pass before a change is done.

---

## 📜 License

This project is licensed under the MIT License (declared in `package.json`). A `LICENSE` file has not been added to the repository yet.
