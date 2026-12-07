#!/bin/sh
# Runs PID 1 as root only long enough to make the mounted data volume writable
# by the unprivileged `node` user (Fly and Render mount fresh volumes root-owned),
# then drops privileges. No-op when the container is already started as non-root.
set -eu

if [ "$(id -u)" = "0" ]; then
  node_uid="$(id -u node)"
  for dir in "${STORAGE_DIR:-/data/storage}" "$(dirname "${SQLITE_PATH:-/data/app.sqlite}")"; do
    mkdir -p "$dir"
    if [ "$(stat -c %u "$dir")" != "$node_uid" ]; then
      echo "[entrypoint] handing $dir to the node user"
      chown -R node:node "$dir"
    fi
  done
  exec gosu node "$@"
fi

exec "$@"
