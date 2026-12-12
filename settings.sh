# What install.sh and uninstall.sh both need, kept in one place. Read by them
# with `source`; repo_dir is set by the script before it reads this.
# shellcheck shell=bash

plugin_id=kris.super-hint

# The two links: this repo's copy, and where it is linked to.
plugin_src="$repo_dir/omarchy/plugins/$plugin_id"
plugin_dst=~/.config/omarchy/plugins/$plugin_id
hypr_src="$repo_dir/hypr/super-hint.lua"
hypr_dst=~/.config/hypr/super-hint.lua

hypr_config=~/.config/hypr/hyprland.lua
# Where the plugin keeps what was run lately: the shell's Commons.Color.stateHome
# (always ~/.local/state; it does not read XDG_STATE_HOME) and the plugin id.
state_dir="$HOME/.local/state/$plugin_id"

# Lines of hyprland.lua and hyprland-line.lua are always compared with spaces
# trimmed at both ends, by this awk function (the check below and the removal
# in uninstall.sh use it).
awk_trim='function trim(s) { sub(/^[ \t]+/, "", s); sub(/[ \t]+$/, "", s); return s }'

# The lines hyprland.lua needs, and the one of them that loads Super Hint: the
# first one, trimmed, that isn't blank or a comment.
load_lines="$repo_dir/hypr/hyprland-line.lua"
require_line=$(awk "$awk_trim"'
  { text = trim($0) }
  text != "" && text !~ /^--/ { print text; exit }' "$load_lines")

# True when hyprland.lua loads Super Hint: the require line is there, not
# commented out.
hyprland_loads_it() {
  [[ -f $hypr_config ]] &&
    awk -v require_text="$require_line" "$awk_trim"'
      trim($0) == require_text { found = 1 }
      END { exit !found }' "$hypr_config"
}
