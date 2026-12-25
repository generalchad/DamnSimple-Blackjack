import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Constants, QualityLevel } from "../../Constants";
import { Card } from "../../game/Card";
import { readCard } from "../../games/baccarat/rules/CardCodes";
import { Coup, dealOrder, Side } from "../../games/baccarat/rules/Coup";
import { Logger } from "../../utils/Logger";
import { cardDrawOrder, MOVING_CARD_DRAW_ORDER } from "../components/CardDrawOrder";
import { CardMeshFactory } from "../components/CardMeshFactory";
import { CardTextureCache } from "../components/CardTextureCache";
import { sampleDealMotion } from "../components/DealMotion";
import { cardPlace, SHOE } from "./BaccaratLayout";
import { CardProgress, planCoup, progressAt } from "./CoupMotion";

/** High enough for a card to turn over without cutting into the felt. */
const TURN_HEIGHT = Constants.CARD_HEIGHT / 2 + 0.1;

interface DealtCard {
    readonly side: Side;
    readonly mesh: Mesh;
    readonly card: Card;
    readonly from: Vector3;
    readonly to: Vector3;
    readonly isSideways: boolean;
    readonly order: number;
}

/** The cards of one coup. They lie wherever they are at some moment of the deal, so it can run at any speed. */
export class BaccaratCards {
    private readonly textures: CardTextureCache;
    private readonly factory: CardMeshFactory;
    private cards: readonly DealtCard[] = [];
    private plan = planCoup(0);
    private seconds = 0;

    /** @param shoeHeight How high the next card lies on the shoe. */
    constructor(
        root: TransformNode,
        private readonly shoeHeight: () => number,
    ) {
        this.textures = new CardTextureCache(root.getScene());
        this.factory = new CardMeshFactory(root, this.textures);
    }

    /** How long the coup on the table takes to deal, in seconds. */
    public get duration(): number {
        return this.plan.duration;
    }

    /** Puts a coup's cards on the shoe, in place of any on the table. */
    public start(coup: Coup): void {
        this.clear();
        const from = new Vector3(SHOE.x, this.shoeHeight(), SHOE.z);
        const counts = { player: 0, banker: 0 };
        this.cards = dealOrder(coup).map(({ side, card: code }, order) => {
            const { rank, suit } = readCard(code);
            const card = new Card(suit, rank);
            const mesh = this.factory.createCardMesh(card);
            mesh.isPickable = false;
            const { x, z, isSideways } = cardPlace(side, counts[side]++);
            return { side, mesh, card, from, to: new Vector3(x, Constants.CARD_Y_POS, z), isSideways, order };
        });
        this.plan = planCoup(this.cards.length);
        this.cards.forEach((card) => void this.paintFace(card));
        this.showAt(0);
    }

    private async paintFace({ mesh, card }: DealtCard): Promise<void> {
        try {
            await this.factory.applyCardFace(card, mesh);
        } catch (error) {
            Logger.error(`[BaccaratCards] Could not draw ${card.toString()}:`, error);
            const plain = this.factory.getOrCreateErrorMaterial("cardFaceError", Color3.White(), Color3.Gray());
            this.factory.setCardFaceMaterial(mesh, plain);
        }
    }

    /** Lays every card where it is some seconds into the deal. */
    public showAt(seconds: number): void {
        this.seconds = seconds;
        this.cards.forEach((card, index) => pose(card, progressAt(this.plan.cards[index], seconds)));
    }

    /** How many of a hand's cards can be read by now. */
    public readable(side: Side): number {
        return this.cards.filter(
            (card, index) => card.side === side && progressAt(this.plan.cards[index], this.seconds).turned >= 0.5,
        ).length;
    }

    public setQualityLevel(level: QualityLevel): void {
        this.textures.setQualityLevel(level);
        this.cards.forEach((card) => void this.paintFace(card));
    }

    public clear(): void {
        this.cards.forEach(({ mesh }) => this.factory.disposeCardMesh(mesh));
        this.cards = [];
    }

    public dispose(): void {
        this.clear();
        this.factory.disposeSharedMaterials();
        this.textures.dispose();
    }
}

function pose({ mesh, from, to, isSideways, order }: DealtCard, { dealt, turned }: CardProgress): void {
    const { travel, lift, yaw } = sampleDealMotion(dealt);
    const turnLift = TURN_HEIGHT * Math.sin(Math.PI * turned);
    Vector3.LerpToRef(from, to, travel, mesh.position);
    mesh.position.y += lift + turnLift;
    // Flat and face down is a quarter turn back about the card's width, and face up a quarter turn forward.
    const tilt = Quaternion.RotationAxis(Vector3.RightReadOnly, Math.PI * (turned - 0.5));
    const swing = Quaternion.RotationAxis(Vector3.UpReadOnly, yaw + (isSideways ? (travel * Math.PI) / 2 : 0));
    mesh.rotationQuaternion = swing.multiply(tilt);
    const isMoving = (dealt > 0 && dealt < 1) || (turned > 0 && turned < 1);
    mesh.alphaIndex = isMoving ? MOVING_CARD_DRAW_ORDER : cardDrawOrder(order);
    // Until it leaves, the shoe itself shows the card on top.
    mesh.setEnabled(dealt > 0);
}
