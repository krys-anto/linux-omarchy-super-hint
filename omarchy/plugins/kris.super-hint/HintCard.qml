import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui

// The plugin's one card style, for everything it draws on screen: the three
// panels, the held box and the history chips. `main` is the centre panel,
// which takes the theme's popup border; the rest get a faint line.
BorderSurface {
  property bool main: false

  color: Util.alpha(Commons.Color.popups.background, 0.97)
  radius: Style.cornerRadius
  borderSpec: main
    ? Border.surfaceSpec("popups", "border", Commons.Color.popups.border, Style.space(2))
    : Border.flat(Util.alpha(Commons.Color.popups.text, 0.25), Style.spacing.hairline)
}
