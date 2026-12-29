type Point = readonly [x: number, y: number];

/**
 * Paints in centimetres from the middle of a board. X runs to the right of the player in front of it, and Y
 * towards them.
 */
export class BoardPen {
    constructor(private readonly ctx: CanvasRenderingContext2D) {}

    /** An oblong round a middle. */
    public oblong(color: string, x: number, y: number, width: number, depth: number): void {
        this.ctx.fillStyle = color;
        this.ctx.fillRect(x - width / 2, y - depth / 2, width, depth);
    }

    public disc(color: string, x: number, y: number, radius: number): void {
        this.ctx.fillStyle = color;
        this.ctx.beginPath();
        this.ctx.arc(x, y, radius, 0, 2 * Math.PI);
        this.ctx.fill();
    }

    /** A round piece with a dark edge, so that it shows on a board of its own colour. */
    public piece(color: string, x: number, y: number, radius: number): void {
        this.disc("#1A120D", x, y, radius);
        this.disc(color, x, y, radius * 0.88);
    }

    public line(color: string, width: number, ...points: readonly Point[]): void {
        this.trace(points);
        this.ctx.strokeStyle = color;
        this.ctx.lineWidth = width;
        this.ctx.stroke();
    }

    public shape(color: string, ...corners: readonly Point[]): void {
        this.trace(corners);
        this.ctx.fillStyle = color;
        this.ctx.fill();
    }

    public text(color: string, size: number, words: string, x: number, y: number): void {
        this.ctx.fillStyle = color;
        this.ctx.font = `${size}px serif`;
        this.ctx.textAlign = "center";
        this.ctx.textBaseline = "middle";
        this.ctx.fillText(words, x, y);
    }

    /** Paints something round a place of its own, turned by an angle in radians. */
    public at(x: number, y: number, turn: number, paint: () => void): void {
        this.ctx.save();
        this.ctx.translate(x, y);
        this.ctx.rotate(turn);
        paint();
        this.ctx.restore();
    }

    private trace(points: readonly Point[]): void {
        this.ctx.beginPath();
        points.forEach(([x, y]) => this.ctx.lineTo(x, y));
    }
}

/** What lies on a table while nobody plays: a board, or a cloth with cards or dice on it. */
export interface BoardArt {
    /** Its size in centimetres. */
    readonly width: number;
    readonly depth: number;
    /** The colour of the table round it. */
    readonly table: string;
    readonly paint: (pen: BoardPen) => void;
}

/** Whole numbers from 0. */
export function upTo(count: number): number[] {
    return Array.from({ length: count }, (_, index) => index);
}

/** The middles of some places in a row, spread evenly round 0. */
export function rowOf(count: number, step: number): number[] {
    return upTo(count).map((index) => (index - (count - 1) / 2) * step);
}
