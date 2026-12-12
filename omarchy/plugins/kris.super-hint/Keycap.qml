import QtQuick
import qs.Commons
import qs.Commons as Commons

// One key, drawn as a small cap. `lit` is a key being held right now.
Rectangle {
  id: cap

  property string label: ""
  // SuperHint.f, handed down: a theme font size at the monitor's size.
  property var fontSize: null
  // SuperHint.s, handed down: a theme spacing at the monitor's size.
  property var space: null
  property bool lit: false
  property bool large: false

  readonly property int unit: space(large ? 34 : 22)

  implicitWidth: Math.max(unit, capText.implicitWidth + 2 * space(large ? 10 : 6))
  implicitHeight: unit
  width: implicitWidth
  height: implicitHeight
  radius: Math.min(Style.cornerRadius, space(4))
  color: lit ? Commons.Color.accent : Util.alpha(Commons.Color.popups.text, 0.08)
  border.width: Style.spacing.hairline
  border.color: lit ? Commons.Color.accent : Util.alpha(Commons.Color.popups.text, 0.3)

  Text {
    id: capText
    anchors.centerIn: parent
    textFormat: Text.PlainText
    text: cap.label
    color: cap.lit ? Commons.Color.popups.background : Commons.Color.popups.text
    font.family: Style.font.family
    font.bold: cap.lit
    font.pixelSize: cap.fontSize(cap.large ? Style.font.subtitle : Style.font.body)
  }
}
