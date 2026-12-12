import QtQuick
import qs.Commons
import qs.Commons as Commons

// One binding in a panel: its keycaps, then its label, cut short if it must.
Item {
  id: cell

  // { caps: ["⇧", "B"], labelKey, text } from SuperHintModel.layerFor.
  property var entry: ({ caps: [], labelKey: "", text: "" })
  // Text for the entry: SuperHint.labelOf (short label or description).
  property var labelOf: function(e) { return e.text }
  // SuperHint.f, handed down: a theme font size at the monitor's size.
  property var fontSize: null
  // SuperHint.s, handed down: a theme spacing at the monitor's size.
  property var space: null

  implicitWidth: caps.width + label.anchors.leftMargin + label.implicitWidth
  implicitHeight: space(22)

  Row {
    id: caps
    anchors.verticalCenter: parent.verticalCenter
    spacing: cell.space(3)

    Repeater {
      model: cell.entry.caps
      Keycap {
        label: modelData
        fontSize: cell.fontSize
        space: cell.space
      }
    }
  }

  Text {
    id: label
    anchors.left: caps.right
    anchors.leftMargin: cell.space(7)
    anchors.right: parent.right
    anchors.verticalCenter: parent.verticalCenter
    textFormat: Text.PlainText
    text: cell.labelOf(cell.entry)
    color: Commons.Color.popups.text
    font.family: Style.font.family
    font.pixelSize: cell.fontSize(Style.font.subtitle)
    elide: Text.ElideRight
    maximumLineCount: 1
  }
}
