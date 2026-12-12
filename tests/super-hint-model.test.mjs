// Tests for SuperHintModel.js. Run from the repository root: node --test tests/
//
// fixtures/records.txt is a slice of `omarchy-menu-keybindings --records`
// (description, then the binding's dispatcher and argument, tab-separated).
// records-de.txt is the same slice as the tool prints it in German, made with
// Omarchy's own catalog; keybindings-de.json is a few entries of that catalog.
import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { readFileSync } from "node:fs"

const Model = createRequire(import.meta.url)("../omarchy/plugins/kris.super-hint/SuperHintModel.js")
const fixture = (name) => readFileSync(new URL("fixtures/" + name, import.meta.url), "utf8")

const rows = Model.parseRecords(fixture("records.txt"))
const rowsDe = Model.parseRecords(fixture("records-de.txt"))
const catalogDe = JSON.parse(fixture("keybindings-de.json"))
const shown = (items) => items.map((i) => i.caps.join("") + " " + (i.labelKey || i.text))

test("a record becomes modifiers, key, description and action", () => {
  const [row] = Model.parseRecords("SUPER SHIFT + B                     → Browser\texec\tomarchy-launch-browser")
  assert.deepEqual(row, {
    mods: ["SUPER", "SHIFT"], modmask: 65, key: "B", description: "Browser",
    dispatcher: "exec", arg: "omarchy-launch-browser", action: "exec omarchy-launch-browser",
  })
})

test("two chords on one line keep the first", () => {
  assert.equal(rows.find((r) => r.description === "Close window").key, "W")
  assert.equal(rows.find((r) => r.description === "Calculator").key, "Q")
})

test("records without Super, mouse rows and junk are dropped", () => {
  assert.ok(!rows.some((r) => r.description === "Screenshot"))
  assert.ok(!rows.some((r) => r.description === "Move window"))
  assert.deepEqual(Model.parseRecords("no arrow here\n\n→ nothing before\tlua\tx"), [])
})

test("modifiers: any separator, CONTROL read as CTRL, in a fixed order", () => {
  assert.deepEqual(Model.parseModifiers("super alt,shift"), ["SUPER", "SHIFT", "ALT"])
  assert.deepEqual(Model.parseModifiers("SUPER+CONTROL"), ["SUPER", "CTRL"])
  assert.deepEqual(Model.parseModifiers("SUPER junk"), ["SUPER"])
})

test("panels come from what a binding does", () => {
  const panelOf = (description) => Model.panelOf(rows.find((r) => r.description === description))
  assert.equal(panelOf("Dismiss, invoke, or focus last notification"), "utils")
  assert.equal(panelOf("Lock system"), "utils")
  assert.equal(panelOf("Universal copy"), "utils")
  assert.equal(panelOf("Close window"), "nav")
  assert.equal(panelOf("Next workspace"), "nav")
  assert.equal(panelOf("Terminal"), "apps")
})

test("bare Super: own rows plus the Super+Shift apps, marked with ⇧", () => {
  const layer = Model.layerFor(rows, ["SUPER"])
  assert.deepEqual(shown(layer.apps), ["↵ Terminal", "⇧B Browser", "⇧F files", "⇧Q Calculator"])
  assert.deepEqual(shown(layer.utils), ["K allKeys", "SPACE menu", "C copy", ", notify"])
})

test("one action on two keys keeps the single-letter key", () => {
  const layer = Model.layerFor(rows, ["SUPER", "SHIFT"])
  const browsers = layer.apps.filter((i) => i.text === "Browser")
  assert.equal(browsers.length, 1)
  assert.deepEqual(browsers[0].caps, ["B"])
})

test("numbered rows collapse into 1–N; key 0 is dropped", () => {
  const layer = Model.layerFor(rows, ["SUPER"])
  const workspace = layer.nav.find((i) => i.labelKey === "workspace")
  assert.deepEqual(workspace.caps, ["1–9"])
  assert.ok(!layer.nav.some((i) => /10/.test(i.text)))
})

test("arrow rows become the arrow block, with their directions", () => {
  const bare = Model.layerFor(rows, ["SUPER"])
  assert.equal(bare.arrows.labelKey, "focus")
  assert.deepEqual(Object.keys(bare.arrows.directions).sort(), ["DOWN", "LEFT", "RIGHT", "UP"])
  const ctrl = Model.layerFor(rows, ["SUPER", "CTRL"])
  assert.equal(ctrl.arrows.labelKey, "groupFocus")
  assert.deepEqual(Object.keys(ctrl.arrows.directions).sort(), ["LEFT", "RIGHT"])
})

test("group next is its own label, not the group arrows'", () => {
  const alt = Model.layerFor(rows, ["SUPER", "ALT"])
  assert.equal(alt.arrows.labelKey, "intoGroup")
  assert.deepEqual(shown(alt.nav), ["TAB nextInGroup"])
})

test("minus and equal become one resize row", () => {
  const layer = Model.layerFor(rows, ["SUPER"])
  const resize = layer.nav.filter((i) => /resize/i.test(i.labelKey))
  assert.equal(resize.length, 1)
  assert.deepEqual(resize[0].caps, ["−", "="])
})

test("an empty layer has empty panels and no arrows", () => {
  const none = Model.parseRecords("SUPER + RETURN → Terminal\texec\tomarchy-launch-terminal")
  assert.deepEqual(Model.layerFor(none, ["SUPER", "ALT"]), { apps: [], nav: [], utils: [], arrows: null })
})

test("a translated list sorts and labels exactly as the English one", () => {
  for (const held of [["SUPER"], ["SUPER", "SHIFT"], ["SUPER", "CTRL"], ["SUPER", "ALT"]]) {
    const en = Model.layerFor(rows, held), de = Model.layerFor(rowsDe, held)
    for (const panel of ["apps", "nav", "utils"]) {
      assert.deepEqual(de[panel].map((i) => [i.caps, i.labelKey]), en[panel].map((i) => [i.caps, i.labelKey]), held + " " + panel)
    }
    assert.deepEqual(de.arrows && [de.arrows.labelKey, de.arrows.directions], en.arrows && [en.arrows.labelKey, en.arrows.directions])
  }
  // Without a short label, the German description is what is shown.
  assert.ok(Model.layerFor(rowsDe, ["SUPER"]).apps.some((i) => i.text === "Taschenrechner"))
})

test("events: held, up, ran; anything else is ignored", () => {
  assert.deepEqual(Model.parseEvent("superhint>>held>>SUPER,SHIFT"), { type: "held", held: ["SUPER", "SHIFT"] })
  assert.deepEqual(Model.parseEvent("superhint>>up"), { type: "up" })
  assert.deepEqual(Model.parseEvent("superhint>>ran>>65>>B>>Browser >> private"),
    { type: "ran", modmask: 65, key: "B", description: "Browser >> private" })
  assert.equal(Model.parseEvent("other>>held>>SUPER"), null)
  assert.equal(Model.parseEvent("superhint>>held>>SHIFT"), null)
  assert.equal(Model.parseEvent("superhint>>ran>>x>>B>>Browser"), null)
})

test("history: newest first, repeats collapse, HISTORY_SIZE kept", () => {
  let history = []
  const ran = (key, description) => ({ modmask: 64, key, description })
  history = Model.addHistory(history, ran("Q", "Close window"))
  history = Model.addHistory(history, ran("MINUS", "Expand window left"))
  history = Model.addHistory(history, ran("MINUS", "Expand window left"))
  assert.equal(history.length, 2)
  assert.equal(history[0].key, "MINUS")
  for (const key of ["A", "B", "C", "D", "E"]) history = Model.addHistory(history, ran(key, key))
  assert.equal(history.length, Model.HISTORY_SIZE)
  assert.equal(history[0].key, "E")
})

test("history read at startup goes behind what ran before it loaded", () => {
  const entry = (key) => ({ modmask: 64, key, description: key })
  const merged = Model.mergeHistory([entry("N"), entry("A")], [entry("A"), entry("B"), entry("C"), entry("D")])
  assert.deepEqual(merged.map((e) => e.key), ["N", "A", "B", "C"])
})

test("history fades with age, newest fully shown", () => {
  assert.equal(Model.historyOpacity(0), 1)
  const fades = [1, 2, 3].map(Model.historyOpacity)
  assert.ok(fades[0] < 1 && fades[1] < fades[0] && fades[2] < fades[1] && fades[2] > 0)
  assert.equal(Model.historyOpacity(10), Model.historyOpacity(Model.HISTORY_SIZE - 1))
})

test("descriptions translate whole or by their numbers", () => {
  assert.equal(Model.translateDescription(catalogDe, "Close window"), "Fenster schließen")
  assert.equal(Model.translateDescription(catalogDe, "Switch to workspace 7"), "Zu Arbeitsbereich 7 wechseln")
  assert.equal(Model.translateDescription(catalogDe, "Not in the catalog"), "Not in the catalog")
  assert.equal(Model.translateDescription({}, "Close window"), "Close window")
})

test("history shows the list's key names and labels", () => {
  // The config spells workspace keys as code:NN; the list has the real key.
  const view = Model.historyView(rows, [
    { modmask: 64, key: "code:10", description: "Switch to workspace 1" },
    { modmask: 65, key: "B", description: "Browser" },
    { modmask: 64, key: "code:99", description: "Not in the list" },
  ], {})
  assert.deepEqual(view[0].caps, ["1"])
  assert.equal(view[0].labelKey, "workspace")
  assert.deepEqual(view[1].caps, ["⇧", "B"])
  assert.equal(view[2].text, "Not in the list")
})

test("history from Hyprland (English) finds its row in a German list", () => {
  const view = Model.historyView(rowsDe, [
    { modmask: 64, key: "code:10", description: "Switch to workspace 1" },
    { modmask: 72, key: "TAB", description: "Next window in group" },
    { modmask: 64, key: "code:99", description: "Close window" },
  ], catalogDe)
  assert.deepEqual(shown(view), ["1 workspace", "⌥TAB nextInGroup", "W close"])
  assert.equal(view[0].text, "Zu Arbeitsbereich 1 wechseln")
})

test("history file round-trips and drops malformed entries", () => {
  const history = [{ modmask: 64, key: "Q", description: "Close window" }]
  assert.deepEqual(Model.parseHistory(Model.serialiseHistory(history)), history)
  assert.deepEqual(Model.parseHistory("not json"), [])
  assert.deepEqual(Model.parseHistory(""), [])
  assert.deepEqual(Model.parseHistory(JSON.stringify({ history: [{ key: 1 }, null, "x"] })), [])
})

test("size follows the monitor, within limits", () => {
  assert.equal(Model.monitorFactor(1080), 1)
  assert.equal(Model.monitorFactor(800), 0.85)
  assert.equal(Model.monitorFactor(2160), 1.33)
  assert.equal(Model.monitorFactor(0), 1)
})

test("font sizes follow the monitor in whole pixels, never below 1", () => {
  assert.equal(Model.fontAt(13, 1), 13)
  assert.equal(Model.fontAt(13, 1.33), 17)
  assert.equal(Model.fontAt(11, 0.85), 9)
  assert.equal(Model.fontAt(0.4, 0.85), 1)
})

test("the Hyprland side has the same modifiers and aliases", () => {
  // hypr/super-hint.lua keeps its own copy (Lua can't read this file); its
  // names, bits, order and aliases must match the model's.
  const lua = readFileSync(new URL("../hypr/super-hint.lua", import.meta.url), "utf8")
  const modifiers = [...lua.matchAll(/\{ name = "(\w+)", bit = (\d+),/g)].map((m) => [m[1], Number(m[2])])
  assert.deepEqual(modifiers, Model.MODIFIERS.map((m) => [m.name, m.bit]))
  const aliasLine = lua.match(/^local ALIASES = \{(.*)\}$/m)
  assert.ok(aliasLine, "ALIASES table not found")
  const aliases = Object.fromEntries([...aliasLine[1].matchAll(/(\w+) = "(\w+)"/g)].map((m) => [m[1], m[2]]))
  assert.deepEqual(aliases, Model.MOD_ALIASES)
})

test("columns: only what a panel needs, then shrink to fit", () => {
  // As HintPanel.widthFor measures them: padding plus columns and gaps.
  const panel = (column, fixed) => (n) => fixed + n * column + (n - 1) * 14
  const widthFor = { apps: panel(122, 30), nav: panel(145, 186), utils: panel(122, 30) }
  const fit = (counts, available) => {
    const c = Model.fitColumns(counts, available, widthFor, 10)
    return [c.apps, c.nav, c.utils]
  }
  assert.deepEqual(fit({ apps: 6, nav: 12, utils: 2 }, 1300), [2, 3, 1])
  assert.deepEqual(fit({ apps: 6, nav: 12, utils: 6 }, 1000), [1, 3, 1])
  assert.deepEqual(fit({ apps: 6, nav: 12, utils: 6 }, 900), [1, 2, 1])
  // A panel with nothing in it takes no room.
  assert.deepEqual(fit({ apps: 0, nav: 12, utils: 0 }, 700), [1, 3, 1])
})
