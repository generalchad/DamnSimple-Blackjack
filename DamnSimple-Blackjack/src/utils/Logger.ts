export enum LogLevel {
    Debug = 0,
    Info = 1,
    Warn = 2,
    Error = 3,
    None = 4,
}

function getDefaultLogLevel(): LogLevel {
    // Webpack replaces this expression but does not define process in the browser.
    if (process.env.NODE_ENV === "production") {
        return LogLevel.Warn;
    }
    return LogLevel.Debug;
}

/**
 * Level-gated console logger so production builds and tests can suppress verbose output.
 */
export class Logger {
    private static currentLevel: LogLevel = getDefaultLogLevel();

    public static setLevel(level: LogLevel): void {
        Logger.currentLevel = level;
    }

    public static getLevel(): LogLevel {
        return Logger.currentLevel;
    }

    public static debug(message?: unknown, ...optionalParams: unknown[]): void {
        if (Logger.currentLevel <= LogLevel.Debug) {
            console.debug(message, ...optionalParams);
        }
    }

    public static info(message?: unknown, ...optionalParams: unknown[]): void {
        if (Logger.currentLevel <= LogLevel.Info) {
            console.info(message, ...optionalParams);
        }
    }

    public static warn(message?: unknown, ...optionalParams: unknown[]): void {
        if (Logger.currentLevel <= LogLevel.Warn) {
            console.warn(message, ...optionalParams);
        }
    }

    public static error(message?: unknown, ...optionalParams: unknown[]): void {
        if (Logger.currentLevel <= LogLevel.Error) {
            console.error(message, ...optionalParams);
        }
    }
}
