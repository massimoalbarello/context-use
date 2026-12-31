#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
source="$work/unsigned.shortcut"
cherri context-use.cherri --skip-sign -o="$source"
# Some importers derive the name from the file and others read the workflow metadata.
plutil -insert WFWorkflowName -string context-use "$source"
plutil -insert WFWorkflowIcon.WFWorkflowIconImageData -data "$(base64 -i ../apps/context-use/frontend/src/assets/apple-touch-icon.png)" "$source"
shortcuts sign --mode anyone -i "$source" -o "$work/context-use.shortcut"
install -m 644 "$work/context-use.shortcut" context-use.shortcut
