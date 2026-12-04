#!/usr/bin/env bash
# Vercel build step (apps/web/vercel.json). Uses the Rust and wasm-pack installed by
# scripts/vercel-install.sh under the fixed CARGO_HOME, builds the WebAssembly assets
# (engine + compiler) and then the Next.js app.
set -euo pipefail

export CARGO_HOME="${CARGO_HOME:-/tmp/synapse-cargo}"
export RUSTUP_HOME="${RUSTUP_HOME:-/tmp/synapse-rustup}"
# shellcheck disable=SC1091
. "$CARGO_HOME/env"
export PATH="$CARGO_HOME/bin:$PATH"

pnpm build:assets
pnpm build
