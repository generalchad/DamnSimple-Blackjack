import { BlackjackGame } from "../BlackjackGame";
import { Card, Suit, Rank } from "../Card";
import { GameState } from "../GameState";
import { HandManager } from "../HandManager";
import { AnimationSink } from "../animation";

class MemoryStorage implements Storage {
    private store: Map<string, string> = new Map();

    public get length(): number {
        return this.store.size;
    }

    public clear(): void {
        this.store.clear();
    }

    public getItem(key: string): string | null {
        return this.store.has(key) ? this.store.get(key)! : null;
    }

    public key(index: number): string | null {
        return Array.from(this.store.keys())[index] ?? null;
    }

    public removeItem(key: string): void {
        this.store.delete(key);
    }

    public setItem(key: string, value: string): void {
        this.store.set(String(key), String(value));
    }
}

interface PendingStep {
    type: "cardDealt" | "renderCards" | "flipCard";
    description: string;
    resolve: () => void;
}

class ControllableAnimationSink implements AnimationSink {
    public steps: PendingStep[] = [];

    public cardDealt(
        card: Card,
        indexInHand: number,
        isPlayer: boolean,
        handIndex: number,
        faceUp: boolean,
    ): Promise<void> {
        return new Promise<void>((resolve) => {
            this.steps.push({
                type: "cardDealt",
                description: `${isPlayer ? `player-${handIndex}` : "dealer"}[${indexInHand}]=${card.getRank()}(${faceUp ? "up" : "down"})`,
                resolve,
            });
        });
    }

    public renderCards(): Promise<void> {
        return new Promise<void>((resolve) => {
            this.steps.push({
                type: "renderCards",
                description: "renderCards",
                resolve,
            });
        });
    }

    public flipCard(card: Card): Promise<void> {
        return new Promise<void>((resolve) => {
            this.steps.push({
                type: "flipCard",
                description: `flip:${card.getRank()}`,
                resolve,
            });
        });
    }

    public resolveNext(): PendingStep {
        const next = this.steps.shift();
        if (!next) {
            throw new Error("No pending animation step to resolve");
        }
        next.resolve();
        return next;
    }
}

const flushMicrotasks = async (): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
};

describe("Animation contract sequencing", () => {
    let mockStorage: MemoryStorage;
    let consoleLogSpy: jest.SpyInstance;
    let consoleInfoSpy: jest.SpyInstance;
    let consoleDebugSpy: jest.SpyInstance;
    let consoleWarnSpy: jest.SpyInstance;

    beforeEach(() => {
        mockStorage = new MemoryStorage();
        Object.defineProperty(globalThis, "localStorage", {
            value: mockStorage,
            configurable: true,
            writable: true,
        });
        consoleLogSpy = jest.spyOn(console, "log").mockImplementation(() => {});
        consoleInfoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
        consoleDebugSpy = jest.spyOn(console, "debug").mockImplementation(() => {});
        consoleWarnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    });

    afterEach(() => {
        consoleLogSpy.mockRestore();
        consoleInfoSpy.mockRestore();
        consoleDebugSpy.mockRestore();
        consoleWarnSpy.mockRestore();
    });

    it("awaits renderCards and first split-hand cardDealt before advancing to the second split hand", async () => {
        const game = new BlackjackGame();
        const sequence = [
            new Card(Suit.Clubs, Rank.Seven),
            new Card(Suit.Spades, Rank.Eight),
            new Card(Suit.Diamonds, Rank.Nine),
            new Card(Suit.Hearts, Rank.Eight),
            new Card(Suit.Clubs, Rank.Two),
            new Card(Suit.Diamonds, Rank.Three),
        ];
        jest.spyOn(game.getHandManager(), "drawCard").mockImplementation(() => sequence.shift());

        // Complete initial 4-card deal with default no-op sink
        await game.getGameActions().startNewGameAsync(20);
        expect(game.getGameState()).toBe(GameState.PlayerTurn);
        expect(game.canSplit()).toBe(true);

        // Attach controllable sink before splitting
        const sink = new ControllableAnimationSink();
        game.setAnimationSink(sink);

        const splitPromise = game.playerSplit();
        await flushMicrotasks();

        // Step 1: split rearranges existing cards first; no card has been dealt to either split hand yet
        expect(sink.steps).toHaveLength(1);
        expect(sink.steps[0].type).toBe("renderCards");
        expect(game.getActivePlayerHandIndex()).toBe(0);
        expect(game.getPlayerHands()[0].cards).toHaveLength(1);
        expect(game.getPlayerHands()[1].cards).toHaveLength(1);

        // Resolve rearrange -> now GameActions deals the 2nd card to hand 0
        sink.resolveNext();
        await flushMicrotasks();

        expect(sink.steps).toHaveLength(1);
        expect(sink.steps[0].type).toBe("cardDealt");
        expect(sink.steps[0].description).toBe("player-0[1]=2(up)");
        // While hand 0's deal animation is still in flight, hand 1 still has only 1 card and hand 0 is still active
        expect(game.getActivePlayerHandIndex()).toBe(0);
        expect(game.getPlayerHands()[1].cards).toHaveLength(1);

        // Resolve hand 0's deal animation -> split sequence finishes, hand 0 (8 + 2 = 10) awaits player action
        sink.resolveNext();
        await splitPromise;

        expect(game.getActivePlayerHandIndex()).toBe(0);
        expect(game.getPlayerHands()[0].cards).toHaveLength(2);
        expect(game.getPlayerHands()[1].cards).toHaveLength(1);

        // Now player stands on hand 0 -> transitions to hand 1, awaiting renderCards then cardDealt for hand 1
        const standPromise = game.playerStand();
        await flushMicrotasks();

        expect(game.getActivePlayerHandIndex()).toBe(1);
        expect(sink.steps).toHaveLength(1);
        expect(sink.steps[0].type).toBe("renderCards");
        expect(game.getPlayerHands()[1].cards).toHaveLength(1);

        // Resolve rearrange for hand 1 -> triggers 2nd card deal to hand 1
        sink.resolveNext();
        await flushMicrotasks();

        expect(sink.steps).toHaveLength(1);
        expect(sink.steps[0].type).toBe("cardDealt");
        expect(sink.steps[0].description).toBe("player-1[1]=3(up)");
        expect(game.getPlayerHands()[1].cards).toHaveLength(2);

        // Resolve hand 1's deal animation -> standPromise resolves and hand 1 (8 + 3 = 11) is ready for play
        sink.resolveNext();
        await standPromise;

        expect(game.getGameState()).toBe(GameState.PlayerTurn);
        expect(game.getActivePlayerHandIndex()).toBe(1);
    });

    it("awaits async flip callbacks registered on HandManager when Card.flip() is called", async () => {
        const handManager = new HandManager(1);
        const card = new Card(Suit.Spades, Rank.Ace);
        card.setFaceUp(false);
        handManager.registerFlipCallback(card);

        let resolveFlipVisual!: () => void;
        let flipCompleted = false;

        handManager.addCardFlipCallback(
            "testFlipListener",
            () =>
                new Promise<void>((resolve) => {
                    resolveFlipVisual = resolve;
                }),
        );

        const flipPromise = card.flip().then(() => {
            flipCompleted = true;
        });

        expect(card.isFaceUp()).toBe(true);
        await flushMicrotasks();
        expect(flipCompleted).toBe(false);

        resolveFlipVisual();
        await flipPromise;
        expect(flipCompleted).toBe(true);
    });
});
