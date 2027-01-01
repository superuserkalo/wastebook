#!/bin/sh
# Installs wastebook for your user and connects it to the coding agents on this
# computer. Nothing needs root. To choose the agents yourself:
#
#   curl -fsSL https://wastebook.vercel.app/install.sh | sh -s -- claude codex
#
# It adds: ~/.local/share/wastebook  (the program)
#          ~/.local/bin/wastebook    (the command)
#          hooks in each agent's settings, with a copy of the old settings beside them
# Undo everything with: wastebook uninstall

set -eu

fail() { echo "wastebook: $1" >&2; exit 1; }

command -v node >/dev/null || fail "Node.js 20 or newer is needed. Get it from https://nodejs.org"
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)' || fail "Node.js 20 or newer is needed. This is $(node --version)."

folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT
curl -fsSL "https://github.com/superuserkalo/wastebook/releases/latest/download/wastebook.tar.gz" -o "$folder/wastebook.tar.gz" || fail "The download failed."
tar xzf "$folder/wastebook.tar.gz" -C "$folder" --strip-components=1
node "$folder/bin/wastebook.js" install "$@"
