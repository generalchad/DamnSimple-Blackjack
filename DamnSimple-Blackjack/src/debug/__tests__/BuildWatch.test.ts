import { BuildWatch } from "../BuildWatch";

function watchBuild(answers: (string | Error)[]) {
    const onStale = jest.fn();
    const readNewestId = jest.fn(async () => {
        const answer = answers.shift() ?? "";
        if (answer instanceof Error) {
            throw answer;
        }
        return answer;
    });
    return { watch: new BuildWatch({ ownId: "one", readNewestId, onStale }), readNewestId, onStale };
}

describe("BuildWatch", () => {
    it("stays quiet while the page runs the newest build", async () => {
        const { watch, onStale } = watchBuild(["one", "one"]);
        await watch.check();
        await watch.check();
        expect(onStale).not.toHaveBeenCalled();
    });

    it("tells once that there is a newer build, and then stops asking", async () => {
        const { watch, readNewestId, onStale } = watchBuild(["one", "two", "three"]);
        for (let checks = 0; checks < 4; checks++) {
            await watch.check();
        }
        expect(onStale).toHaveBeenCalledTimes(1);
        expect(readNewestId).toHaveBeenCalledTimes(2);
    });

    it("tells once when two checks run at the same time", async () => {
        const { watch, onStale } = watchBuild(["two", "two"]);
        await Promise.all([watch.check(), watch.check()]);
        expect(onStale).toHaveBeenCalledTimes(1);
    });

    it("does not take a server that is away or still building for a newer build", async () => {
        const { watch, onStale } = watchBuild([new Error("offline"), "", "one"]);
        await watch.check();
        await watch.check();
        await watch.check();
        expect(onStale).not.toHaveBeenCalled();
    });
});
