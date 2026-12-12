// Super Hint model: turns Omarchy's keybinding list into what the hint shows.
//
// Input is what `omarchy-menu-keybindings --records` prints, the form the
// shell's own menu reads (MenuModel.parseKeybindingsRecords): one binding a
// line, "<display>\t<dispatcher>\t<arg>". The display ("SUPER SHIFT + B    →
// Browser") is in Omarchy's ranking order, with keycodes resolved to this
// layout's key names and the description in the user's language. The
// dispatcher and arg (exec omarchy-launch-browser, lua hl.dsp.window.close())
// are the same in every language, so which panel a binding goes in and its
// short label are decided from them, never from the words.
//
// Nothing here reads files or runs anything, so it can be tested with Node:
// node --test tests/. Plain JavaScript with the module-export guard at the end,
// as the shell's own models and kris.printers' CupsModel.js.

// The four modifiers, once, in the order they are listed: Hyprland's mask bit
// and the glyph a keycap shows (Super is spelled out, so it has none).
var MODIFIERS = [
  { name: "SUPER", bit: 64, glyph: "" },
  { name: "SHIFT", bit: 1, glyph: "⇧" },
  { name: "CTRL", bit: 4, glyph: "⌃" },
  { name: "ALT", bit: 8, glyph: "⌥" }
]
var MOD_BITS = {}     // name -> bit
var MOD_ORDER = []    // names, in order
var MOD_GLYPHS = {}   // name -> glyph, for the three that have one
var HELD_KEYS = []    // [name, glyph]: the keys the held box shows besides Super
for (var m = 0; m < MODIFIERS.length; m++) {
  MOD_BITS[MODIFIERS[m].name] = MODIFIERS[m].bit
  MOD_ORDER.push(MODIFIERS[m].name)
  if (MODIFIERS[m].glyph) {
    MOD_GLYPHS[MODIFIERS[m].name] = MODIFIERS[m].glyph
    HELD_KEYS.push([MODIFIERS[m].name, MODIFIERS[m].glyph])
  }
}
// Other spellings of a modifier's name (as hypr/super-hint.lua has them).
var MOD_ALIASES = { CONTROL: "CTRL" }

// How a key name from the list is drawn on a keycap.
var KEY_GLYPHS = {
  RETURN: "↵", ENTER: "↵", SPACE: "SPACE", ESCAPE: "ESC", TAB: "TAB", BACKSPACE: "⌫",
  COMMA: ",", PERIOD: ".", SLASH: "/", MINUS: "−", EQUAL: "=", GRAVE: "~",
  BRACKETLEFT: "[", BRACKETRIGHT: "]", HOME: "HOME", END: "END", DELETE: "DEL",
  PRINT: "PRT", LEFT: "←", RIGHT: "→", UP: "↑", DOWN: "↓"
}

var DIRECTIONS = ["LEFT", "RIGHT", "UP", "DOWN"]

// Most rows a panel shows. The bare-Super layer keeps Apps short on purpose:
// the hint is mainly navigation.
var LIMITS = { side: 12, nav: 15, bareSuperApps: 6 }

// Which panel a binding belongs in, by its action ("<dispatcher> <arg>"), first
// match wins: Omarchy's menus, panels and notifications, and its system,
// capture and toggle commands are utilities; Hyprland's window, focus, group,
// layout and workspace dispatchers and Omarchy's window commands are
// navigation; a binding that only sends keys (dispatcher empty: universal
// copy, select all) is a utility. Anything else launches an app.
var PANEL_RULES = [
  [/^lua hl\.dsp\.global\("omarchy:(menu|panel|panelAt|ipc)\./, "utils"],
  [/^exec (omarchy-(system|capture|toggle|notification|reminder|input-method|narrate|transcode|menu|hyprland-monitor)|pkill hyprpicker|hyprpicker)\b/, "utils"],
  [/^lua (hl\.dsp\.(window|layout|focus|group|workspace)|o\.workspaces)\b/, "nav"],
  [/^exec omarchy-hyprland-(window|workspace)-/, "nav"],
  [/^\s*$/, "utils"]
]

// Short labels (i18n/en.json "label.<key>") for actions whose description is
// too long for a panel cell, first match wins. Matched on the action with its
// numbers as N (withoutNumbers), so one rule also labels a collapsed 1–N row;
// the arrow block's label is matched on its family (arrowFamily: directions
// as *, group.prev/next as group.*).
var LABEL_RULES = [
  [/^lua hl\.dsp\.global\("omarchy:menu\.learn\.keybindings"\)/, "allKeys"],
  [/^lua hl\.dsp\.global\("omarchy:menu\.root"\)/, "menu"],
  [/^lua hl\.dsp\.global\("omarchy:menu\.system"\)/, "system"],
  [/^lua hl\.dsp\.global\("omarchy:menu\.theme"\)/, "theme"],
  [/^lua hl\.dsp\.global\("omarchy:menu\.capture"\)/, "capture"],
  [/^lua hl\.dsp\.global\("omarchy:menu\.hardware"\)/, "hardware"],
  [/^lua hl\.dsp\.global\("omarchy:menu\.toggle"\)/, "toggles"],
  [/^lua hl\.dsp\.global\("omarchy:menu\.reminder-set"\)/, "reminder"],
  [/^lua hl\.dsp\.global\("omarchy:menu\.background"\)/, "background"],
  [/^lua hl\.dsp\.global\("omarchy:panel\.omarchy\.clipboard"\)/, "clipboard"],
  [/^lua hl\.dsp\.global\("omarchy:panelAt\.[a-z]+:N"\)/, "barPanel"],
  [/^lua hl\.dsp\.global\("omarchy:ipc\.notifications\.act"\)/, "notify"],
  [/^lua hl\.dsp\.global\("omarchy:ipc\.notifications\.dismissOne"\)/, "dismissLast"],
  [/^lua hl\.dsp\.global\("omarchy:ipc\.notifications\.dismissAll"\)/, "dismissAll"],
  [/^lua hl\.dsp\.global\("omarchy:ipc\.notifications\.toggleDnd"\)/, "silence"],
  [/^lua hl\.dsp\.global\("omarchy:ipc\.notifications\.keyboard"\)/, "notifyKeys"],
  [/^lua hl\.dsp\.global\("omarchy:ipc\.notifications\.showHistory"\)/, "notifyHistory"],
  [/^lua hl\.dsp\.window\.close\(/, "close"],
  [/^lua hl\.dsp\.window\.float\(/, "floatTile"],
  [/^lua hl\.dsp\.layout\("togglesplit"\)/, "split"],
  [/^lua hl\.dsp\.group\.toggle\(/, "group"],
  [/^lua hl\.dsp\.group\.active\(/, "groupWindow"],
  [/^lua hl\.dsp\.group\.\*\(/, "groupFocus"],
  [/^lua hl\.dsp\.group\.next\(/, "nextInGroup"],
  [/^lua hl\.dsp\.group\.prev\(/, "prevInGroup"],
  [/^lua hl\.dsp\.window\.move\(\{ out_of_group/, "leaveGroup"],
  [/^lua hl\.dsp\.window\.move\(\{ into_group/, "intoGroup"],
  [/^lua hl\.dsp\.window\.move\(.*special:scratchpad/, "toScratchpad"],
  [/^lua hl\.dsp\.window\.move\(.*special:qconsole/, "toQuake"],
  [/^lua hl\.dsp\.workspace\.toggle_special\("scratchpad"\)/, "scratchpad"],
  [/^lua hl\.dsp\.workspace\.toggle_special\("qconsole"\)/, "quake"],
  [/^lua hl\.dsp\.window\.swap\(/, "swap"],
  [/^lua hl\.dsp\.focus\(\{ direction/, "focus"],
  [/^lua hl\.dsp\.focus\(\{ workspace = "m\+N" \}\)/, "nextSpace"],
  [/^lua hl\.dsp\.focus\(\{ workspace = "m-N" \}\)/, "prevSpace"],
  [/^lua hl\.dsp\.focus\(\{ workspace = "previous/, "formerSpace"],
  [/^lua o\.workspaces\.focus\(N\)/, "workspace"],
  [/^lua o\.workspaces\.move_window\(N\)/, "sendToSpace"],
  [/^lua o\.workspaces\.move_window_to_monitor\(/, "toMonitor"],
  [/^lua o\.workspaces\.move_to_monitor\(/, "spaceToMonitor"],
  [/^exec omarchy-launch-files-cwd\b/, "filesHere"],
  [/^exec omarchy-launch-files\b/, "files"],
  [/^exec omarchy-system-lock\b/, "lock"],
  [/^exec omarchy-toggle-idle\b/, "idleLock"],
  [/^exec omarchy-toggle-bar\b/, "bar"],
  [/^exec omarchy-toggle-fullscreen-desktop\b/, "fullDesktop"],
  [/^exec omarchy-hyprland-window-pop\b/, "popOut"],
  [/^exec omarchy-hyprland-window-minimize\b/, "minimize"],
  [/^exec omarchy-hyprland-window-gaps-toggle\b/, "gaps"],
  [/^exec omarchy-hyprland-window-transparency-toggle\b/, "opacity"],
  [/^exec omarchy-hyprland-window-single-square-aspect-toggle\b/, "square"],
  [/^exec omarchy-hyprland-window-width save\b/, "saveWidth"],
  [/^exec omarchy-hyprland-window-width restore\b/, "restoreWidth"],
  [/^exec omarchy-hyprland-workspace-layout-toggle back\b/, "layoutBack"],
  [/^exec omarchy-hyprland-workspace-layout-toggle\b/, "layout"],
  [/^exec omarchy-hyprland-monitor-scaling up\b/, "scaleUp"],
  [/^exec omarchy-hyprland-monitor-scaling down\b/, "scaleDown"],
  [/^exec omarchy-hyprland-monitor-internal-mirror\b/, "mirror"],
  [/^exec omarchy-hyprland-monitor-internal\b/, "laptopDisplay"],
  [/^exec omarchy-input-method cycle back\b/, "inputBack"],
  [/^exec omarchy-input-method cycle\b/, "inputLang"],
  [/^exec omarchy-capture-text\b/, "ocr"],
  [/^exec omarchy-capture-screenrecording\b/, "recordMuted"],
  [/^exec omarchy-capture-webcam-resize smaller\b/, "webcamSmaller"],
  [/^exec omarchy-capture-webcam-resize larger\b/, "webcamLarger"],
  [/^exec omarchy-notification-battery\b/, "battery"],
  [/^exec omarchy-notification-weather\b/, "weather"],
  [/^exec omarchy-reminder show\b/, "reminders"],
  [/^exec omarchy-reminder clear\b/, "clearReminders"],
  [/^exec omarchy-narrate\b/, "narrate"],
  [/^exec omarchy-menu-tmux-keybindings\b/, "tmuxKeys"],
  [/^exec omarchy-menu-herdr-keybindings\b/, "herdrKeys"],
  [/^exec (pkill hyprpicker|hyprpicker)\b/, "colorPicker"]
]

// Bindings that only send keys have no action to go by: their short label is
// found by key, for Omarchy's own (universal copy, paste, cut, select all).
var KEY_ONLY_LABELS = { C: "copy", V: "paste", X: "cut", A: "selectAll" }

function modmaskOf(mods) {
  var mask = 0
  for (var i = 0; i < mods.length; i++) mask |= (MOD_BITS[mods[i]] || 0)
  return mask
}

function modsOf(mask) {
  var out = []
  for (var i = 0; i < MOD_ORDER.length; i++) if (mask & MOD_BITS[MOD_ORDER[i]]) out.push(MOD_ORDER[i])
  return out
}

// Modifier names from text ("SUPER,SHIFT", "shift ctrl", "Shift+Alt"), in the
// usual order, unknown words dropped, aliases (CONTROL) read as the name.
function parseModifiers(text) {
  var words = String(text || "").toUpperCase().split(/[\s,+]+/)
  var mods = []
  for (var i = 0; i < words.length; i++) {
    var word = MOD_ALIASES[words[i]] || words[i]
    if (MOD_BITS[word] && mods.indexOf(word) < 0) mods.push(word)
  }
  mods.sort(function(a, b) { return MOD_ORDER.indexOf(a) - MOD_ORDER.indexOf(b) })
  return mods
}

function keyGlyph(key) {
  var upper = String(key || "").toUpperCase()
  if (KEY_GLYPHS[upper] !== undefined) return KEY_GLYPHS[upper]
  return upper
}

// Omarchy names them "LEFT MOUSE BUTTON"; hypr/super-hint.lua reads the
// config's spelling ("mouse:272") the same way.
function isMouseKey(key) {
  return String(key || "").toLowerCase().indexOf("mouse") !== -1
}

// A display "SUPER SHIFT + B      → Browser" -> { mods, modmask, key,
// description }, or null. "A / B" (one binding on two chords) keeps the first.
function parseDisplay(display) {
  var text = String(display || "")
  var arrow = text.indexOf("→")
  if (arrow < 0) return null
  var chord = text.slice(0, arrow).trim()
  var description = text.slice(arrow + 1).trim()
  if (!chord || !description) return null
  var slash = chord.indexOf(" / ")
  if (slash >= 0) chord = chord.slice(0, slash).trim()
  var plus = chord.indexOf(" + ")
  var key = (plus >= 0 ? chord.slice(plus + 3) : chord).trim()
  if (!key) return null
  var mods = parseModifiers(plus >= 0 ? chord.slice(0, plus) : "")
  return { mods: mods, modmask: modmaskOf(mods), key: key, description: description }
}

// One record line -> a row { mods, modmask, key, description, dispatcher, arg,
// action }, or null. Split as the menu splits it: the first two tabs; any tab
// after them belongs to the arg.
function parseRecord(line) {
  var text = String(line || "")
  var firstTab = text.indexOf("\t")
  var display = firstTab < 0 ? text : text.slice(0, firstTab)
  var rest = firstTab < 0 ? "" : text.slice(firstTab + 1)
  var secondTab = rest.indexOf("\t")
  var row = parseDisplay(display)
  if (!row) return null
  row.dispatcher = (secondTab < 0 ? rest : rest.slice(0, secondTab)).trim()
  row.arg = (secondTab < 0 ? "" : rest.slice(secondTab + 1)).trim()
  row.action = row.dispatcher + " " + row.arg
  return row
}

// The whole list -> rows with Super, mouse rows dropped, order kept.
function parseRecords(text) {
  var lines = String(text || "").split("\n")
  var rows = []
  for (var i = 0; i < lines.length; i++) {
    var row = parseRecord(lines[i])
    if (!row || !(row.modmask & MOD_BITS.SUPER) || isMouseKey(row.key)) continue
    rows.push(row)
  }
  return rows
}

// An action with its numbers taken out, so the rows of one 1–N family share
// it: o.workspaces.focus(3) -> o.workspaces.focus(N), "m+1" -> "m+N".
function withoutNumbers(action) {
  return String(action || "").replace(/\d+/g, "N")
}

// An action with its numbers and directions taken out, so the rows of one
// arrow family share it: hl.dsp.focus({ direction = "l" }) -> ...direction =
// "*"..., and group.prev() and group.next() (Ctrl+Left/Right) -> group.*().
function arrowFamily(action) {
  return withoutNumbers(action).replace(/"[lrud]"/g, "\"*\"").replace(/\b(prev|next)\(\)/g, "*()")
}

function firstMatch(rules, text) {
  for (var i = 0; i < rules.length; i++) if (rules[i][0].test(text)) return rules[i][1]
  return ""
}

function panelOf(row) {
  return firstMatch(PANEL_RULES, row.action || "") || "apps"
}

function labelKeyOf(row, asArrowFamily) {
  if (!String(row.dispatcher || "")) return KEY_ONLY_LABELS[String(row.key).toUpperCase()] || ""
  return firstMatch(LABEL_RULES, asArrowFamily ? arrowFamily(row.action) : withoutNumbers(row.action))
}

// Keycaps for a row: the modifiers beyond the ones held, then the key.
function capsFor(row, heldMask) {
  var caps = []
  var extra = modsOf(row.modmask & ~heldMask)
  for (var i = 0; i < extra.length; i++) if (MOD_GLYPHS[extra[i]]) caps.push(MOD_GLYPHS[extra[i]])
  caps.push(keyGlyph(row.key))
  return caps
}

function item(caps, labelKey, text) {
  return { caps: caps, labelKey: labelKey || "", text: text }
}

function isDigitKey(key) { return /^[0-9]$/.test(String(key)) }

// A description with the key's number taken out, wherever the language puts it
// ("Switch to workspace 3", "Zu Arbeitsbereich 3 wechseln").
function withoutNumber(description, number) {
  return String(description).replace(new RegExp("(^|[^0-9])\\s*" + number + "(?![0-9])"), "$1").replace(/\s+/g, " ").trim()
}

// The resize row's label, from the step its actions take: a small step is
// "a little", a big one "a lot", and one that moves only vertically is
// vertical.
function resizeLabel(rowsHere) {
  var step = 0, vertical = true
  for (var i = 0; i < rowsHere.length; i++) {
    var x = /x\s*=\s*(-?\d+)/.exec(rowsHere[i].arg), y = /y\s*=\s*(-?\d+)/.exec(rowsHere[i].arg)
    var dx = x ? Math.abs(Number(x[1])) : 0, dy = y ? Math.abs(Number(y[1])) : 0
    step = Math.max(step, dx, dy)
    if (dx !== 0) vertical = false
  }
  if (step > 0 && step <= 50) return "resizeFine"
  if (step >= 200) return "resizeLot"
  return vertical && step > 0 ? "resizeVertical" : "resize"
}

// Rows for one held modifier set, before collapsing: same set exactly, and for
// bare Super also the Super+Shift apps (marked ⇧). One action bound to several
// keys keeps a single-letter key if it has one, else the first.
function rowsFor(rows, heldMask) {
  var picked = []
  var seenAt = {}
  function add(row) {
    var id = row.dispatcher ? row.action : "keys " + row.description
    var seen = seenAt[id]
    if (seen !== undefined) {
      if (!/^[A-Za-z]$/.test(picked[seen].key) && /^[A-Za-z]$/.test(row.key)) picked[seen] = row
      return
    }
    seenAt[id] = picked.length
    picked.push(row)
  }
  for (var i = 0; i < rows.length; i++) if (rows[i].modmask === heldMask) add(rows[i])
  if (heldMask === MOD_BITS.SUPER) {
    var shiftMask = MOD_BITS.SUPER | MOD_BITS.SHIFT
    for (var j = 0; j < rows.length; j++) {
      if (rows[j].modmask === shiftMask && panelOf(rows[j]) === "apps") add(rows[j])
    }
  }
  return picked
}

// What the three panels show for a held modifier set (["SUPER", "SHIFT"]).
// Each item: { caps, labelKey, text } (text: the description, in the user's
// language). arrows: { labelKey, text, directions: { LEFT: true, ... } } or null.
function layerFor(rows, held) {
  var heldMask = modmaskOf(held || [])
  var picked = rowsFor(rows || [], heldMask)
  var layer = { apps: [], nav: [], utils: [], arrows: null }
  var used = {}

  // Numbered rows of one action family -> one "1–N" row (0, workspace 10, dropped).
  var digitGroups = {}
  for (var i = 0; i < picked.length; i++) {
    var row = picked[i]
    if (!isDigitKey(row.key)) continue
    used[i] = true
    if (row.key === "0") continue
    var group = withoutNumbers(row.action)
    if (!digitGroups[group]) digitGroups[group] = { row: row, max: 0, at: i }
    digitGroups[group].max = Math.max(digitGroups[group].max, Number(row.key))
  }

  // Arrow rows: the action family with the most directions becomes the arrow block.
  var arrowGroups = {}, best = null
  for (var a = 0; a < picked.length; a++) {
    var direction = String(picked[a].key).toUpperCase()
    if (DIRECTIONS.indexOf(direction) < 0) continue
    var family = arrowFamily(picked[a].action)
    if (!arrowGroups[family]) arrowGroups[family] = { row: picked[a], indexes: [], directions: {} }
    arrowGroups[family].indexes.push(a)
    arrowGroups[family].directions[direction] = true
    if (!best || arrowGroups[family].indexes.length > best.indexes.length) best = arrowGroups[family]
  }
  if (best) {
    layer.arrows = { labelKey: labelKeyOf(best.row, true), text: best.row.description, directions: best.directions }
    for (var b = 0; b < best.indexes.length; b++) used[best.indexes[b]] = true
  }

  // MINUS and EQUAL together -> one resize row.
  var minus = -1, equal = -1
  for (var m = 0; m < picked.length; m++) {
    var upper = String(picked[m].key).toUpperCase()
    if (upper === "MINUS") minus = m
    if (upper === "EQUAL") equal = m
  }
  var resizeAt = -1
  if (minus >= 0 && equal >= 0) {
    used[minus] = used[equal] = true
    resizeAt = Math.min(minus, equal)
  }

  for (var r = 0; r < picked.length; r++) {
    for (var name in digitGroups) {
      var digits = digitGroups[name]
      if (digits.at !== r) continue
      layer[panelOf(digits.row)].push(item(["1–" + digits.max], labelKeyOf(digits.row),
                                           withoutNumber(digits.row.description, digits.row.key)))
    }
    if (r === resizeAt) {
      layer.nav.push(item([KEY_GLYPHS.MINUS, KEY_GLYPHS.EQUAL], resizeLabel([picked[minus], picked[equal]]),
                          picked[minus].description))
    }
    if (used[r]) continue
    var current = picked[r]
    layer[panelOf(current)].push(item(capsFor(current, heldMask), labelKeyOf(current), current.description))
  }

  var appsLimit = heldMask === MOD_BITS.SUPER ? LIMITS.bareSuperApps : LIMITS.side
  layer.apps = layer.apps.slice(0, appsLimit)
  layer.nav = layer.nav.slice(0, LIMITS.nav)
  layer.utils = layer.utils.slice(0, LIMITS.side)
  return layer
}

// ------------------------------------------------------------ events

// The data of a Hyprland "custom" event -> { type, held | modmask, key,
// description }, or null when it is not ours. The description comes last and
// keeps any ">>" inside it.
function parseEvent(data) {
  var text = String(data || "")
  var prefix = "superhint>>"
  if (text.indexOf(prefix) !== 0) return null
  var parts = text.slice(prefix.length).split(">>")
  var type = parts[0]
  if (type === "up") return { type: "up" }
  if (type === "held") {
    var held = parseModifiers(parts[1])
    if (held.indexOf("SUPER") < 0) return null
    return { type: "held", held: held }
  }
  if (type === "ran" && parts.length >= 4) {
    var modmask = Number(parts[1])
    if (!(modmask >= 0)) return null
    return { type: "ran", modmask: modmask, key: parts[2], description: parts.slice(3).join(">>") }
  }
  return null
}

// ------------------------------------------------------------ history

var HISTORY_SIZE = 4

// Newest first. Pressing the same binding again (a held, repeating resize)
// does not add a second entry.
function addHistory(history, entry) {
  var list = Array.isArray(history) ? history.slice() : []
  var first = list[0]
  if (first && first.modmask === entry.modmask && first.key === entry.key && first.description === entry.description) return list
  list.unshift({ modmask: entry.modmask, key: entry.key, description: entry.description })
  return list.slice(0, HISTORY_SIZE)
}

// What was run before the saved file was read (newer) put in front of the
// saved history, through addHistory, so a repeat at the join collapses too.
function mergeHistory(newer, saved) {
  var list = Array.isArray(saved) ? saved.slice(0, HISTORY_SIZE) : []
  var front = Array.isArray(newer) ? newer : []
  for (var i = front.length - 1; i >= 0; i--) list = addHistory(list, front[i])
  return list
}

// How faded a history chip is, by its place (0 newest): 1 down to 0.45.
function historyOpacity(index) {
  return 1 - 0.55 * Math.min(1, index / Math.max(1, HISTORY_SIZE - 1))
}

// An English description in the user's language, as omarchy-menu-keybindings
// translates it (translate_binding_records): from Omarchy's catalog
// default/i18n/<lang>/keybindings.json, the description itself first, else
// its pattern with each number as %1, %2 ("Switch to workspace %1").
function translateDescription(catalog, english) {
  var text = String(english || "")
  if (!catalog || typeof catalog !== "object") return text
  if (typeof catalog[text] === "string" && catalog[text]) return catalog[text]
  var numbers = text.match(/[0-9]+/g)
  if (!numbers) return text
  var n = 0
  var pattern = text.replace(/(^|[^%0-9])[0-9]+/g, function(all, before) { n++; return before + "%" + n })
  var found = catalog[pattern]
  if (typeof found !== "string" || !found) return text
  for (var i = 0; i < numbers.length; i++) found = found.split("%" + (i + 1)).join(numbers[i])
  return found
}

// A history entry as shown. Hyprland reports the key as the config wrote it
// and the description in English; the list has this layout's key names and the
// user's language. Found by modifiers and key when the config named a real key
// (one description can sit on two keys), else by modifiers and the description
// translated (the config spells some keys "code:NN"); otherwise drawn from what
// the event carried.
function historyItem(rows, entry, catalog) {
  var match = null
  if (!/^code:/i.test(String(entry.key))) {
    for (var j = 0; j < rows.length && !match; j++) {
      if (rows[j].modmask === entry.modmask && String(rows[j].key).toUpperCase() === String(entry.key).toUpperCase()) match = rows[j]
    }
  }
  var description = translateDescription(catalog, entry.description)
  for (var i = 0; i < rows.length && !match; i++) {
    if (rows[i].modmask === entry.modmask && rows[i].description === description) match = rows[i]
  }
  if (match) return item(capsFor(match, MOD_BITS.SUPER), labelKeyOf(match), match.description)
  var source = { modmask: entry.modmask, key: entry.key }
  return item(capsFor(source, MOD_BITS.SUPER), "", description)
}

function historyView(rows, history, catalog) {
  var out = []
  var list = Array.isArray(history) ? history : []
  for (var i = 0; i < list.length; i++) out.push(historyItem(rows || [], list[i], catalog))
  return out
}

function serialiseHistory(history) {
  return JSON.stringify({ version: 1, history: Array.isArray(history) ? history.slice(0, HISTORY_SIZE) : [] }) + "\n"
}

// A saved file -> history, dropping anything malformed.
function parseHistory(text) {
  var parsed = null
  try { parsed = JSON.parse(String(text || "")) } catch (e) { return [] }
  var list = parsed && Array.isArray(parsed.history) ? parsed.history : []
  var out = []
  for (var i = 0; i < list.length && out.length < HISTORY_SIZE; i++) {
    var e = list[i]
    if (!e || typeof e !== "object") continue
    if (typeof e.modmask !== "number" || typeof e.key !== "string" || typeof e.description !== "string") continue
    if (e.key.length > 64 || e.description.length > 200) continue
    out.push({ modmask: e.modmask, key: e.key, description: e.description })
  }
  return out
}

// ------------------------------------------------------------ sizing

// Size follows the monitor: 1.0 on a 1080-high (logical) screen, within reason.
function monitorFactor(logicalHeight) {
  var h = Number(logicalHeight)
  if (!(h > 0)) return 1
  return Math.min(1.33, Math.max(0.85, h / 1080))
}

// A theme font size at the monitor's factor: whole pixels, never below 1 (as
// the shell's fontPx). SuperHint.f hands it to every piece.
function fontAt(size, factor) {
  return Math.max(1, Math.round(size * factor))
}

function sideColumns(count) { return count <= 3 ? 1 : 2 }
function navColumns(count) { return count <= 3 ? 1 : (count <= 6 ? 2 : 3) }

// Columns for each panel so the row fits `available` px. widthFor: { apps,
// nav, utils }, each a function from a column count to that panel's width (the
// panels measure themselves: HintPanel.widthFor). Panels take only the columns
// they need; when the row is too wide the side panels drop to one column
// first, then the centre to two.
function fitColumns(counts, available, widthFor, panelGap) {
  var maxSide = 2, maxNav = 3
  function cols() {
    return {
      apps: Math.min(maxSide, sideColumns(counts.apps)),
      nav: Math.min(maxNav, navColumns(counts.nav)),
      utils: Math.min(maxSide, sideColumns(counts.utils))
    }
  }
  function total(c) {
    var width = widthFor.nav(c.nav)
    if (counts.apps > 0) width += widthFor.apps(c.apps) + panelGap
    if (counts.utils > 0) width += widthFor.utils(c.utils) + panelGap
    return width
  }
  if (total(cols()) > available) maxSide = 1
  if (total(cols()) > available) maxNav = 2
  return cols()
}

if (typeof module !== "undefined") {
  module.exports = {
    parseRecords: parseRecords,
    parseModifiers: parseModifiers,
    panelOf: panelOf,
    layerFor: layerFor,
    parseEvent: parseEvent,
    addHistory: addHistory,
    mergeHistory: mergeHistory,
    historyOpacity: historyOpacity,
    translateDescription: translateDescription,
    historyView: historyView,
    serialiseHistory: serialiseHistory,
    parseHistory: parseHistory,
    monitorFactor: monitorFactor,
    fontAt: fontAt,
    MODIFIERS: MODIFIERS,
    MOD_ALIASES: MOD_ALIASES,
    fitColumns: fitColumns,
    HISTORY_SIZE: HISTORY_SIZE
  }
}
