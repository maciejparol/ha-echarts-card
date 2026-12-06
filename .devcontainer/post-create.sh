#!/usr/bin/env bash
set -euo pipefail

sudo chown -R "$(id -u):$(id -g)" node_modules

for shell in bash zsh; do
  line="eval \"\$(mise activate $shell)\""
  grep -qxF "$line" "$HOME/.${shell}rc" 2>/dev/null || echo "$line" >>"$HOME/.${shell}rc"
done

mise install
mise run setup
