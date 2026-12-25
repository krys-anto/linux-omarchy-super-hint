# Super Hint

An [Omarchy](https://omarchy.org) shell plugin that shows what Super does while you hold it,
without covering the middle of the screen.

- **Almost at once:** an edge lights round the window Super will act on (the whole screen for a
  full-screen app), so you can see the target.
- **After 300 ms held:** small panels along the bottom: apps on the left, navigation and windows
  in the centre, utilities on the right. What is held sits bottom-left; the last few things you
  ran sit top-centre.
- **Add Shift, Ctrl or Alt:** every panel switches to that layer. With bare Super, the apps panel
  also lists the Super+Shift apps, marked ⇧.
- **A quick Super+key** flashes the edge at most; the panels never appear.

It shows on the focused monitor only, sizes itself to that monitor, and never takes a key or a
click. The bindings come from Omarchy's own list (`omarchy-menu-keybindings --records`, as
Omarchy's menu reads it), so they follow your config, keyboard layout and language. Which panel a
binding goes in is decided by what it does, not by its words, so any language sorts the same.
Short labels ("Float / tile") are used where the plugin has strings for your language (English
for now); otherwise each binding shows Omarchy's own translated description.

## Layout

- `omarchy/plugins/kris.super-hint/` — the shell plugin
  - `SuperHint.qml` — the overlay: events, the edge, the panels, history, the demo command
  - `SuperHintModel.js` — plain logic: reads the binding list, builds each layer's panels,
    history, sizing
  - `HintCard.qml`, `HintHeading.qml` — the one card and heading style
  - `HintPanel.qml`, `HintCell.qml`, `Keycap.qml`, `ArrowBlock.qml` — the pieces it draws
  - `i18n/en.json` — headings and short labels
- `hypr/super-hint.lua` — loaded by Hyprland. Reports when Super (and Shift, Ctrl, Alt) are held
  and released, and when a Super binding runs, as Hyprland events the plugin listens to. It does
  that by giving each Super binding a silent twin; your real bindings are unchanged.
- `hypr/hyprland-line.lua` — the lines `~/.config/hypr/hyprland.lua` needs to load it
- `install.sh`, `uninstall.sh` — set it up and take it away; `settings.sh` holds what both use
- `tests/` — tests for `SuperHintModel.js`

## Install

```sh
git clone <this-repo-url> ~/Projects/super-hint
~/Projects/super-hint/install.sh
```

The script links the plugin and the Hyprland file into `~/.config`, enables the plugin and
restarts the shell, so a `git pull` here updates the live install. It does not edit your
Hyprland config; it prints the lines in `hypr/hyprland-line.lua` to add to
`~/.config/hypr/hyprland.lua`, after Omarchy's bootstrap and **before**
`require("default.hypr.omarchy")` (it must see every binding as it is made).

Hyprland reloads by itself when the file is saved. If the Hyprland file is ever missing, those
lines are skipped rather than breaking your config.

## Uninstall

```sh
./uninstall.sh
```

Removes those lines from `hyprland.lua` first (keeping a backup) and reloads Hyprland, then removes
the plugin through `omarchy plugin remove` and unlinks the Hyprland file. Only links that point
into this repo are touched. The history file in `~/.local/state/kris.super-hint/` (private to
you) is kept.

## Trying it without the keyboard

```sh
omarchy-shell kris.super-hint demo          # bare Super, for 10 seconds
omarchy-shell kris.super-hint demo SHIFT    # or CTRL, ALT, "SHIFT CTRL"
omarchy-shell kris.super-hint hide
omarchy-shell kris.super-hint state
```

## Tests

```sh
node --test tests/
```

## Notes

- `omarchy plugin validate ~/.config/omarchy/plugins/kris.super-hint` refuses the folder because
  it is a link; validate the repo's copy instead:
  `omarchy plugin validate omarchy/plugins/kris.super-hint`.
- The shell loads plugin QML only at start: after editing it, run `omarchy restart shell`.
