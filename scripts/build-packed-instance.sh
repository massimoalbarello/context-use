#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
root=$PWD

workspace=$(mktemp -d)
trap 'rm -rf "$workspace"' EXIT
rsync -a --exclude=.git --filter=':- .gitignore' ./ "$workspace/"

cd "$workspace/packages/context-use"
if [[ -n ${GITHUB_RUN_NUMBER:-} ]]; then
  prerelease=$(bun -p 'const p = require("./package.json"); p.version + "-" + p.publishConfig.tag')
  bun pm pkg set "version=$prerelease.$GITHUB_RUN_NUMBER"
fi
bun pm pack --filename "$workspace/context-use.tgz" --quiet
# A dashboard import into the library's workspace must fail this build.
rm -r src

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
mkdir -p "$root/packages/context-use/dist"
cp "$workspace/context-use.tgz" "$root/packages/context-use/dist/"
