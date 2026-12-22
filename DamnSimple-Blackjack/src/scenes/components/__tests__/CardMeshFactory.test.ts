/** One set of fakes. Each Babylon file the code imports gets the same function. */
function mockBabylon(): object {
    class FakeMesh {
        public subMeshes: unknown[] = [];
        public material: unknown = null;
        private disposed = false;
        constructor(public name: string) {}
        public getTotalVertices(): number {
            return 24;
        }
        public isDisposed(): boolean {
            return this.disposed;
        }
        public dispose(): void {
            this.disposed = true;
        }
        public getChildMeshes(): unknown[] {
            return [];
        }
    }
    class FakeMaterial {
        constructor(public name: string) {}
        public dispose = jest.fn();
    }
    class MultiMaterial extends FakeMaterial {
        public subMaterials: unknown[] = [];
    }
    class SubMesh {
        constructor(
            public materialIndex: number,
            _verticesStart: number,
            _verticesCount: number,
            public indexStart: number,
            _indexCount: number,
            mesh: FakeMesh,
        ) {
            mesh.subMeshes.push(this);
        }
    }
    class Color3 {
        constructor(
            public r = 0,
            public g = 0,
            public b = 0,
        ) {}
        public static White(): Color3 {
            return new Color3(1, 1, 1);
        }
    }
    class Vector4 {
        constructor(
            public x = 0,
            public y = 0,
            public z = 0,
            public w = 0,
        ) {}
    }
    return {
        Mesh: FakeMesh,
        StandardMaterial: FakeMaterial,
        MultiMaterial,
        SubMesh,
        Color3,
        Vector4,
        Material: { MATERIAL_ALPHABLEND: 2 },
        MeshBuilder: { CreateBox: (name: string) => new FakeMesh(name) },
    };
}
jest.mock("@babylonjs/core/Materials/material", mockBabylon);
jest.mock("@babylonjs/core/Materials/multiMaterial", mockBabylon);
jest.mock("@babylonjs/core/Materials/standardMaterial", mockBabylon);
jest.mock("@babylonjs/core/Maths/math.color", mockBabylon);
jest.mock("@babylonjs/core/Maths/math.vector", mockBabylon);
jest.mock("@babylonjs/core/Meshes/mesh", mockBabylon);
jest.mock("@babylonjs/core/Meshes/meshBuilder", mockBabylon);
jest.mock("@babylonjs/core/Meshes/subMesh", mockBabylon);
jest.mock("../CardBackTexture", () => ({ createCardBackTexture: () => ({}) }));
jest.mock("../CardTextureCache", () => ({ CardTextureCache: class {} }));

import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Card, Rank, Suit } from "../../../game/Card";
import { CardMeshFactory } from "../CardMeshFactory";
import { CardTextureCache } from "../CardTextureCache";

// Slot indexes mirror the factory's MATIDX_FACE, MATIDX_BACK, and MATIDX_SIDE constants.
const FACE = 0;
const BACK = 1;
const SIDE = 2;

const faceMaterial = { name: "face" } as unknown as StandardMaterial;

function createFactory(): {
    factory: CardMeshFactory;
    table: TransformNode;
    getCardFaceMaterial: jest.Mock<Promise<StandardMaterial | null>, [Card]>;
} {
    const scene = { stopAnimation: () => undefined };
    const table = { getScene: () => scene } as unknown as TransformNode;
    const getCardFaceMaterial = jest.fn(async (_card: Card): Promise<StandardMaterial | null> => faceMaterial);
    const textureCache = { getCardFaceMaterial } as unknown as CardTextureCache;
    return { factory: new CardMeshFactory(table, textureCache), table, getCardFaceMaterial };
}

function subMaterial(mesh: Mesh, slot: number): unknown {
    return (mesh.material as MultiMaterial).subMaterials[slot];
}

describe("CardMeshFactory", () => {
    it("hangs every card from its table, so the cards go where the table goes", () => {
        const { factory, table } = createFactory();
        expect(factory.createCardMesh(new Card(Suit.Hearts, Rank.Ace)).parent).toBe(table);
        expect(factory.createHiddenCardMesh("opaque").parent).toBe(table);
    });

    it("builds a hidden mesh with the back on both faces and no face texture load", () => {
        const { factory, getCardFaceMaterial } = createFactory();

        const mesh = factory.createHiddenCardMesh("c-12");

        expect(mesh.name).toBe("card_c-12");
        expect((mesh.material as MultiMaterial).name).toBe("multiMat_c-12");
        expect(subMaterial(mesh, FACE)).toBe(factory.getCardBackMaterial());
        expect(subMaterial(mesh, BACK)).toBe(factory.getCardBackMaterial());
        expect(subMaterial(mesh, SIDE)).toBe(factory.getCardSideMaterial());
        expect(mesh.subMeshes.map((subMesh) => subMesh.materialIndex)).toEqual([BACK, FACE, SIDE, SIDE, SIDE, SIDE]);
        expect(getCardFaceMaterial).not.toHaveBeenCalled();
    });

    it("puts no suit or rank text in hidden mesh names", () => {
        const { factory } = createFactory();

        for (const suit of Object.values(Suit)) {
            const mesh = factory.createHiddenCardMesh("c-x");
            expect(mesh.name).not.toContain(suit);
            expect((mesh.material as MultiMaterial).name).not.toContain(suit);
        }
        for (const rank of Object.values(Rank)) {
            const mesh = factory.createHiddenCardMesh("c-x");
            expect(mesh.name).not.toContain(rank);
            expect((mesh.material as MultiMaterial).name).not.toContain(rank);
        }
    });

    it("applies the revealed face while keeping the back and sides", async () => {
        const { factory, getCardFaceMaterial } = createFactory();
        const mesh = factory.createHiddenCardMesh("c-12");
        const back = factory.getCardBackMaterial();
        const side = factory.getCardSideMaterial();

        await factory.applyRevealedFaceToMesh(mesh, Suit.Spades, Rank.King);

        expect(getCardFaceMaterial).toHaveBeenCalledTimes(1);
        const card = getCardFaceMaterial.mock.calls[0][0];
        expect(card.getSuit()).toBe(Suit.Spades);
        expect(card.getRank()).toBe(Rank.King);
        expect(subMaterial(mesh, FACE)).toBe(faceMaterial);
        expect(subMaterial(mesh, BACK)).toBe(back);
        expect(subMaterial(mesh, SIDE)).toBe(side);
    });

    it("does not apply a face to a mesh disposed before the face resolves", async () => {
        const { factory, getCardFaceMaterial } = createFactory();
        let resolveFace: (material: StandardMaterial) => void = () => undefined;
        getCardFaceMaterial.mockImplementation(
            () =>
                new Promise<StandardMaterial>((resolve) => {
                    resolveFace = resolve;
                }),
        );
        const mesh = factory.createHiddenCardMesh("c-12");
        const back = factory.getCardBackMaterial();

        const reveal = factory.applyRevealedFaceToMesh(mesh, Suit.Spades, Rank.King);
        mesh.dispose();
        resolveFace(faceMaterial);
        await reveal;

        expect(subMaterial(mesh, FACE)).toBe(back);
    });

    it("leaves a mesh as it is when the cache dropped the load", async () => {
        const { factory, getCardFaceMaterial } = createFactory();
        getCardFaceMaterial.mockResolvedValue(null);
        const mesh = factory.createHiddenCardMesh("c-12");

        await factory.applyRevealedFaceToMesh(mesh, Suit.Spades, Rank.King);

        expect(subMaterial(mesh, FACE)).toBe(factory.getCardBackMaterial());
    });

    it("owns its back material, and disposes the back's texture with it", () => {
        const { factory } = createFactory();
        const { factory: preview } = createFactory();
        const back = factory.getCardBackMaterial();
        const previewBack = preview.getCardBackMaterial();

        preview.disposeSharedMaterials();

        expect(previewBack.dispose).toHaveBeenCalledWith(false, true);
        expect(back.dispose).not.toHaveBeenCalled();
        expect(preview.getCardBackMaterial()).not.toBe(previewBack);
    });

    it("keeps the solo card mesh unchanged", () => {
        const { factory } = createFactory();
        const card = new Card(Suit.Hearts, Rank.Ace);
        const uniqueId = card.getUniqueId();

        const mesh = factory.createCardMesh(card);
        expect(mesh.name).toBe(`card_${uniqueId}`);
        expect((mesh.material as MultiMaterial).name).toBe(`multiMat_${uniqueId}`);
        expect(subMaterial(mesh, FACE)).toBeNull();
        expect(mesh.subMeshes.map((subMesh) => subMesh.materialIndex)).toEqual([BACK, FACE, SIDE, SIDE, SIDE, SIDE]);

        const customMesh = factory.createCardMesh(card, "customMat");
        expect((customMesh.material as MultiMaterial).name).toBe("customMat");
    });

    it("shares the back material between hidden meshes", () => {
        const { factory } = createFactory();

        const first = factory.createHiddenCardMesh("c-12");
        const second = factory.createHiddenCardMesh("c-13");

        expect(subMaterial(first, BACK)).toBe(factory.getCardBackMaterial());
        expect(subMaterial(second, BACK)).toBe(factory.getCardBackMaterial());
        expect(subMaterial(first, BACK)).toBe(subMaterial(second, BACK));
    });
});
