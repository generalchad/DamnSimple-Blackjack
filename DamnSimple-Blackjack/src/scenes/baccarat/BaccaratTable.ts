import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { STATION_KINDS } from "../../casino/floor/StationKinds";
import type { Coup, Side, Winner } from "../../games/baccarat/rules/Coup";
import { totalOf } from "../../games/baccarat/rules/Coup";
import { SURFACE_DRAW_ORDER } from "../components/CardDrawOrder";
import { DeckVisual } from "../components/DeckVisual";
import { deckStackHeight } from "../components/DeckStack";
import { FeltBets, FeltBetsHandlers } from "../components/FeltBets";
import { createTableLights } from "../components/TableLights";
import { FloorKit, toScene } from "../floor/FloorKit";
import { buildRoundEndedTable, createTableMaterials, FELT_HEIGHT, FELT_LOOK } from "../floor/RoundEndedTable";
import { createStationLight } from "../floor/StationLight";
import { BaccaratCards } from "./BaccaratCards";
import { layFeltPrint, layPicture, paintBeads, paintMessage, paintTotal, printMaterial } from "./BaccaratFelt";
import { BACCARAT_ZONES, BEAD_PLATE, FeltArea, MESSAGE, SHOE, TOTALS } from "./BaccaratLayout";

const PIXELS_PER_UNIT = 220;
const PICTURE_CLEARANCE = 0.008;
const SIDES: readonly Side[] = ["player", "banker"];

type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

/** The Baccarat table a player sits at, with its shoe, cards, bets, scoreboard and signs. */
export class BaccaratTable {
    public readonly cards: BaccaratCards;
    public readonly bets: FeltBets;
    /** Where the middle of the felt is. Cards and bets hang from it. */
    public readonly felt: TransformNode;
    private readonly paintBeads: (paint: Paint) => void;
    private readonly paintMessage: (paint: Paint) => void;
    private readonly paintTotals: Readonly<Record<Side, (paint: Paint) => void>>;
    private readonly shownTotals: Record<Side, number | null> = { player: null, banker: null };

    /**
     * @param kit A kit whose root stands on the floor under the table, with the dealer on its -Z side.
     * @param cardsLeft How many cards the shoe holds.
     */
    constructor(kit: FloorKit, cardsLeft: () => number, handlers: FeltBetsHandlers) {
        const { model, space } = STATION_KINDS.baccarat;
        if (model.type !== "round-ended-table" || space.shape !== "table") {
            throw new Error("Baccarat is played at a table with rounded ends.");
        }
        const materials = createTableMaterials(kit);
        const felt = kit.material("baccaratFelt", { color: model.felt, ...FELT_LOOK });
        const meshes = buildRoundEndedTable(
            kit,
            { reach: (space.length - space.depth) / 2, radius: space.depth / 2 },
            materials,
            felt,
        );
        createStationLight(kit, "baccaratLight").includedOnlyMeshes = [...meshes, layFeltPrint(kit)];

        this.felt = kit.hang(new TransformNode("baccaratFelt", kit.scene));
        this.felt.position.y = toScene(FELT_HEIGHT);
        const { ambient, lamp } = createTableLights(this.felt);
        kit.own(ambient);
        kit.own(lamp);

        kit.own(new DeckVisual(this.felt, new Vector3(SHOE.x, 0, SHOE.z), cardsLeft));
        this.cards = kit.own(new BaccaratCards(this.felt, () => deckStackHeight(cardsLeft())));
        this.bets = kit.own(new FeltBets(this.felt, BACCARAT_ZONES, handlers));
        this.paintBeads = this.sign(kit, "baccaratBeads", BEAD_PLATE);
        this.paintMessage = this.sign(kit, "baccaratMessage", MESSAGE);
        this.paintTotals = {
            player: this.sign(kit, "baccaratPlayerTotal", TOTALS.player),
            banker: this.sign(kit, "baccaratBankerTotal", TOTALS.banker),
        };
    }

    /** Lays a sign on the felt that can be painted again. */
    private sign(kit: FloorKit, name: string, area: FeltArea): (paint: Paint) => void {
        const [width, height] = [area.width, area.depth].map((units) => Math.round(units * PIXELS_PER_UNIT));
        const texture: DynamicTexture = kit.texture(name, width, height, () => undefined);
        // Over the print, which the scoreboard's lines are part of.
        layPicture(kit, name, area, PICTURE_CLEARANCE, printMaterial(kit, name, texture, 1)).alphaIndex =
            SURFACE_DRAW_ORDER + 1;
        return (paint) => {
            // Babylon types its own narrow canvas interface; the browser hands back the full 2D context.
            paint(texture.getContext() as unknown as CanvasRenderingContext2D, width, height);
            texture.update();
        };
    }

    public showWinners(winners: readonly Winner[]): void {
        this.paintBeads((ctx, width, height) => paintBeads(ctx, width, height, winners));
    }

    public showMessage(text: string, isWin: boolean): void {
        this.paintMessage((ctx, width, height) => paintMessage(ctx, width, height, text, isWin));
    }

    /** Shows each hand's total, counting only the cards that can be read by now. */
    public showTotals(coup: Coup | null): void {
        for (const side of SIDES) {
            const count = coup === null ? 0 : this.cards.readable(side);
            const total = coup === null || count === 0 ? null : totalOf(coup[side].slice(0, count));
            if (total !== this.shownTotals[side]) {
                this.shownTotals[side] = total;
                this.paintTotals[side]((ctx, width) => paintTotal(ctx, width, side, total));
            }
        }
    }
}
