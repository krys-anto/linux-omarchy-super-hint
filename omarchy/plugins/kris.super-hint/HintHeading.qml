import QtQuick
import qs.Commons
import qs.Commons as Commons

// A card's heading ("NAVIGATE & WINDOWS", "HELD").
Text {
  // SuperHint.f, handed down: a theme font size at the monitor's size.
  property var fontSize: null
  // SuperHint.s, handed down: a theme spacing at the monitor's size.
  property var space: null

  textFormat: Text.PlainText
  color: Commons.Color.accent
  font.family: Style.font.family
  font.pixelSize: fontSize(Style.font.bodySmall)
  font.letterSpacing: space(1)
}
