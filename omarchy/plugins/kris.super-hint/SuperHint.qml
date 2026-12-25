import QtQuick
import Quickshell
import Quickshell.Hyprland
import Quickshell.Io
import Quickshell.Wayland
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "SuperHintModel.js" as Model

// Super Hint: while Super is held, an edge round the window Super will act on,
// then (after 300 ms) a small hint along the bottom: apps left, navigation and
// windows in the centre, utilities right, what is held bottom-left, and what
// was run lately top-centre. Focused monitor only; never takes a key or click.
//
// Hyprland's side (hypr/super-hint.lua) reports "held", "up" and "ran" as
// custom Hyprland events, which arrive here in order; nothing is spawned per
// key. The bindings come from Omarchy's own list (omarchy-menu-keybindings
// --records, as the shell's menu reads it), turned into panels by
// SuperHintModel.js by what each binding does, so any language works.
Item {
  id: root

  property var shell: null
  property var manifest: null

  Commons.Translations { id: hintStrings; directory: Qt.resolvedUrl("i18n") }

  // ------------------------------------------------------------- state
  //
  // idle: nothing shown. edge: Super is down, edge only (the first 300 ms, so
  // a quick Super+key never flashes the panels). showing: edge and panels.
  // after: a binding ran with Super still held; edge only until Super is let go.
  property string phase: "idle"
  property var held: ["SUPER"]
  property bool demo: false

  readonly property bool active: phase !== "idle"
  readonly property bool panelsShown: phase === "showing"

  property var rows: []
  property string rowsRaw: ""
  property double lastListAttempt: 0
  property bool listPending: false

  property var history: []
  property bool historyLoaded: false

  // The edge, in this overlay's coordinates: { x, y, width, height, fullscreen }.
  // Null (no edge) from opening (or moving to another monitor) until
  // targetSettle has fresh measurements, so the edge appears once, in place,
  // and never grows from a placeholder size.
  property var target: null

  readonly property var hintLayer: Model.layerFor(rows, held)
  readonly property var historyItems: Model.historyView(rows, history, keyCatalog)

  // Omarchy's own translations of binding descriptions (what the list was
  // translated with), to find a history entry Hyprland reported in English.
  Commons.WatchedFile {
    id: keyCatalogFile
    path: Commons.I18n.language !== "en"
      ? Commons.I18n.omarchyPath + "/default/i18n/" + Commons.I18n.language + "/keybindings.json" : ""
  }
  readonly property var keyCatalog: Commons.I18n.parseCatalog(keyCatalogFile.text)

  // Short labels (i18n/<lang>.json) when the plugin has strings for the
  // language; otherwise the description as Omarchy translated it, so a
  // language this plugin doesn't ship is not shown in English.
  readonly property bool shortLabels: hintStrings.baseLanguage === "en"
    || Object.keys(hintStrings.languageStrings).length > 0 || Object.keys(hintStrings.baseStrings).length > 0

  function labelOf(entry) {
    return entry.labelKey && root.shortLabels ? hintStrings.t("label." + entry.labelKey) : entry.text
  }

  // ------------------------------------------------------------- sizing

  readonly property real factor: Model.monitorFactor(panel.height)
  readonly property bool narrow: panel.width < 1600
  readonly property int edgeWidth: Math.max(2, s(3))
  readonly property int margin: s(24)

  // The only two places the monitor's size is applied; every piece is handed
  // both (as `space` and `fontSize`) and never sees the factor itself.
  //
  // s: a theme spacing at the monitor's size, by the shell's own spacing rule
  // (Style.space: rounded once, never below 1) applied to px times the factor.
  // Every spacing and cell size goes through it, and so do two lines that
  // should stay easy to see on a big screen: the edge round the target window
  // and the keycaps' corners (capped at the theme's). Card borders and corners
  // stay the theme's own at any size.
  function s(px) { return Style.space(px * root.factor) }

  // f: a theme font size (Style.font.*, so a theme's own font sizes still
  // apply) at the monitor's size, by SuperHintModel.fontAt.
  function f(size) { return Model.fontAt(size, root.factor) }

  // Columns per panel, measured from the panels themselves (HintPanel.widthFor).
  readonly property int panelGap: s(10)
  readonly property var fit: Model.fitColumns(
    { apps: root.hintLayer.apps.length, nav: root.hintLayer.nav.length, utils: root.hintLayer.utils.length },
    panel.width - 2 * (root.margin + heldBox.width + s(16)),
    {
      apps: function(n) { return appsPanel.widthFor(n) },
      nav: function(n) { return navPanel.widthFor(n) },
      utils: function(n) { return utilsPanel.widthFor(n) }
    },
    root.panelGap)

  // ------------------------------------------------------------- events

  function handle(data) {
    var ev = Model.parseEvent(data)
    if (!ev) return
    if (ev.type === "held") {
      root.demo = false
      demoTimer.stop()
      root.held = ev.held
      if (root.phase === "idle") {
        root.phase = "edge"
        showTimer.restart()
        root.refreshTargetNow()
        if (root.rows.length === 0) root.loadListIfDue()
      }
    } else if (ev.type === "up") {
      root.reset()
    } else if (ev.type === "ran") {
      root.history = Model.addHistory(root.history, ev)
      saveTimer.restart()
      if (root.phase === "edge" || root.phase === "showing") {
        root.phase = "after"
        showTimer.stop()
      }
      // The binding may have moved, resized or refocused the window; resizes
      // send no Hyprland event, so this is what catches them.
      if (root.active) targetRefresh.restart()
    }
  }

  function reset() {
    root.phase = "idle"
    root.held = ["SUPER"]
    root.demo = false
    root.forgetTarget()
    showTimer.stop()
    demoTimer.stop()
  }

  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (!event || !event.name) return
      var name = String(event.name)
      if (name === "custom") {
        root.handle(String(event.data || ""))
        return
      }
      if (name === "configreloaded") {
        // A reload starts Hyprland's Lua afresh, so its held state is gone.
        root.reset()
        listRefresh.restart()
        return
      }
      if (name.indexOf("activelayout") !== -1) {
        listRefresh.restart()
        return
      }
      if (!root.active) return
      switch (name) {
      case "focusedmonv2":
        panel.remap()
        break
      case "fullscreen": case "openwindow": case "closewindow": case "movewindowv2":
      case "activewindowv2": case "workspacev2": case "changefloatingmode":
      case "activespecial": case "activespecialv2":
        targetRefresh.restart()
      }
    }
  }

  Timer {
    id: showTimer
    interval: 300
    onTriggered: if (root.phase === "edge") root.phase = "showing"
  }

  // A release Hyprland's Lua never saw (VT switch, keyboard unplugged
  // mid-hold) would leave the hint up. Ask it for the real state each second.
  Timer {
    interval: 1000
    repeat: true
    running: root.active && !root.demo
    onTriggered: Hyprland.dispatch("kris_super_hint_state()")
  }

  // ------------------------------------------------------------- target

  // The focused window as Hyprland knows it. Quickshell's Hyprland.activeToplevel
  // stays empty after a shell start until the focus first moves; until then,
  // look up the window Wayland says is active (as kris.active-window does).
  function focusedWindow() {
    if (Hyprland.activeToplevel) return Hyprland.activeToplevel
    var active = ToplevelManager.activeToplevel
    if (!active) return null
    var windows = Hyprland.toplevels.values
    for (var i = 0; i < windows.length; i++) {
      if (windows[i].wayland === active) return windows[i]
    }
    return null
  }

  // The focused window (focusedWindow), relative to the monitor this
  // overlay is on. A real full screen (mode bit 2; "Full width" only
  // maximizes), no window, or a window on another monitor: the whole monitor.
  function updateTarget() {
    var whole = { x: 0, y: 0, width: panel.width, height: panel.height, fullscreen: false }
    var monitor = panel.targetMonitor
    var monitorIpc = monitor && monitor.lastIpcObject ? monitor.lastIpcObject : null
    var window = root.focusedWindow()
    if (!window || !monitorIpc || window.monitor !== monitor) {
      root.target = whole
      return
    }
    var ipc = window.lastIpcObject || {}
    if ((Number(ipc.fullscreen) & 2) !== 0) {
      whole.fullscreen = true
      root.target = whole
      return
    }
    if (!ipc.at || !ipc.size) {
      root.target = whole
      return
    }
    // Sit over Hyprland's own border, just outside the window.
    var x = ipc.at[0] - monitorIpc.x - root.edgeWidth
    var y = ipc.at[1] - monitorIpc.y - root.edgeWidth
    var right = Math.min(panel.width, x + ipc.size[0] + 2 * root.edgeWidth)
    var bottom = Math.min(panel.height, y + ipc.size[1] + 2 * root.edgeWidth)
    x = Math.max(0, x)
    y = Math.max(0, y)
    root.target = { x: x, y: y, width: right - x, height: bottom - y, fullscreen: false }
  }

  // No edge until the next measurement; one already on its way is dropped.
  function forgetTarget() {
    root.target = null
    targetRefresh.stop()
    targetSettle.stop()
  }

  // The overlay got its real size or monitor: re-measure an edge already set.
  // Called through Qt.callLater, so width, height and edgeWidth are all new.
  function remeasureTarget() {
    if (root.active && root.target) root.updateTarget()
  }

  // Monitors too: OverlayWindow refreshes them when it first opens, but not
  // when it reopens, and the edge is placed relative to its monitor.
  function refreshTargetNow() {
    Hyprland.refreshMonitors()
    Hyprland.refreshToplevels()
    targetSettle.restart()
  }

  // One path for every later change: debounce a burst, ask Hyprland again,
  // let the answer land, then redraw the edge.
  Timer {
    id: targetRefresh
    interval: 100
    onTriggered: root.refreshTargetNow()
  }
  Timer {
    id: targetSettle
    interval: 60
    onTriggered: if (root.active) root.updateTarget()
  }

  // ------------------------------------------------------------- bindings list
  //
  // Read the way the shell's own menu reads it (menu/Menu.qml): after startup
  // settles, on a config reload, a layout or language change; only a
  // successful, non-empty answer replaces the last good list.

  function loadList() {
    if (listProc.running) {
      root.listPending = true
      return
    }
    root.listPending = false
    root.lastListAttempt = Date.now()
    listProc.collected = ""
    listProc.running = true
  }

  function loadListIfDue() {
    if (Date.now() - root.lastListAttempt > 10000) root.loadList()
  }

  Process {
    id: listProc
    property string collected: ""
    command: ["omarchy-menu-keybindings", "--records"]
    stdout: StdioCollector {
      waitForEnd: true
      onStreamFinished: listProc.collected = text
    }
    onExited: function(exitCode, exitStatus) {
      if (exitCode === 0 && exitStatus === 0 && listProc.collected.length > 0 && listProc.collected !== root.rowsRaw) {
        var parsed = Model.parseRecords(listProc.collected)
        if (parsed.length > 0) {
          root.rows = parsed
          root.rowsRaw = listProc.collected
        }
      }
      if (root.listPending) Qt.callLater(function() { root.loadList() })
    }
  }

  Timer {
    interval: 1000
    running: true
    onTriggered: root.loadList()
  }
  Timer {
    id: listRefresh
    interval: 250
    onTriggered: root.loadList()
  }
  Connections {
    target: Commons.I18n
    function onLanguageChanged() { listRefresh.restart() }
  }

  // ------------------------------------------------------------- history store
  //
  // As the notifications store: a private folder and file (what the user ran
  // is theirs), read once at startup, rewritten whole (and atomically) a moment
  // after it changes, so a held repeating binding writes it once.

  readonly property string stateDir: Commons.Color.stateHome + "/kris.super-hint"
  property bool storeReady: false

  function saveHistory() {
    historyFile.setText(Model.serialiseHistory(root.history))
  }

  function loadHistory(text) {
    var newer = root.history
    root.history = Model.mergeHistory(newer, Model.parseHistory(text))
    root.historyLoaded = true
    if (newer.length > 0) saveTimer.restart()
  }

  // Once at startup, as notifications/Service.qml prepares its store: the
  // folder 700, the file 600 (created empty if missing), a link in its place
  // removed.
  Process {
    id: storePrepare
    command: ["bash", "-c",
      "umask 077\n" +
      "dir=$1\n" +
      "mkdir -p -- \"$dir\" && chmod 700 -- \"$dir\" || exit 1\n" +
      "file=$dir/history.json\n" +
      "if [[ -L $file ]]; then rm -f -- \"$file\"; fi\n" +
      "if [[ -f $file ]]; then chmod 600 -- \"$file\"; elif [[ ! -e $file ]]; then : >\"$file\"; fi\n",
      "kris-super-hint-state", root.stateDir]
    onExited: function(exitCode) { root.storeReady = exitCode === 0 }
  }
  Component.onCompleted: storePrepare.running = true
  // A shell restart or reload inside the save delay still writes (as
  // notifications/Service.qml does). Only once read, so a startup that never
  // loaded the file can't overwrite it.
  Component.onDestruction: if (saveTimer.running && root.historyLoaded) root.saveHistory()

  FileView {
    id: historyFile
    path: root.storeReady ? root.stateDir + "/history.json" : ""
    atomicWrites: true
    printErrors: false
    onLoaded: root.loadHistory(text())
    onLoadFailed: root.loadHistory("")
  }

  Timer {
    id: saveTimer
    interval: 1500
    onTriggered: {
      if (root.historyLoaded) root.saveHistory()
      else saveTimer.restart()
    }
  }

  // ------------------------------------------------------------- demo / IPC
  //
  //   omarchy-shell kris.super-hint demo SHIFT     show a layer without keys
  //   omarchy-shell kris.super-hint hide
  //   omarchy-shell kris.super-hint state

  Timer {
    id: demoTimer
    interval: 10000
    onTriggered: root.reset()
  }

  ShellIpc {
    target: "kris.super-hint"

    function demo(mods: string): string {
      root.held = Model.parseModifiers("SUPER " + mods)
      root.demo = true
      root.phase = "showing"
      root.refreshTargetNow()
      if (root.rows.length === 0) root.loadListIfDue()
      demoTimer.restart()
      return "ok"
    }
    function hide(): string { root.reset(); return "ok" }
    function state(): string {
      return root.phase + " " + root.held.join(",") + " rows=" + root.rows.length + " history=" + root.history.length
    }
  }

  // ------------------------------------------------------------- surface

  OverlayWindow {
    id: panel
    shown: root.active
    shownKeyboardFocus: WlrKeyboardFocus.None
    WlrLayershell.namespace: "kris-super-hint"
    // Visual only: an empty input region, so it never takes a click and never
    // moves focus (v1 found Super+arrow focus broke without this).
    mask: Region {}

    // Reopening, by the remap above or by OverlayWindow itself (a monitor was
    // unplugged): the old edge is no good, measure again where it lands.
    onRemappingChanged: {
      if (!panel.remapping) return
      root.forgetTarget()
      targetRefresh.restart()
    }
    onTargetMonitorChanged: Qt.callLater(root.remeasureTarget)
    onWidthChanged: Qt.callLater(root.remeasureTarget)
    onHeightChanged: Qt.callLater(root.remeasureTarget)

    // The edge round the target.
    Item {
      visible: root.target !== null
      x: root.target ? root.target.x : 0
      y: root.target ? root.target.y : 0
      width: root.target ? root.target.width : 0
      height: root.target ? root.target.height : 0

      Rectangle {
        anchors.fill: parent
        color: "transparent"
        radius: Style.cornerRadius
        border.width: root.edgeWidth
        border.color: Commons.Color.accent
      }
      Rectangle {
        anchors.fill: parent
        anchors.margins: root.edgeWidth
        color: "transparent"
        radius: Math.max(0, Style.cornerRadius - root.edgeWidth)
        border.width: root.edgeWidth * 2
        border.color: Util.alpha(Commons.Color.accent, 0.25)
      }
    }

    // Top centre: what was run lately, newest first, fading. Waits for the
    // target, which decides its height (historyTop).
    Row {
      visible: root.panelsShown && root.target !== null && root.historyItems.length > 0
      anchors.horizontalCenter: parent.horizontalCenter
      y: root.historyTop
      spacing: root.s(8)

      Repeater {
        model: root.historyItems

        HintCard {
          id: chip
          required property var modelData
          required property int index
          width: contentLeftInset + chipCell.implicitWidth + contentRightInset
          height: contentTopInset + chipCell.implicitHeight + contentBottomInset
          topPadding: root.s(6)
          bottomPadding: root.s(6)
          leftPadding: root.s(10)
          rightPadding: root.s(10)
          opacity: Model.historyOpacity(chip.index)

          HintCell {
            id: chipCell
            x: chip.contentLeftInset
            y: chip.contentTopInset
            width: implicitWidth
            entry: chip.modelData
            labelOf: root.labelOf
            fontSize: root.f
            space: root.s
          }
        }
      }
    }

    // Bottom left: what is held right now.
    HintCard {
      id: heldBox
      visible: root.panelsShown
      anchors.left: parent.left
      anchors.leftMargin: root.margin
      anchors.bottom: parent.bottom
      anchors.bottomMargin: root.margin
      width: contentLeftInset + heldColumn.implicitWidth + contentRightInset
      height: contentTopInset + heldColumn.implicitHeight + contentBottomInset
      topPadding: root.s(12)
      bottomPadding: root.s(12)
      leftPadding: root.s(14)
      rightPadding: root.s(14)

      Column {
        id: heldColumn
        x: heldBox.contentLeftInset
        y: heldBox.contentTopInset
        spacing: root.s(8)

        HintHeading {
          text: hintStrings.t("heading.held")
          fontSize: root.f
          space: root.s
        }

        Row {
          spacing: root.s(6)

          Keycap { label: "SUPER"; lit: true; large: true; fontSize: root.f; space: root.s }

          Repeater {
            model: Model.HELD_KEYS
            Keycap {
              readonly property bool down: root.held.indexOf(modelData[0]) >= 0
              lit: down
              large: true
              fontSize: root.f
              space: root.s
              opacity: down ? 1 : 0.6
              label: down || !root.narrow ? modelData[1] + " " + modelData[0] : modelData[1]
            }
          }
        }
      }
    }

    // Bottom centre: apps | navigate & windows | utilities.
    Row {
      visible: root.panelsShown
      anchors.horizontalCenter: parent.horizontalCenter
      anchors.bottom: parent.bottom
      anchors.bottomMargin: root.margin
      spacing: root.panelGap

      HintPanel {
        id: appsPanel
        visible: root.hintLayer.apps.length > 0
        anchors.bottom: parent.bottom
        heading: hintStrings.t("heading.apps")
        items: root.hintLayer.apps
        columns: root.fit.apps
        fontSize: root.f
        space: root.s
        labelOf: root.labelOf
      }

      HintPanel {
        id: navPanel
        anchors.bottom: parent.bottom
        main: true
        heading: hintStrings.t("heading.nav")
        items: root.hintLayer.nav
        columns: root.fit.nav
        fontSize: root.f
        space: root.s
        labelOf: root.labelOf
        leading: root.hintLayer.arrows ? arrowBlock : null
      }

      HintPanel {
        id: utilsPanel
        visible: root.hintLayer.utils.length > 0
        anchors.bottom: parent.bottom
        heading: hintStrings.t("heading.utils")
        items: root.hintLayer.utils
        columns: root.fit.utils
        fontSize: root.f
        space: root.s
        labelOf: root.labelOf
      }
    }
  }

  Component {
    id: arrowBlock
    ArrowBlock {
      arrows: root.hintLayer.arrows
      labelOf: root.labelOf
      fontSize: root.f
      space: root.s
    }
  }

  // Below the bar (the space it reserves), or the top edge over a full-screen app.
  readonly property int historyTop: {
    var monitor = panel.targetMonitor
    var reserved = monitor && monitor.lastIpcObject && monitor.lastIpcObject.reserved ? monitor.lastIpcObject.reserved : [0, 0, 0, 0]
    var top = root.target && root.target.fullscreen ? 0 : (reserved[1] || 0)
    return top + s(12)
  }
}
