#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
root=$PWD
bun --filter @context-use/context-use build:faces

workspace=$(mktemp -d)
trap 'rm -rf "$workspace"' EXIT
rsync -a --exclude=.git --filter=':- .gitignore' ./ "$workspace/"

cd "$workspace/packages/context-use"
bun pm pack --filename "$workspace/context-use.tgz" --quiet
# A dashboard import into the library's workspace must fail this build.
rm -r src
ln -s "$root/packages/context-use/.cache" .cache

cd "$workspace/apps/context-use"
bun pm pkg set 'dependencies.@context-use/context-use=file:../../context-use.tgz'
bun install --registry https://registry.npmjs.org
bun run --bun tsc -b
bun run build:client
bun run test:frontend
bun run build:instance

output="$root/apps/context-use/dist"
mkdir -p "$output/instance"
rsync -a --delete dist/instance/public "$output/instance/"
cp dist/context-use "$output/"
