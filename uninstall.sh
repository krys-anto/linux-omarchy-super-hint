#!/bin/bash
# Removes what install.sh set up, and the line that loads Super Hint from
# hyprland.lua. Only links pointing back into THIS repo are touched, so this
# never deletes a file you wrote or a link to a different checkout.
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
source "$repo_dir/settings.sh"

# True when $1 is a link to $2 (this repo's copy). Otherwise says why it is
# left alone, and is false.
links_here() {
  local dst="$1" want="$2"
  if [[ -L "$dst" && "$(readlink "$dst")" == "$want" ]]; then
    return 0
  elif [[ -L "$dst" ]]; then
    echo "skip: $dst links to $(readlink "$dst"), not this repo" >&2
  elif [[ -e "$dst" ]]; then
    echo "skip: $dst is not a symlink (remove it by hand if you mean to)" >&2
  else
    echo "not linked: $dst"
  fi
  return 1
}

# 1. Stop Hyprland loading it, first: its bindings' silent twins go with it.
#    Drops every line of hyprland-line.lua (matched with spaces trimmed) and
#    one blank line after the require; the old file is kept as a backup.
if hyprland_loads_it; then
  backup="$hypr_config.bak.$(date +%s)"
  cp "$hypr_config" "$backup"
  # Written beside it and moved over only when awk succeeded, so a failure
  # never leaves hyprland.lua half written.
  awk -v require_text="$require_line" "$awk_trim"'
    NR == FNR { if (trim($0) != "") ours[trim($0)] = 1; next }
    { text = trim($0) }
    text in ours { after_require = (text == require_text); next }
    after_require && text == "" { after_require = 0; next }
    { after_require = 0; print }
  ' "$load_lines" "$backup" >"$hypr_config.new"
  mv "$hypr_config.new" "$hypr_config"
  echo "removed from $hypr_config (backup: $backup)"
  omarchy restart hyprctl >/dev/null 2>&1 || echo "Reload Hyprland when you can: omarchy restart hyprctl" >&2
else
  echo "not loaded: $hypr_config has no Super Hint line"
fi

# 2. The plugin, through Omarchy's own remover: it disables it in shell.json,
#    unlinks the folder and rescans the shell. --yes: running this script was
#    the confirmation.
if links_here "$plugin_dst" "$plugin_src"; then
  omarchy plugin remove "$plugin_id" --yes
fi

# 3. The Hyprland file.
if links_here "$hypr_dst" "$hypr_src"; then
  rm -f "$hypr_dst"
  echo "unlinked: $hypr_dst"
fi

echo
echo "Kept: what was run lately, in $state_dir/"
echo "(delete it if you won't reinstall)."
