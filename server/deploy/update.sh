#!/bin/sh
# Installs one published version of the game: `sudo ./update.sh` for the newest build of main, or
# `sudo ./update.sh <commit>` for an exact one, which is also how to roll back. See docs/HOSTING.md.
set -eu

cd "$(dirname "$0")"
tag="${1:-main}"

read_env() {
    sed -n "s/^$1=//p" .env | tail -n 1
}

set_tag() {
    sed -i '/^DSB_TAG=/d' .env
    printf 'DSB_TAG=%s\n' "$1" >> .env
}

if [ ! -f .env ] || [ ! -f compose.yaml ]; then
    echo "Expected .env and compose.yaml beside this script." >&2
    exit 1
fi
image="$(read_env DSB_IMAGE)"
previous="$(read_env DSB_TAG)"
if [ -z "$image" ]; then
    echo "Set DSB_IMAGE in .env." >&2
    exit 1
fi

# A version that was installed before may be gone from the registry but still be on this machine.
docker pull "$image:$tag" || docker image inspect "$image:$tag" > /dev/null
revision="$(docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$image:$tag")"
if [ -z "$revision" ]; then
    echo "$image:$tag carries no revision label, so it was not published by CI." >&2
    exit 1
fi
docker tag "$image:$tag" "$image:$revision"

# Unpack the page beside the live one. Nothing a player sees changes yet.
release="releases/$revision"
if [ ! -d "$release" ]; then
    rm -rf "$release.partial"
    mkdir -p "$release.partial"
    container="$(docker create "$image:$revision")"
    docker cp "$container:/app/site/." "$release.partial"
    docker rm "$container" > /dev/null
    mv "$release.partial" "$release"
fi

# Schema changes only go forward, so an older version may need this copy to start again.
if [ -n "$(docker compose ps --quiet --status running dsb-multiplayer 2> /dev/null)" ]; then
    backup="/data/backups/before-$revision-$(date +%Y%m%d-%H%M%S).sqlite"
    docker compose exec -T dsb-multiplayer node dist/server/scripts/backup-db.js --out "$backup"
fi

set_tag "$revision"
if ! docker compose up --detach --wait; then
    docker compose logs --tail 30 >&2
    if [ -n "$previous" ] && [ "$previous" != "$revision" ]; then
        echo "$revision did not become healthy. Going back to $previous." >&2
        set_tag "$previous"
        docker compose up --detach --wait
    fi
    exit 1
fi

# Swapping a symlink is atomic, so no request sees half of each version.
ln -sfn "$release" site.next
mv -T site.next site
echo "Now running $revision."
