import { MapSession } from "../casino/editor/MapSession";
import { CHOOSE, MapTool, useTool } from "../casino/editor/MapTools";
import { Snap } from "../casino/editor/PartMoves";
import { FloorPoint } from "../casino/floor/FloorGeometry";

/** The tool in hand, which works the same in both views. */
export class ToolBox {
    private inHand: MapTool = CHOOSE;

    /**
     * @param onChange Called when another tool is taken up.
     * @param onRefuse Called with the reason if a tool cannot be used somewhere.
     */
    constructor(
        private readonly session: MapSession,
        private readonly onChange: () => void,
        private readonly onRefuse: (reason: string) => void,
    ) {}

    public get tool(): MapTool {
        return this.inHand;
    }

    public get isChoosing(): boolean {
        return this.inHand.kind === "choose";
    }

    public take(tool: MapTool): void {
        this.session.tryOut(null);
        this.inHand = tool;
        this.onChange();
    }

    /** Shows what the tool would make, while the pointer is still down. */
    public preview(from: FloorPoint, to: FloorPoint, snap: Snap): void {
        this.session.tryOut(null);
        const { edit } = useTool(this.session.map, this.inHand, from, to, snap);
        if (edit !== null) {
            this.session.tryOut(edit.map);
        }
    }

    public use(from: FloorPoint, to: FloorPoint, snap: Snap): void {
        this.session.tryOut(null);
        const { label, edit, refusal } = useTool(this.session.map, this.inHand, from, to, snap);
        if (this.session.apply(label, edit)) {
            this.take(CHOOSE);
        } else {
            this.onRefuse(refusal);
        }
    }
}
