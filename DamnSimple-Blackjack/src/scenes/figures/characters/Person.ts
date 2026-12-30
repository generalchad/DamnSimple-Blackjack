import { FaceLook, paintFace } from "./Face";
import type { Character } from "./Character";
import { addHair, HairStyle } from "./HairModel";
import { addHead, HeadShape } from "./HeadModel";
import { ModelMesh } from "./ModelMesh";
import { addSuit, BodyShape } from "./SuitModel";
import { FACE, HAIR, paintHair, paintSkin, paintSuit, SKIN, SUIT, SuitLook } from "./Wardrobe";
import type { Point } from "../Space";

/** Everything that makes one character differ from another. */
export interface Person extends Pick<Character, "id" | "height"> {
    /** How much farther from the middle a broad body holds its arms, in metres. */
    readonly girth?: number;
    readonly body: BodyShape;
    readonly head: HeadShape;
    readonly face: FaceLook;
    readonly hair: {
        readonly style: HairStyle;
        readonly base: string;
        readonly locks: readonly string[];
        readonly isCurly?: boolean;
    };
    readonly clothes: SuitLook;
    /** Adds what they wear besides. Returns where smoke rises, if it does. */
    readonly accessories?: (mesh: ModelMesh, head: HeadShape, body: BodyShape) => Point | void;
}

export function createCharacter(person: Person): Character {
    const { id, height, girth = 0, body, head, face, hair, clothes, accessories } = person;
    return {
        id,
        height,
        girth,
        skin: face.skin,
        build: () => {
            const mesh = new ModelMesh();
            addSuit(mesh, body, SUIT);
            addHead(mesh, head, FACE, SKIN);
            addHair(mesh, head, hair.style, HAIR);
            const smoke = accessories?.(mesh, head, body) ?? null;
            return { data: mesh.build(), smoke };
        },
        paint: (ctx) => {
            paintFace(ctx, FACE, face);
            paintSkin(ctx, face, face.stubble);
            paintHair(ctx, hair.locks, hair.base, hair.isCurly ?? false);
            paintSuit(ctx, body, clothes);
        },
    };
}
