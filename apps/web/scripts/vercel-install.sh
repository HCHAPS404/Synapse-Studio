#!/usr/bin/env bash
# Vercel install step (apps/web/vercel.json). The IDE and the lab load WebAssembly built
# from the Rust crates (engine and compiler), so the build needs Rust with the
# wasm32-unknown-unknown target and wasm-pack. Vercel's image has gcc but no Rust.
#
# Rust and wasm-pack are installed under fixed, known directories (not $HOME, which is
# unreliable on the Vercel builder) so the matching build step can find them. The build
# command sources the same CARGO_HOME env file and puts wasm-pack on PATH.
set -euo pipefail

export CARGO_HOME="${CARGO_HOME:-/tmp/synapse-cargo}"
export RUSTUP_HOME="${RUSTUP_HOME:-/tmp/synapse-rustup}"

if [ ! -x "$CARGO_HOME/bin/cargo" ]; then
  echo "installing Rust (stable, minimal) into $CARGO_HOME ..."
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
    | sh -s -- -y --no-modify-path --profile minimal --default-toolchain stable
fi

# shellcheck disable=SC1091
. "$CARGO_HOME/env"
export PATH="$CARGO_HOME/bin:$PATH"

rustup target add wasm32-unknown-unknown

if [ ! -x "$CARGO_HOME/bin/wasm-pack" ]; then
  echo "installing wasm-pack ..."
  curl --proto '=https' --tlsv1.2 -sSf https://rustwasm.github.io/wasm-pack/installer/init.sh | sh
fi

pnpm install --frozen-lockfile
