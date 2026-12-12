-- Super Hint, Hyprland side.
--
-- Loaded from ~/.config/hypr/hyprland.lua by the lines in
-- hypr/hyprland-line.lua (install.sh prints them; uninstall.sh removes them).
-- Their require_optional skips quietly when this file is missing (repo moved,
-- uninstalled), where a plain require would stop the whole config loading.
--
-- It only reports facts, as Hyprland custom events, which reach the
-- kris.super-hint shell plugin in order on Hyprland's event socket as
-- "custom>>superhint>>...":
--
--   superhint>>held>>SUPER,SHIFT            Super is held, with these modifiers
--   superhint>>up                           Super was let go
--   superhint>>ran>>MODMASK>>KEY>>TEXT      a Super binding ran (its description
--                                           last, so ">>" inside it is harmless)
--
-- It never consumes a key and never runs anything but those events: no
-- submap, no process per key (v1's show/hide scripts raced each other and
-- left the hint stuck open).

require("default.hypr.helpers")

-- The four modifiers, once: Hyprland's mask bit, the XKB keycodes (evdev + 8)
-- of the keys, and their keysyms. Super first; the others in the order "held"
-- lists them.
local MODIFIERS = {
  { name = "SUPER", bit = 64, keycodes = { 133, 134 }, keysyms = { "Super_L", "Super_R" } },
  { name = "SHIFT", bit = 1, keycodes = { 50, 62 }, keysyms = { "Shift_L", "Shift_R" } },
  { name = "CTRL", bit = 4, keycodes = { 37, 105 }, keysyms = { "Control_L", "Control_R" } },
  { name = "ALT", bit = 8, keycodes = { 64, 108 }, keysyms = { "Alt_L", "Alt_R" } },
}

-- Other spellings of a modifier's name in configs (as SuperHintModel.js has them).
local ALIASES = { CONTROL = "CTRL" }

local BY_NAME = {}       -- name -> its entry above
local MODIFIER_BITS = {} -- name or alias -> bit
local WATCHED = {}       -- keycodes of the four; no other key is looked at
for _, modifier in ipairs(MODIFIERS) do
  BY_NAME[modifier.name] = modifier
  MODIFIER_BITS[modifier.name] = modifier.bit
  for _, keycode in ipairs(modifier.keycodes) do WATCHED[keycode] = true end
end
for alias, name in pairs(ALIASES) do MODIFIER_BITS[alias] = MODIFIER_BITS[name] end

local function send(data)
  hl.dispatch(hl.dsp.event("superhint>>" .. data))
end

-- ---------------------------------------------------------------- held keys

local down = {}
local super_sent = false
local last_sent = ""

local function held_set(is_down)
  local names = { "SUPER" }
  for i = 2, #MODIFIERS do
    if is_down(MODIFIERS[i].name) then names[#names + 1] = MODIFIERS[i].name end
  end
  return table.concat(names, ",")
end

local function name_down(name)
  for _, keycode in ipairs(BY_NAME[name].keycodes) do
    if down[keycode] then return true end
  end
  return false
end

-- Each key event arrives twice (seen live), and Shift, Ctrl and Alt are
-- pressed all day without Super. So send only while Super matters, and only
-- when what is held really changed.
hl.on("input.keyboard.key", function(keycode, _timestamp, state)
  if not WATCHED[keycode] then return end
  down[keycode] = (state == 1)

  local super_now = name_down("SUPER")
  if not super_now and not super_sent then return end

  if super_now then
    local set = held_set(name_down)
    if set == last_sent then return end
    send("held>>" .. set)
    last_sent = set
  else
    send("up")
    last_sent = ""
  end
  super_sent = super_now
end)

-- The shell's watchdog asks this every second while the hint shows, so a lost
-- release (VT switch, keyboard unplugged mid-hold) cannot leave it up. Reached
-- with Hyprland.dispatch("kris_super_hint_state()"): no process.

local function really_down(name)
  for _, keysym in ipairs(BY_NAME[name].keysyms) do
    if hl.is_key_down(keysym) then return true end
  end
  return false
end

function kris_super_hint_state()
  if really_down("SUPER") then
    return hl.dsp.event("superhint>>held>>" .. held_set(really_down))
  end
  down, super_sent, last_sent = {}, false, ""
  return hl.dsp.event("superhint>>up")
end

-- ---------------------------------------------------------------- history
--
-- Every binding with a description that uses Super gets a silent twin on the
-- same keys that only reports it ran. The real binding is made exactly as
-- before. The twin copies every option that decides when the real one fires
-- (release, repeating, long press, device, ...), so it fires when it does; it
-- is non-consuming, so whether the key reaches the app is still the real
-- binding's call. It has no description, so the keybindings menu and
-- `omarchy-menu-keybindings` skip it.
--
-- o.rebind, o.bind_hold and a user's unbind-then-bind all go through o.bind,
-- so they are covered; unbinding a chord removes both. Bindings Omarchy makes
-- with hl.bind directly never show in history.

local function split_keys(keys)
  local modmask, key = 0, ""
  for part in string.gmatch(tostring(keys or ""), "[^+]+") do
    local value = part:gsub("^%s+", ""):gsub("%s+$", "")
    local bit = MODIFIER_BITS[string.upper(value)]
    if bit then
      modmask = modmask | bit
    else
      key = value
    end
  end
  return modmask, key
end

local function recordable(modmask, key, description, options)
  if not description or description == "" then return false end
  if modmask & MODIFIER_BITS.SUPER == 0 then return false end
  -- Mouse buttons and wheel ("mouse:272", "mouse_down"); the plugin's
  -- SuperHintModel.isMouseKey reads Omarchy's names for them the same way.
  if key == "" or string.lower(key):find("mouse", 1, true) then return false end
  if options.click or options.drag then return false end
  return true
end

local original_bind = o.bind

o.bind = function(keys, description, dispatcher, options)
  local result = original_bind(keys, description, dispatcher, options)

  local opts = options or {}
  local modmask, key = split_keys(keys)
  if recordable(modmask, key, description, opts) then
    local twin = {}
    for name, value in pairs(opts) do
      if name ~= "description" and name ~= "desc" then twin[name] = value end
    end
    twin.non_consuming = true
    twin.transparent = true

    local text = tostring(description):gsub("[\r\n]+", " ")
    local message = "ran>>" .. modmask .. ">>" .. key .. ">>" .. text
    hl.bind(keys, function() send(message) end, twin)
  end

  return result
end

-- ---------------------------------------------------------------- surface
--
-- The overlay maps a fresh layer surface on each Super press; without this it
-- would get Hyprland's layer fade or slide every time (Omarchy's own rule in
-- default/hypr/apps/omarchy-shell.lua lists only its own namespaces).
hl.layer_rule({ match = { namespace = "^kris-super-hint$" }, no_anim = true, animation = "none" })
