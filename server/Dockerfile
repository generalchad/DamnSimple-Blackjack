# syntax=docker/dockerfile:1.19
# Build context is the Git root: docker build -f server/Dockerfile .

FROM node:24-slim AS builder

# better-sqlite3 ships prebuilt binaries for common platforms, but the toolchain is
# installed so a source build can still succeed on architectures without one.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy manifests first so dependency installation stays cached when source changes.
COPY server/package.json server/package-lock.json /app/server/

RUN cd /app/server && npm ci

# server/tsconfig.json resolves shared client modules through ../DamnSimple-Blackjack,
# so only the files that compile graph needs are copied, keeping the image lean.
COPY DamnSimple-Blackjack/src/game/rules/ /app/DamnSimple-Blackjack/src/game/rules/
COPY DamnSimple-Blackjack/src/game/Card.ts /app/DamnSimple-Blackjack/src/game/Card.ts
COPY DamnSimple-Blackjack/src/game/GameState.ts /app/DamnSimple-Blackjack/src/game/GameState.ts
COPY DamnSimple-Blackjack/src/Constants.ts /app/DamnSimple-Blackjack/src/Constants.ts
COPY DamnSimple-Blackjack/src/utils/Logger.ts /app/DamnSimple-Blackjack/src/utils/Logger.ts
COPY DamnSimple-Blackjack/src/utils/isRecord.ts /app/DamnSimple-Blackjack/src/utils/isRecord.ts
COPY --exclude=**/__tests__ DamnSimple-Blackjack/src/core/ /app/DamnSimple-Blackjack/src/core/
COPY --exclude=**/__tests__ DamnSimple-Blackjack/src/games/craps/rules/ /app/DamnSimple-Blackjack/src/games/craps/rules/
COPY --exclude=**/__tests__ DamnSimple-Blackjack/src/games/pool/rules/ /app/DamnSimple-Blackjack/src/games/pool/rules/
COPY --exclude=**/__tests__ DamnSimple-Blackjack/src/games/darts/rules/ /app/DamnSimple-Blackjack/src/games/darts/rules/
COPY --exclude=**/__tests__ DamnSimple-Blackjack/src/games/crokinole/rules/ /app/DamnSimple-Blackjack/src/games/crokinole/rules/
COPY --exclude=**/__tests__ DamnSimple-Blackjack/src/casino/motion/ /app/DamnSimple-Blackjack/src/casino/motion/
COPY --exclude=**/__tests__ DamnSimple-Blackjack/src/casino/floor/ /app/DamnSimple-Blackjack/src/casino/floor/
COPY --exclude=**/__tests__ DamnSimple-Blackjack/src/multiplayer/ /app/DamnSimple-Blackjack/src/multiplayer/

# Explicit paths instead of COPY . . so host node_modules, dist, and local databases never
# enter the build layer.
COPY server/tsconfig.json /app/server/tsconfig.json
COPY server/src/ /app/server/src/
COPY server/scripts/ /app/server/scripts/

RUN cd /app/server && npm run build && npm prune --omit=dev


FROM node:24-slim AS runtime

WORKDIR /app/server

COPY --from=builder --chown=node:node /app/server/package.json ./package.json
COPY --from=builder --chown=node:node /app/server/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/server/dist ./dist

# Mount point for the SQLite database and its WAL sidecar files; ownership lets the
# unprivileged node user write to a fresh named or bind volume.
RUN mkdir -p /data && chown node:node /data

ENV NODE_ENV=production \
    PORT=3001 \
    HOST=0.0.0.0 \
    DB_PATH=/data/dsb-multiplayer.sqlite

VOLUME ["/data"]
EXPOSE 3001

USER node

# Uses the built-in fetch so the slim image does not need curl or wget.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "const port = process.env.PORT || '3001'; fetch('http://127.0.0.1:' + port + '/healthz').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1));"]

CMD ["node", "dist/server/src/index.js"]
