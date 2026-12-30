import { LAMPS } from "../CabinetLayout";
import { LampMood, lampLight } from "../LampShow";

const MOODS: readonly LampMood[] = ["waiting", "turning", "winning"];
const FRAME = 1 / 60;

describe("the lamps of a slot machine", () => {
    it.each(MOODS)("stay between dark and bright while the machine is %s", (mood) => {
        LAMPS.forEach((lamp, index) => {
            for (let seconds = 0; seconds < 12; seconds += 0.13) {
                const light = lampLight(lamp, index, seconds, mood);
                expect(light).toBeGreaterThan(0);
                expect(light).toBeLessThanOrEqual(1);
            }
        });
    });

    // More than three flashes in a second can harm people with photosensitive epilepsy.
    it.each(MOODS)("never flash more than three times in a second while the machine is %s", (mood) => {
        LAMPS.forEach((lamp, index) => {
            const rises: number[] = [];
            let [low, last] = [1, lampLight(lamp, index, 0, mood)];
            for (let frame = 1; frame < 6 / FRAME; frame++) {
                const light = lampLight(lamp, index, frame * FRAME, mood);
                low = Math.min(low, last);
                if (light - low > 0.1) {
                    rises.push(frame * FRAME);
                    low = 1;
                } else if (light < last) {
                    low = light;
                }
                last = light;
                if (light > low + 0.1) {
                    low = light;
                }
            }
            const fresh = rises.filter((at, place) => place === 0 || at - rises[place - 1] > 2.5 * FRAME);
            for (let start = 0; start < 5; start += 0.5) {
                expect(fresh.filter((at) => at >= start && at < start + 1).length).toBeLessThanOrEqual(3);
            }
        });
    });

    it("move while nobody plays, so that a machine looks alive", () => {
        const at = (seconds: number) => LAMPS.map((lamp, index) => lampLight(lamp, index, seconds, "waiting"));
        const [now, later] = [at(1), at(1.5)];
        expect(now.filter((light, index) => Math.abs(light - later[index]) > 0.05).length).toBeGreaterThan(20);
    });
});
