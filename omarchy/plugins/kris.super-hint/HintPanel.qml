import QtQuick
import qs.Commons

// One of the three bottom panels: a heading, an optional block on the left
// (the arrow keys, in the centre panel), and the bindings in columns. It owns
// all of its geometry: widthFor(n) is its width with n columns, which the
// overlay reads to decide the columns (SuperHintModel.fitColumns).
HintCard {
  id: panel

  property string heading: ""
  // SuperHint.f, handed down: a theme font size at the monitor's size.
  property var fontSize: null
  // SuperHint.s, handed down: a theme spacing at the monitor's size.
  property var space: null
  property var items: []
  property int columns: 1
  // Text for an item: SuperHint.labelOf (short label or description).
  property var labelOf: function(entry) { return entry.text }
  // Drawn left of the columns (the arrow block in the centre panel).
  property Component leading: null

  readonly property int gap: space(14)
  readonly property int columnWidth: space(main ? 145 : 122)
  readonly property int leadingSpacing: leadingSlot.width > 0 ? space(22) : 0

  function widthFor(n) {
    var cols = Math.max(1, n)
    return Math.round(contentLeftInset + contentRightInset + leadingSlot.width + leadingSpacing
                      + cols * columnWidth + (cols - 1) * gap)
  }

  width: widthFor(columns)
  height: contentTopInset + content.implicitHeight + contentBottomInset
  topPadding: space(12)
  bottomPadding: space(14)
  leftPadding: space(main ? 16 : 14)
  rightPadding: leftPadding

  Column {
    id: content
    x: panel.contentLeftInset
    y: panel.contentTopInset
    spacing: panel.space(10)

    HintHeading {
      text: panel.heading
      fontSize: panel.fontSize
      space: panel.space
    }

    Row {
      spacing: panel.leadingSpacing

      Loader {
        id: leadingSlot
        sourceComponent: panel.leading
        width: item ? item.implicitWidth : 0
        height: item ? item.implicitHeight : 0
      }

      Grid {
        columns: Math.max(1, panel.columns)
        columnSpacing: panel.gap
        rowSpacing: panel.space(7)

        Repeater {
          model: panel.items
          HintCell {
            width: panel.columnWidth
            entry: modelData
            labelOf: panel.labelOf
            fontSize: panel.fontSize
            space: panel.space
          }
        }
      }
    }
  }
}
