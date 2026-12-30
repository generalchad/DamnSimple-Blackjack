import { Skeleton } from "@babylonjs/core/Bones/skeleton";
import { Bone } from "@babylonjs/core/Bones/bone";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Matrix } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { SCENE_UNITS_PER_METRE } from "../../../casino/floor/StationPlacement";
import type { FloorKit } from "../../floor/FloorKit";
import type { BodyFrame } from "../Skeleton";
import type { Point } from "../Space";
import { besideBone, placeBones, writeBones } from "./BoneFrames";
import { BONES } from "./CharacterBones";
import type { Character, CharacterModel } from "./Characters";
import { PICTURE_SIZE } from "./ModelMesh";

export interface WornBody {
    readonly character: Character;
    readonly frame: BodyFrame;
    readonly isSeenFromInside: boolean;
}

const NUMBERS_PER_BONE = 16;
const LOOK = { glow: 0.42, shine: 0.05 };
/** Models hold nothing of a scene, so every scene shares them. */
const models = new Map<string, CharacterModel>();

function modelOf({ id, build }: Character): CharacterModel {
    const model = models.get(id) ?? build();
    models.set(id, model);
    return model;
}

/** One body of a character that somebody can wear. */
interface Body {
    readonly mesh: Mesh;
    readonly bones: readonly Bone[];
}

/** The bodies of characters, bent round the bones of figures. */
export class CharacterBodies {
    /** Every body of each character so far. They are used again in the next frame. */
    private readonly bodies = new Map<string, Body[]>();
    private readonly shapes = new Map<string, { readonly mesh: Mesh; readonly material: StandardMaterial }>();
    private readonly places = new Float32Array(BONES.length * NUMBERS_PER_BONE);
    private readonly place = new Matrix();

    /** @param onNewMesh Told about each mesh when it is first needed, such as to have a light shine on it. */
    constructor(
        private readonly kit: FloorKit,
        private readonly onNewMesh: (mesh: Mesh) => void,
    ) {}

    /** Draws these bodies, and no others. Returns where smoke rises. */
    public draw(worn: readonly WornBody[]): readonly Point[] {
        const used = new Map<string, number>();
        const smoke: Point[] = [];
        for (const { character, frame, isSeenFromInside } of worn) {
            const number = used.get(character.id) ?? 0;
            used.set(character.id, number + 1);
            const { mesh, bones } = this.bodyOf(character, number);
            const places = placeBones(frame, isSeenFromInside);
            writeBones(places, SCENE_UNITS_PER_METRE, this.places);
            bones.forEach((bone, index) => {
                Matrix.FromArrayToRef(this.places, index * NUMBERS_PER_BONE, this.place);
                // The model's own pose stays the one that it bends from.
                bone.updateMatrix(this.place, false);
            });
            mesh.setEnabled(true);
            const ember = modelOf(character).smoke;
            if (ember !== null && !isSeenFromInside) {
                smoke.push(besideBone(places.head, ember));
            }
        }
        for (const [id, bodies] of this.bodies) {
            bodies.slice(used.get(id) ?? 0).forEach(({ mesh }) => mesh.setEnabled(false));
        }
        return smoke;
    }

    private bodyOf(character: Character, number: number): Body {
        const known = this.bodies.get(character.id) ?? [];
        this.bodies.set(character.id, known);
        const body = known[number] ?? this.createBody(character, number);
        known[number] = body;
        return body;
    }

    private createBody(character: Character, number: number): Body {
        const { kit } = this;
        const { mesh: shape, material } = this.shapes.get(character.id) ?? this.createShape(character);
        const name = `character-${character.id}-${number}`;
        const mesh = number === 0 ? shape : kit.place(shape.clone(name), material);
        const skeleton = kit.own(new Skeleton(name, name, kit.scene));
        const bones = BONES.map((bone) => new Bone(bone, skeleton, null, Matrix.Identity()));
        mesh.skeleton = skeleton;
        // The body is wherever its bones are, far from where the mesh itself is.
        mesh.alwaysSelectAsActiveMesh = true;
        this.onNewMesh(mesh);
        return { mesh, bones };
    }

    private createShape(character: Character): { readonly mesh: Mesh; readonly material: StandardMaterial } {
        const { kit } = this;
        const { data } = modelOf(character);
        const mesh = new Mesh(`character-${character.id}`, kit.scene);
        const shape = new VertexData();
        shape.positions = [...data.positions];
        shape.normals = [...data.normals];
        shape.uvs = [...data.uvs];
        shape.indices = [...data.indices];
        shape.matricesIndices = [...data.boneIndices];
        shape.matricesWeights = [...data.boneShares];
        shape.applyToMesh(mesh);
        const picture = kit.painted(`character-${character.id}`, () => {
            // Its pixels show from near by, and it does not flicker from far away.
            const texture = new DynamicTexture(
                character.id,
                PICTURE_SIZE,
                kit.scene,
                true,
                Texture.NEAREST_LINEAR_MIPLINEAR,
            );
            // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
            character.paint(texture.getContext() as unknown as CanvasRenderingContext2D);
            texture.update();
            return texture;
        });
        const material = kit.material(`character-${character.id}`, { texture: picture, ...LOOK });
        kit.place(mesh, material);
        const made = { mesh, material };
        this.shapes.set(character.id, made);
        return made;
    }
}
