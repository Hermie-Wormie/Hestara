"""Phone room page = room header on the desktop: derive the badge row from hestara_room (05.10.2026).

    python3 tools/phone_room_badges.py          # writes dashboards/hestara/button_card_templates.json
    python3 tools/phone_room_badges.py --check  # check only (returns 1 when out of date)

build-templates.py calls derive() before building, so the two templates stay equal by themselves.

The row rooms_row in hestara_mobile_sensor_chips (phone room page) gets exactly the cards of
hestara_room's top badge row (custom_fields.badges), the sub-rows room_sub_<kind> the cards of the
desktop sub-rows (badges_climate, badges_security …). Instead of the room card's variables they
read variables.hestara_rv – the desktop room's variables, which window.hestaraPhoneRoom.vars()
delivers at runtime (hestara-core.js, WS hestara/phone_room_badges).

Deliberately different from the desktop:
  - Scenes: no badge, the phone room page has an area of its own for them.
  - Media opens its popup like on the desktop (#64).
  - Group badges open their sub-row per device (ll-custom hestara_phone_row,
    window._hestaraFilter.setRow) instead of via the shared helper hestara_expanded_row – otherwise
    a tap on the wall tablet opened the row on the phone and vice versa.
  - Motion (room_chips[<room>].motion_entity, phone only) is the last badge.
  - Security gets place: room (sub-line „Automatisch“ = spelled out as in a room).
"""

from __future__ import annotations

import copy
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "dashboards/hestara/button_card_templates.json")

CHIPS = "hestara_mobile_sensor_chips"
ROW = "rooms_row"
RV = "const _rv = variables.hestara_rv || {}; "
FILTER = "input_select.hestara_mobile_filter"

# Group badge → kind of sub-row (as hestara_expanded_row on the desktop) → desktop field.
GROUPS = {
    "hestara_badge_security_group": "security",
    "hestara_badge_climate_group": "climate",
    "hestara_badge_light_group": "lights",
    "hestara_badge_presence_group": "presence",
    "hestara_badge_media_group": "media",
    "hestara_badge_energy_group": "energy",
}
SUBS = {"climate": "badges_climate", "security": "badges_security", "lights": "badges_lights",
        "presence": "badges_presence", "energy": "badges_energy", "media": "badges_media"}
SUB_IDS = ["room_sub_" + k for k in SUBS]


def _tx(s):
    """[[[ … variables … ]]] of the room header → the same via variables.hestara_rv."""
    if not isinstance(s, str) or not s.lstrip().startswith("[[["):
        return s
    at = s.index("[[[") + 3
    body = s[at:]
    body = body.replace("this._config?.name", "_rv._name")
    # On the phone the room pages sit in the home view: without the card, hestaraHasSec does not count
    # the house's doors and windows there and hestaraHouseContactsOf lists none (Home only, #39).
    body = body.replace("hestaraHasSec(variables,user,this)", "hestaraHasSec(variables,user)")
    body = re.sub(r"(hestaraHouseContactsOf\(hass,variables,'(?:door|window)',user),this\)", r"\1)", body)
    # Covers in security (#76): Home only, so never on a phone room page.
    body = body.replace("_hestaraSecCovers.show(states,hass,user,variables,this)", "_hestaraSecCovers.show(states,hass,user,variables)")
    # Detectors in security (#209): a phone room page is a room, though it sits in the home view.
    body = body.replace("(window.hestaraOnHomeView && window.hestaraOnHomeView(this) ? 'home' : 'room')", "'room'")
    body = re.sub(r"(?<![\w.$])variables(?![\w$])", "_rv", body)
    return "[[[ " + RV + body.lstrip(" ")


def _deep(x):
    if isinstance(x, dict):
        return {k: _deep(v) for k, v in x.items()}
    if isinstance(x, list):
        return [_deep(v) for v in x]
    return _tx(x)


def _row_cards(room: dict) -> list:
    out = []
    for c in room["custom_fields"]["badges"]["card"]["cards"]:
        if c.get("template") == "hestara_badge_scene_group":
            continue   # scenes: an area of their own on the phone room page
        c = _deep(copy.deepcopy(c))
        kind = GROUPS.get(c.get("template"))
        if kind == "energy":
            subs = ("[[[ " + RV + "let s = false; for (let i = 1; i <= 8; i++) if (_rv['energy_entity_' + i]) s = true; ")
            c["tap_action"] = {
                # Without sub-badges straight to the energy popup (as hestara_badge_energy_group).
                "action": subs + "return s ? 'fire-dom-event' : (window.hestaraPopupAction ? window.hestaraPopupAction() : 'more-info'); ]]]",
                "hestara_phone_row": subs + "return s ? 'energy' : null; ]]]",
                "haptic": "light",
            }
        elif kind == "media":
            pass   # media opens its popup (hestara_popup_media, #64), as on the desktop
        elif kind == "lights":
            # Issue 119, „Tap on badges: Switch“: a tap switches the room's lamp when the badge has no sub-row of
            # lamps (service and data from hestara_badge_light_group; 01-basis.js hestaraLightBadgeTapFrom with the
            # desktop room's variables, as the badge's own above), holding opens the popup; with a row of lamps
            # the tap opens it as by default (owner, „Variante 1“).
            c["tap_action"] = {
                "action": "[[[ " + RV + "return window.hestaraLightBadgeTapFrom && window.hestaraLightBadgeTapFrom(states, hass, _rv, "
                          "_rv.light_rooms_auto === true && !_rv.light_entity_1 && !_rv.light_group_entity) ? 'call-service' : 'fire-dom-event'; ]]]",
                "hestara_phone_row": kind, "haptic": "light"}
        elif kind:
            c["tap_action"] = {"action": "fire-dom-event", "hestara_phone_row": kind, "haptic": "light"}
        if kind == "security":
            # The phone room page sits in the view „home“ – it is still a room
            # (security „Automatisch“ = spelled out, 07.10.2026).
            c.setdefault("variables", {})["place"] = "room"
        if c.get("type") == "custom:hestara-custom-badges":
            # Own badges (#53): "go to room" sets the phone's filter instead of navigating.
            c["place"] = "phone"
        out.append(c)
    return out


# Wrap option of the badge row (badges_wrap, #53): the phone room page wraps like the desktop header.
WRAP_KEYS = ("display", "flex-wrap", "row-gap")


def _row_layout(room: dict, row: dict) -> None:
    lay = room["custom_fields"]["badges"]["card"].get("layout") or {}
    target = row.setdefault("layout", {})
    for k in WRAP_KEYS:
        if k in lay:
            target[k] = _tx(lay[k])
        else:
            target.pop(k, None)


def _sub_display(kind: str) -> str:
    return ("[[[\n  // Unter-Reihe der Sammel-Badge, je Gerät aufgeklappt (hestara-core.js, _hestaraFilter.setRow).\n"
            f"  const f = states['{FILTER}'];\n"
            "  const r = variables.hestara_rv;\n"
            "  if (!r || !String(f?.state || '').startsWith('room_')) return 'none';\n"
            f"  return f?.attributes?.hestara_row === '{kind}' ? 'block' : 'none';\n]]]\n")


ROW_DISPLAY = ("[[[\n  // Raumseite: dieselben Badges wie im Raum-Kopf am Desktop (variables.hestara_rv).\n"
               f"  const f = states['{FILTER}']?.state ?? 'all';\n"
               "  const r = variables.hestara_rv;\n"
               "  return (String(f).startsWith('room_') && r && r._any) ? 'block' : 'none';\n]]]\n")
ROW_MARGIN = ("[[[\n  // Mit offener Unter-Reihe rückt sie dicht an, der Abstand zu den Kacheln folgt unter ihr.\n"
              f"  return states['{FILTER}']?.attributes?.hestara_row\n"
              "    ? '0 0 var(--hestara-badge-subrow-gap-mobile, 10px) 0 !important'\n"
              "    : '0 0 var(--hestara-room-badges-gap-mobile, 24px) 0 !important';\n]]]\n")

RV_VAR = ("[[[\n  // Variablen des Desktop-Raums für die Raumseite (hestara-core.js, window.hestaraPhoneRoom).\n"
          f"  const f = states['{FILTER}']?.state;\n"
          "  return window.hestaraPhoneRoom ? window.hestaraPhoneRoom.vars(f, variables.room_chips) : null;\n]]]\n")


def derive(templates: dict) -> bool:
    """Bring hestara_mobile_sensor_chips up to date with hestara_room. True if something changed."""
    room, chips = templates["hestara_room"], templates[CHIPS]
    before = json.dumps(chips, sort_keys=True, ensure_ascii=False)
    cf = chips["custom_fields"]
    row = cf[ROW]["card"]
    motion = [c for c in row["cards"] if c.get("icon") == "mdi:motion-sensor"]
    for m in motion:
        es = m.get("extra_styles", "")
        if isinstance(es, str) and ":host{order:99;}" not in es:
            m["extra_styles"] = es.replace("return (hide ?", "return ':host{order:99;}\\n' + (hide ?", 1)
    row["cards"] = _row_cards(room) + motion
    _row_layout(room, row)

    # Sub-rows, after the row in this order.
    for k in [k for k in cf if k.startswith("room_sub_")]:
        del cf[k]
    for kind, field in SUBS.items():
        sub = _deep(copy.deepcopy(room["custom_fields"][field]))
        card = sub["card"]
        if isinstance(card.get("layout"), dict):
            card["layout"]["grid-column-gap"] = "var(--hestara-mobile-chip-gap, 16px)"
            card["card_mod"] = copy.deepcopy(row.get("card_mod"))
        cf["room_sub_" + kind] = sub

    # Styles: row as before, badge order as in the room header (badge_order).
    st = chips["styles"]["custom_fields"]
    base = [e for e in st[ROW] if not any(k.startswith("--hestara-badge-order-") for k in e)]
    order = [{k: _tx(v)} for e in room["styles"]["card"] for k, v in e.items()
             if k.startswith("--hestara-badge-order-")]
    for e in base:
        if "display" in e:
            e["display"] = ROW_DISPLAY
        if "margin" in e:
            e["margin"] = ROW_MARGIN
    st[ROW] = base + order
    for k in [k for k in st if k.startswith("room_sub_")]:
        del st[k]
    for kind in SUBS:
        sub_st = copy.deepcopy(st[ROW])
        for e in sub_st:
            if "display" in e:
                e["display"] = _sub_display(kind)
            if "margin" in e:
                e["margin"] = "0 0 var(--hestara-room-badges-gap-mobile, 24px) 0 !important"
        st["room_sub_" + kind] = sub_st

    # Soft edges, swiping, no scrollbar for the sub-rows too.
    es = chips.get("extra_styles", "")
    if "#room_sub_" not in es:
        def widen(m):
            suffix = m.group(1)
            return "#rooms_row" + suffix + "".join("," + "#" + i + suffix for i in SUB_IDS)
        es = re.sub(r"#rooms_row((?:\s*>\s*\*|::-webkit-scrollbar|\[data-cs-fade=\"[^\"]*\"\])?)(?=[{,])", widen, es)
        chips["extra_styles"] = es

    v = chips.setdefault("variables", {})
    v["hestara_rv"] = RV_VAR
    return json.dumps(chips, sort_keys=True, ensure_ascii=False) != before


def write_source(templates: dict, path: str) -> None:
    """Write the template source as the maintainer formats it: indent 2, one final newline (CLAUDE.md)."""
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(templates, ensure_ascii=False, indent=2) + "\n")


def main() -> int:
    with open(SRC, encoding="utf-8") as fh:
        data = json.load(fh)
    changed = derive(data)
    if "--check" in sys.argv:
        if changed:
            print("hestara_mobile_sensor_chips ist nicht auf dem Stand von hestara_room – python3 tools/phone_room_badges.py")
            return 1
        print("Handy-Raum-Badges: aktuell")
        return 0
    if changed:
        write_source(data, SRC)
        print("hestara_mobile_sensor_chips aus hestara_room nachgezogen")
    else:
        print("Handy-Raum-Badges: aktuell")
    return 0


if __name__ == "__main__":
    sys.exit(main())
