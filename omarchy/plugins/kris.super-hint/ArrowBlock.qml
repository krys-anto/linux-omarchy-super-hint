import QtQuick
import qs.Commons
import qs.Commons as Commons
import "SuperHintModel.js" as Model

// The four arrow keys as one block, with what they do this layer under it.
// Directions with no binding are drawn faint.
Column {
  id: block

  // { labelKey, text, directions: { LEFT: true, ... } } from SuperHintModel.
  property var arrows: null
  // Text for the block: SuperHint.labelOf (short label or description).
  property var labelOf: function(e) { return e.text }
  // SuperHint.f, handed down: a theme font size at the monitor's size.
  property var fontSize: null
  // SuperHint.s, handed down: a theme spacing at the monitor's size.
  property var space: null

  readonly property var directions: arrows ? arrows.directions : ({})

  spacing: space(5)

  Grid {
    anchors.horizontalCenter: parent.horizontalCenter
    columns: 3
    spacing: block.space(4)

    // Up alone on the top row; left, down, right under it.
    Repeater {
      model: ["", "UP", "", "LEFT", "DOWN", "RIGHT"]
      Item {
        width: cap.width
        height: cap.height
        Keycap {
          id: cap
          visible: modelData !== ""
          label: Model.KEY_GLYPHS[modelData || "UP"]
          fontSize: block.fontSize
          space: block.space
          opacity: block.directions[modelData] ? 1 : 0.3
        }
      }
    }
  }

  Text {
    anchors.horizontalCenter: parent.horizontalCenter
    textFormat: Text.PlainText
    text: block.arrows ? block.labelOf(block.arrows) : ""
    color: Commons.Color.popups.text
    font.family: Style.font.family
    font.pixelSize: block.fontSize(Style.font.body)
  }
}
