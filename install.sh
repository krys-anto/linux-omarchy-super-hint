#!/bin/bash
# Installs Super Hint by linking this repo's files into place, so edits here
# (and a `git pull`) reach the live install.
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$repo_dir/settings.sh"

mkdir -p "$(dirname "$plugin_dst")" "$(dirname "$hypr_dst")"

link() {
  local src="$1" dst="$2"
  if [[ -e "$dst" && ! -L "$dst" ]]; then
    echo "skip: $dst already exists and is not a symlink (remove or back it up first)" >&2
    return
  fi
  ln -sfn "$src" "$dst"
  echo "linked: $dst -> $src"
}

link "$plugin_src" "$plugin_dst"
link "$hypr_src" "$hypr_dst"

# The shell only knows a newly linked plugin after a rescan. Enabling it writes
# its entry in ~/.config/omarchy/shell.json, and the shell loads a plugin's QML
# only when it starts, so it is restarted last.
omarchy-shell shell rescanPlugins >/dev/null 2>&1 || true
omarchy plugin enable "$plugin_id"
omarchy restart shell >/dev/null 2>&1 || echo "Restart the shell to load it: omarchy restart shell" >&2

echo
if hyprland_loads_it; then
  echo "Done. $hypr_config already loads Super Hint."
else
  echo "One step left, not automated because it edits your own config:"
  echo
  echo "  Add these lines to $hypr_config, where their comment says:"
  echo
  sed 's/^/    /' "$load_lines"
  echo
  echo "  Hyprland reloads by itself when the file is saved."
fi
echo
echo "To undo all of this later: ./uninstall.sh"
