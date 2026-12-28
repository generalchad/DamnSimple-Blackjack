import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { STATION_KINDS } from "../../casino/floor/StationKinds";
import type { DieFace } from "../../core/dice/Dice";
import type { Point } from "../../games/craps/rules/CrapsBets";
import type { CrapsRules } from "../../games/craps/rules/CrapsRules";
import { FeltBets, FeltBetsHandlers } from "../components/FeltBets";
import { FeltPrint, laySign, Paint, paintMessage } from "../components/FeltPrint";
import { createTableLights } from "../components/TableLights";
import { FloorKit, toScene } from "../floor/FloorKit";
import { buildRoundEndedTable, createTableMaterials, FELT_HEIGHT, FELT_LOOK } from "../floor/RoundEndedTable";
import { createStationLight } from "../floor/StationLight";
import { CrapsDice } from "./CrapsDice";
import { buildDiceWall, layCrapsPrint, paintCrapsPrint, paintPuck } from "./CrapsFelt";
import type { TableMate } from "../../ui/TableCompany";
import { paintSeats } from "../components/FeltSeats";
import { CRAPS_ZONES, MESSAGE, puckPlace, SEATS } from "./CrapsLayout";

/** The Craps table a player stands at, with its dice, bets, puck and signs. */
export class CrapsTable {
    public readonly dice: CrapsDice;
    public readonly bets: FeltBets;
    /** Where the middle of the felt is. Dice and bets hang from it. */
    public readonly felt: TransformNode;
    private readonly print: FeltPrint;
    private readonly paintMessage: (paint: Paint) => void;
    private readonly puck: FeltPrint;
    private readonly paintSeats: (paint: Paint) => void;
    private shownSeats = "";

    /**
     * @param kit A kit whose root stands on the floor under the table, with the player on its +Z side.
     * @param faces What the dice show before the first throw.
     */
    constructor(kit: FloorKit, rules: CrapsRules, faces: readonly [DieFace, DieFace], handlers: FeltBetsHandlers) {
        const { model, space } = STATION_KINDS.craps;
        if (model.type !== "round-ended-table" || space.shape !== "table") {
            throw new Error("Craps is played at a table with rounded ends.");
        }
        const materials = createTableMaterials(kit);
        const meshes = buildRoundEndedTable(
            kit,
            { reach: (space.length - space.depth) / 2, radius: space.depth / 2 },
            materials,
            kit.material("crapsFelt", { color: model.felt, ...FELT_LOOK }),
        );
        this.print = layCrapsPrint(kit, rules);
        createStationLight(kit, "crapsLight").includedOnlyMeshes = [
            ...meshes,
            ...buildDiceWall(kit, materials.brass),
            this.print.mesh,
        ];

        this.felt = kit.hang(new TransformNode("crapsFelt", kit.scene));
        this.felt.position.y = toScene(FELT_HEIGHT);
        const { ambient, lamp } = createTableLights(this.felt);
        kit.own(ambient);
        kit.own(lamp);

        this.bets = kit.own(new FeltBets(this.felt, CRAPS_ZONES, handlers));
        this.dice = kit.own(new CrapsDice(this.felt, faces));
        this.paintMessage = laySign(kit, "crapsMessage", MESSAGE).repaint;
        this.puck = laySign(kit, "crapsPuck", puckPlace(null));
        this.paintSeats = laySign(kit, "crapsSeats", SEATS).repaint;
    }

    /** Prints what the bets pay under these rules. */
    public showRules(rules: CrapsRules): void {
        this.print.repaint((ctx) => paintCrapsPrint(ctx, rules));
    }

    public showPoint(point: Point): void {
        const { x, z } = puckPlace(point);
        this.puck.mesh.position.x = x;
        this.puck.mesh.position.z = z;
        this.puck.repaint((ctx, width) => paintPuck(ctx, width, point));
    }

    /** Shows who is at the table, which seats are ready and who has the dice. */
    public showSeats(mates: readonly TableMate[]): void {
        const seats = JSON.stringify(mates);
        if (seats !== this.shownSeats) {
            this.shownSeats = seats;
            this.paintSeats((ctx, width, height) => paintSeats(ctx, width, height, mates));
        }
    }

    public showMessage(text: string, isWin: boolean): void {
        this.paintMessage((ctx, width, height) => paintMessage(ctx, width, height, text, isWin));
    }
}
