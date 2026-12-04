#!/usr/bin/env bash
# Vercel install step (apps/web/vercel.json). The IDE and the lab load WebAssembly built
# from the Rust crates (engine and compiler), so the build needs Rust with the
# wasm32-unknown-unknown target and wasm-pack. Vercel's image has gcc but no Rust.
set -euo pipefail

if ! command -v cargo >/dev/null 2>&1 && [ ! -x "$HOME/.cargo/bin/cargo" ]; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable
fi
. "$HOME/.cargo/env"
rustup target add wasm32-unknown-unknown

if ! command -v wasm-pack >/dev/null 2>&1; then
  npm install --prefix "$HOME/.wasm-pack" --no-save wasm-pack@0.15.1
fi

pnpm install --frozen-lockfile
