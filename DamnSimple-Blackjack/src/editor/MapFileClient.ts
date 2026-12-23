import { MapFile } from "../casino/editor/MapSession";

/** Where `scripts/map-file-server.js` answers, on the dev server only. */
const MAP_FILE_ADDRESS = "editor/map";

export type SaveResult =
    | { readonly kind: "saved"; readonly tag: string }
    /** Someone else changed the file since it was opened. This is what it holds now. */
    | { readonly kind: "changed"; readonly file: MapFile }
    | { readonly kind: "failed"; readonly reason: string };

export async function openMapFile(): Promise<MapFile> {
    const response = await fetch(MAP_FILE_ADDRESS, { cache: "no-store" });
    const answer = await response.json();
    if (!response.ok) {
        throw new Error(answer.error);
    }
    return answer;
}

/** @param tag The file that this text may replace. */
export async function saveMapFile(text: string, tag: string): Promise<SaveResult> {
    try {
        const headers = { "Content-Type": "application/json", "If-Match": tag };
        const response = await fetch(MAP_FILE_ADDRESS, { method: "PUT", headers, body: text });
        const answer = await response.json();
        if (response.ok) {
            return { kind: "saved", tag: answer.tag };
        }
        return response.status === 412
            ? { kind: "changed", file: answer }
            : { kind: "failed", reason: String(answer.error) };
    } catch {
        return { kind: "failed", reason: "The dev server does not answer." };
    }
}
