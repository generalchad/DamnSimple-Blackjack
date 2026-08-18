# Damn Simple Blackjack

**A modern, 3D Blackjack game built with TypeScript and Babylon.js.**

> **Status: In Development.** The core game is playable, but the project is mid-refactor. See [REFACTORING_PLAN.md](REFACTORING_PLAN.md) for the current roadmap and progress.

*(Screenshot placeholder)*

This project is a Blackjack game rendered in a 3D environment. It separates core game logic from visual presentation, using Babylon.js for rendering and UI, and TypeScript for the game rules and state management.

---

## ✨ Features

*   **Full 3D Gameplay**: Experience Blackjack on a 3D table with animated card dealing, flipping, and repositioning.
*   **Responsive UI**: The user interface, built with Babylon.js GUI, adapts to different screen sizes.
*   **Complete Game Loop**: Implements standard Blackjack rules including Hit, Stand, Double Down, Push, Splitting (including split Aces), Insurance, and 3:2 Blackjack payouts.
*   **Persistent State**: Your funds and current game progress are automatically saved to local storage, so you can pick up where you left off.
*   **In-Game Settings**: Adjust graphics quality and UI scale on the fly.
*   **Powerful Debug Console**: A comprehensive debug manager is available in the browser console for easy testing and state manipulation.

## 🔧 Current State & Roadmap

The core game loop is implemented and playable: betting, Hit, Stand, Double Down, Splitting (including split Aces), Insurance, and 3:2 Blackjack payouts, with game state and funds persisted to local storage.

What is still in progress or pending:

*   **Tests exist but cover unused code** - Jest is wired up (`npm test`: 4 suites, 28 passing) against a new set of pure rule modules in `src/game/rules`. Those modules are **not yet imported by the running game**, which still uses its own duplicated copies of the scoring, payout, and split logic. Migrating the call sites is the next phase of the refactor.
*   **House rules confirmed but not enforced** - dealer soft-17 behavior, double-after-split, re-split Aces, and payout ratios are finalized and declared in `Constants.ts`, but no live code path reads them yet.
*   **Insurance flow has known gaps** - the offer window is not strictly enforced, and the forfeit path is not explicit.
*   **Split animation race condition** - a single global animation callback can fire before all split cards finish animating.
*   **No linting/formatting**, and the build config hardcodes development mode.
*   **Language selection is stubbed** - the currency sign is implemented, but language switching is not.

See [REFACTORING_PLAN.md](REFACTORING_PLAN.md) for the full breakdown, phases, and progress tracking.

## 🚀 Live Demo

*Not yet deployed.* To try it locally, follow the [Getting Started](#-getting-started) instructions below.

---

## ⚙️ Getting Started

Follow these instructions to get a copy of the project up and running on your local machine for development and testing purposes.

### Prerequisites

You need to have [Node.js](https://nodejs.org/) (which includes npm) installed on your system.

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

3.  **Run the development server:**
    This command will start a local server and open the game in your default browser. It supports hot-reloading.
    ```sh
    npm start
    ```

4.  **Run the tests:**
    Runs the Jest unit suite for the pure rule modules in `src/game/rules`.
    ```sh
    npm test
    ```

5.  **Build for production:**
    This command bundles the application into the `dist` directory.
    ```sh
    npm run build
    ```
    > Note: the build config currently hardcodes development mode, so `npm run build` does not yet produce an optimized production bundle (see Phase 3 of [REFACTORING_PLAN.md](REFACTORING_PLAN.md)).

---

## 🏗️ Architecture and Design

The project follows a decoupled architecture that separates core logic from the view layer, loosely based on the Model-View-Controller (MVC) pattern.

*   **Game Logic (Model)**: The `src/game` directory contains TypeScript classes that manage the game's state, rules, deck, and player funds. This layer is intended to be free of Babylon.js dependencies so it can run in a non-visual environment (like a server or a terminal). `Constants.ts` previously broke this by importing a Babylon `Vector3`; those layout values now live in `src/scenes/LayoutConstants.ts`, which is what lets the pure rule modules in `src/game/rules` run under Jest's `node` test environment.
*   **Scene & Visuals (View)**: The `src/scenes` and `src/ui` directories contain all the visual components. `CardVisualizer` and `TableEnvironment` handle the 3D objects, while the UI classes handle the 2D GUI.
*   **GameController (Controller)**: The `GameController` class acts as a **mediator** between the game logic and the visual components. It listens for events from both sides and orchestrates the flow of data, ensuring that the view is always a reflection of the model's state.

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
        Controller("GameController\n(Mediator)")
        Model("BlackjackGame (Model)\n(Rules, State, Deck)")
    end
    
    subgraph "Persistence"
        style Storage fill:#f96,stroke:#333,stroke-width:2px
        Storage("GameStorage\n(localStorage)")
    end

    %% Relationships
    Player -- Interacts with --> UI

    UI -- User Actions --> Controller
    Controller -- Updates UI --> UI
    
    Controller -- Calls Game Logic --> Model
    Model -- Notifies of State Changes --> Controller
    
    Controller -- Updates Visuals --> Visuals
    Visuals -- Animation Events --> Controller
    
    Model -.->|Saves & Loads State| Storage
```
#### Player "Hit" Action Sequence

```mermaid
sequenceDiagram
    participant P as Player
    participant UI as GameUI
    participant C as GameController
    participant M as BlackjackGame (Model)
    participant V as CardVisualizer (3D)

    P->>+UI: Clicks 'Hit' Button
    UI->>+M: playerHit()

    M->>M: Processes logic (draws card)
    M-->>-C: notifyCardDealt(newCard)

    C->>+V: createCardMesh(newCard)
    V->>V: Animates card dealing
    V-->>-C: onVisualAnimationComplete()

    C-->>+M: onAnimationComplete()
    M->>M: Finishes logic (checks for bust)
    
    alt Player Busts
        M-->>C: notifyAnimationComplete()
        C->>UI: update()
        UI->>UI: Displays 'Bust!' message
    else Player is OK
        M-->>C: notifyAnimationComplete()
        C->>UI: update()
        UI->>UI: Displays new score
    end
    deactivate M
    deactivate UI
```

---

## 🤝 Contributing

Contributions are welcome! If you have a suggestion or want to fix a bug, please feel free to fork the repository and submit a pull request.

1.  Fork the Project
2.  Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3.  Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4.  Push to the Branch (`git push origin feature/AmazingFeature`)
5.  Open a Pull Request

---

## 📜 License

This project is licensed under the MIT License (declared in `package.json`). A `LICENSE` file has not been added to the repository yet.