/** Every fake material and texture made, so a test can count what is alive. */
const created: { name: string; disposed: boolean }[] = [];

/** One set of fakes. Each Babylon file the code imports gets the same function. */
function mockBabylon(): object {
    class Tracked {
        public disposed = false;
        constructor(public name: string) {
            created.push(this);
        }
        public dispose(): void {
            this.disposed = true;
        }
    }
    class DynamicTexture extends Tracked {
        public getContext(): unknown {
            return { drawImage: () => undefined };
        }
        public update(): void {}
    }
    class StandardMaterial extends Tracked {
        public diffuseTexture: Tracked | null = null;
        public override dispose(_forceDisposeEffect?: boolean, forceDisposeTextures?: boolean): void {
            super.dispose();
            if (forceDisposeTextures) {
                this.diffuseTexture?.dispose();
            }
        }
    }
    class Color3 {
        public static White(): Color3 {
            return new Color3();
        }
    }
    return { DynamicTexture, StandardMaterial, Color3, Material: { MATERIAL_ALPHABLEND: 2 } };
}
jest.mock("@babylonjs/core/Materials/material", mockBabylon);
jest.mock("@babylonjs/core/Materials/standardMaterial", mockBabylon);
jest.mock("@babylonjs/core/Materials/Textures/dynamicTexture", mockBabylon);
jest.mock("@babylonjs/core/Maths/math.color", mockBabylon);

import { Scene } from "@babylonjs/core/scene";
import { Card, Rank, Suit } from "../../../game/Card";
import { CardImageSource } from "../CardImageLoader";
import { CardTextureCache } from "../CardTextureCache";

interface PendingLoad {
    cid: string;
    width: number;
    finish: () => void;
    fail: () => void;
}

/** An image source whose loads finish only when the test says so. */
class ManualImages implements CardImageSource {
    public readonly loads: PendingLoad[] = [];
    public disposed = false;

    public load(cid: string, width: number): Promise<CanvasImageSource> {
        return new Promise((resolve, reject) => {
            this.loads.push({
                cid,
                width,
                finish: () => resolve({} as CanvasImageSource),
                fail: () => reject(new Error("no picture")),
            });
        });
    }

    public dispose(): void {
        this.disposed = true;
    }
}

const aliveNames = (): string[] => created.filter((thing) => !thing.disposed).map((thing) => thing.name);

describe("CardTextureCache", () => {
    const ace = () => new Card(Suit.Spades, Rank.Ace);
    const king = () => new Card(Suit.Hearts, Rank.King);
    let images: ManualImages;
    let cache: CardTextureCache;

    beforeEach(() => {
        created.length = 0;
        images = new ManualImages();
        cache = new CardTextureCache({} as Scene, images);
        cache.setQualityLevel("Low");
    });

    it("loads a face once when copies of a card are dealt together, and gives both the finished material", async () => {
        const first = cache.getCardFaceMaterial(ace());
        const second = cache.getCardFaceMaterial(ace());
        expect(images.loads).toHaveLength(1);

        images.loads[0].finish();

        const material = await first;
        expect(material).not.toBeNull();
        expect(await second).toBe(material);
        expect(aliveNames()).toHaveLength(2);
    });

    it("keeps a finished face for later rounds", async () => {
        const request = cache.getCardFaceMaterial(ace());
        images.loads[0].finish();
        const material = await request;

        expect(await cache.getCardFaceMaterial(ace())).toBe(material);
        expect(images.loads).toHaveLength(1);
    });

    it("makes nothing when a load finishes after disposal, and loads nothing more", async () => {
        const request = cache.getCardFaceMaterial(ace());
        cache.dispose();
        images.loads[0].finish();

        expect(await request).toBeNull();
        expect(await cache.getCardFaceMaterial(king())).toBeNull();
        expect(images.loads).toHaveLength(1);
        expect(images.disposed).toBe(true);
        expect(created).toHaveLength(0);
    });

    it("stays quiet when a load fails after disposal", async () => {
        const request = cache.getCardFaceMaterial(ace());
        cache.dispose();
        images.loads[0].fail();

        expect(await request).toBeNull();
    });

    it("drops a load the quality change overtook without disturbing the new one", async () => {
        const old = cache.getCardFaceMaterial(ace());
        cache.setQualityLevel("High");
        const current = cache.getCardFaceMaterial(ace());
        expect(images.loads.map((load) => load.width)).toEqual([256, 1024]);

        images.loads[0].finish();
        expect(await old).toBeNull();
        const alsoCurrent = cache.getCardFaceMaterial(ace());
        expect(images.loads).toHaveLength(2);

        images.loads[1].finish();
        expect(await alsoCurrent).toBe(await current);
        expect(aliveNames().every((name) => name.endsWith("_1024"))).toBe(true);
    });

    it("disposes every face and its texture when the quality changes, but not when it stays the same", async () => {
        const requests = [cache.getCardFaceMaterial(ace()), cache.getCardFaceMaterial(king())];
        images.loads.forEach((load) => load.finish());
        await Promise.all(requests);
        expect(aliveNames()).toHaveLength(4);

        cache.setQualityLevel("Low");
        expect(aliveNames()).toHaveLength(4);

        cache.setQualityLevel("Medium");
        expect(aliveNames()).toHaveLength(0);
        expect([...cache.getFaceMaterials()]).toHaveLength(0);
    });

    it("tries again after a face fails to load", async () => {
        const failed = cache.getCardFaceMaterial(ace());
        images.loads[0].fail();
        await expect(failed).rejects.toThrow("no picture");

        const retry = cache.getCardFaceMaterial(ace());
        images.loads[1].finish();
        expect(await retry).not.toBeNull();
    });
});
