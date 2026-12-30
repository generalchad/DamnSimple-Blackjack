import type { CharacterId } from "../../../casino/cast/Cast";
import type { Point } from "../Space";
import type { ModelData } from "./ModelMesh";
import type { Context } from "./Painting";

export interface CharacterModel {
    readonly data: ModelData;
    /** Where smoke rises from, beside the beginning of the head's bone. */
    readonly smoke: Point | null;
}

export interface Character {
    readonly id: CharacterId;
    /** From the soles to the top of the head, in metres. */
    readonly height: number;
    /** For the hands, which are drawn apart from the rest. */
    readonly skin: string;
    /** How much farther from the middle a broad body holds its arms, in metres. */
    readonly girth: number;
    readonly build: () => CharacterModel;
    readonly paint: (ctx: Context) => void;
}
