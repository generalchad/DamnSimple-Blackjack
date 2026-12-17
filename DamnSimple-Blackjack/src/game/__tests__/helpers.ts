import { Card } from "../Card";
import { AnimationSink } from "../animation";

export class MemoryStorage implements Storage {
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

export interface PendingStep {
    type: "cardDealt" | "renderCards" | "flipCard";
    description: string;
    resolve: () => void;
}

export class ControllableAnimationSink implements AnimationSink {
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
