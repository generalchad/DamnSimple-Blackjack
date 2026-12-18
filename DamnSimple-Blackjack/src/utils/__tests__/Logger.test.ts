import { Logger, LogLevel } from "../Logger";

describe("Logger", () => {
    let originalLevel: LogLevel;
    let debugSpy: jest.SpyInstance;
    let infoSpy: jest.SpyInstance;
    let warnSpy: jest.SpyInstance;
    let errorSpy: jest.SpyInstance;

    beforeEach(() => {
        originalLevel = Logger.getLevel();
        debugSpy = jest.spyOn(console, "debug").mockImplementation(() => {});
        infoSpy = jest.spyOn(console, "info").mockImplementation(() => {});
        warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
        errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => {
        Logger.setLevel(originalLevel);
        debugSpy.mockRestore();
        infoSpy.mockRestore();
        warnSpy.mockRestore();
        errorSpy.mockRestore();
    });

    describe("default level", () => {
        const originalNodeEnv = process.env.NODE_ENV;

        afterEach(() => {
            process.env.NODE_ENV = originalNodeEnv;
        });

        const loadFreshLogger = async (nodeEnv: string): Promise<LogLevel> => {
            process.env.NODE_ENV = nodeEnv;
            jest.resetModules();
            const fresh = await import("../Logger");
            return fresh.Logger.getLevel();
        };

        it("is Warn in production", async () => {
            expect(await loadFreshLogger("production")).toBe(LogLevel.Warn);
        });

        it("is Debug in development", async () => {
            expect(await loadFreshLogger("development")).toBe(LogLevel.Debug);
        });
    });

    it("logs all levels when set to LogLevel.Debug", () => {
        Logger.setLevel(LogLevel.Debug);

        Logger.debug("debug msg", 1);
        Logger.info("info msg", 2);
        Logger.warn("warn msg", 3);
        Logger.error("error msg", 4);

        expect(debugSpy).toHaveBeenCalledWith("debug msg", 1);
        expect(infoSpy).toHaveBeenCalledWith("info msg", 2);
        expect(warnSpy).toHaveBeenCalledWith("warn msg", 3);
        expect(errorSpy).toHaveBeenCalledWith("error msg", 4);
    });

    it("suppresses debug when set to LogLevel.Info", () => {
        Logger.setLevel(LogLevel.Info);

        Logger.debug("debug msg");
        Logger.info("info msg");
        Logger.warn("warn msg");
        Logger.error("error msg");

        expect(debugSpy).not.toHaveBeenCalled();
        expect(infoSpy).toHaveBeenCalledWith("info msg");
        expect(warnSpy).toHaveBeenCalledWith("warn msg");
        expect(errorSpy).toHaveBeenCalledWith("error msg");
    });

    it("suppresses debug and info when set to LogLevel.Warn", () => {
        Logger.setLevel(LogLevel.Warn);

        Logger.debug("debug msg");
        Logger.info("info msg");
        Logger.warn("warn msg");
        Logger.error("error msg");

        expect(debugSpy).not.toHaveBeenCalled();
        expect(infoSpy).not.toHaveBeenCalled();
        expect(warnSpy).toHaveBeenCalledWith("warn msg");
        expect(errorSpy).toHaveBeenCalledWith("error msg");
    });

    it("logs only error when set to LogLevel.Error", () => {
        Logger.setLevel(LogLevel.Error);

        Logger.debug("debug msg");
        Logger.info("info msg");
        Logger.warn("warn msg");
        Logger.error("error msg");

        expect(debugSpy).not.toHaveBeenCalled();
        expect(infoSpy).not.toHaveBeenCalled();
        expect(warnSpy).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith("error msg");
    });

    it("suppresses all output when set to LogLevel.None", () => {
        Logger.setLevel(LogLevel.None);

        Logger.debug("debug msg");
        Logger.info("info msg");
        Logger.warn("warn msg");
        Logger.error("error msg");

        expect(debugSpy).not.toHaveBeenCalled();
        expect(infoSpy).not.toHaveBeenCalled();
        expect(warnSpy).not.toHaveBeenCalled();
        expect(errorSpy).not.toHaveBeenCalled();
    });
});
