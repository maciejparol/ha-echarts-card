#!/usr/bin/env bash
# Runs once when the development container is created.
set -euo pipefail

# Docker creates the volume owned by root.
sudo chown -R "$(id -u):$(id -g)" node_modules

for shell in bash zsh; do
  line="eval \"\$(mise activate $shell)\""
  grep -qxF "$line" "$HOME/.${shell}rc" 2>/dev/null || echo "$line" >>"$HOME/.${shell}rc"
done

mise install
mise run setup
