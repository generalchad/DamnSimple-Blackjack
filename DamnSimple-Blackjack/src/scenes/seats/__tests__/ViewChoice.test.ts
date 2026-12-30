import { KeyValueStorage } from "../../../core/storage/KeyValueStorage";
import { ViewChoice } from "../ViewChoice";

function pageStorage(): KeyValueStorage {
    const saved = new Map<string, string>();
    return new KeyValueStorage("test_", () => ({
        getItem: (key) => saved.get(key) ?? null,
        setItem: (key, value) => void saved.set(key, value),
        removeItem: (key) => void saved.delete(key),
    }));
}

const DESKTOP = () => ({ width: 1440, height: 810 });
const PHONE = () => ({ width: 844, height: 390 });

it("starts from above on a phone and with the player's own eyes on a desktop", () => {
    expect(new ViewChoice(DESKTOP, pageStorage()).isAbove).toBe(false);
    expect(new ViewChoice(PHONE, pageStorage()).isAbove).toBe(true);
});

it("remembers what the player chose", () => {
    const storage = pageStorage();
    new ViewChoice(PHONE, storage).change();
    expect(new ViewChoice(PHONE, storage).isAbove).toBe(false);
    new ViewChoice(DESKTOP, storage).change();
    expect(new ViewChoice(DESKTOP, storage).isAbove).toBe(true);
});
