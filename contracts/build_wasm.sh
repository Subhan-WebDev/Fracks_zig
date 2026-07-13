#!/bin/bash
set -e

# Load Rust environment
. "$HOME/.cargo/env"

# Move to script directory
cd "$(dirname "$0")"

echo "Building contract libraries to WASM in release mode..."
export CARGO_INCREMENTAL=0
export RUSTFLAGS="-C link-arg=-s -C link-arg=--allow-undefined"

# Build ONLY the libraries (cdylibs) to prevent binary linking errors
cargo build --lib --target wasm32-unknown-unknown --release

echo "Copying compiled WASM binaries to artifacts directory..."
mkdir -p artifacts
cp target/wasm32-unknown-unknown/release/*.wasm artifacts/

echo "WASM compilation and copying completed successfully!"
