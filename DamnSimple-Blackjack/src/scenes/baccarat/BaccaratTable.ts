import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { STATION_KINDS } from "../../casino/floor/StationKinds";
import type { Coup, Side, Winner } from "../../games/baccarat/rules/Coup";
import { totalOf } from "../../games/baccarat/rules/Coup";
import { DeckVisual } from "../components/DeckVisual";
import { deckStackHeight } from "../components/DeckStack";
import { FeltBets, FeltBetsHandlers } from "../components/FeltBets";
import { laySign, Paint, paintMessage } from "../components/FeltPrint";
import { createTableLights } from "../components/TableLights";
import { FloorKit, toScene } from "../floor/FloorKit";
import { buildRoundEndedTable, createTableMaterials, FELT_HEIGHT, FELT_LOOK } from "../floor/RoundEndedTable";
import { createStationLight } from "../floor/StationLight";
import { BaccaratCards } from "./BaccaratCards";
import { layFeltPrint, paintBeads, paintTotal } from "./BaccaratFelt";
import { BACCARAT_ZONES, BEAD_PLATE, MESSAGE, SHOE, TOTALS } from "./BaccaratLayout";

const SIDES: readonly Side[] = ["player", "banker"];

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
        this.paintBeads = laySign(kit, "baccaratBeads", BEAD_PLATE).repaint;
        this.paintMessage = laySign(kit, "baccaratMessage", MESSAGE).repaint;
        this.paintTotals = {
            player: laySign(kit, "baccaratPlayerTotal", TOTALS.player).repaint,
            banker: laySign(kit, "baccaratBankerTotal", TOTALS.banker).repaint,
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
