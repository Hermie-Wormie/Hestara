#!/usr/bin/env python3
"""Legt Hestaras eigene Kartenvorlagen über das Vorlagen-Paket des Panels.

    python3 tools/build-templates.py

Quelle: dashboards/hestara/button_card_templates.json – Hestaras Karten (Drucker,
Aquarium, Auto, Wäsche …) und die angepassten, deutschen Fassungen der
Hestara-Vorlagen. Gleichnamige Vorlagen im Paket werden ersetzt, neue ergänzt.
Mehrfach ausführen ist unschädlich. Ohne diesen Schritt bekämen neue und
importierte Dashboards nur die englischen Original-Vorlagen – Hestara-Kacheln
wären dort kaputt.
"""
import json
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "dashboards/hestara/button_card_templates.json")
OUT = os.path.join(ROOT, "custom_components/hestara/panel/hestara-templates.json")

overlay = json.load(open(SRC, encoding="utf-8"))

import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from template_checks import fixed_ids  # noqa: E402
import json_lines  # noqa: E402
from phone_room_badges import derive as derive_phone_room, write_source  # noqa: E402

# Raumseite am Handy = Raum-Kopf am Desktop: hestara_mobile_sensor_chips folgt hestara_room
# (tools/phone_room_badges.py) – auch in der Quelle, damit beide nie auseinanderlaufen.
if derive_phone_room(overlay):
    write_source(overlay, SRC)
    print("hestara_mobile_sensor_chips aus hestara_room nachgezogen")

bundle = json.load(open(OUT, encoding="utf-8"))
personal = fixed_ids(overlay) + fixed_ids({k: v for k, v in bundle["templates"].items() if k not in overlay})
if personal:
    raise SystemExit("Feste Entitäten in Vorlagen (auf null/[] setzen oder über den Finder lösen):\n  "
                     + "\n  ".join(personal))
tpl = bundle["templates"]
# Aus Hestara entfernt (Plex 27.09.2026, Altlasten 01.10.2026) – auch aus dem Paket nehmen.
REMOVED = ("hestara_badge_plex", "hestara_plex_recently_added", "hestara_popup_plex", "hestara_popup_recently_added",
           # Altlasten (01.10.2026): Kontakt (alt) → hestara_popup_contacts; Aquarien-Übersicht und
           # Aquarium-Licht → hestara_popup_aquarium_tank (die Kacheln hestara_aquarium/_light leiten um);
           # Saugroboter/Geschirrspüler (alt, ohne Kachel) → _hestaraVac in hestara_vacuum, hestara_popup_dishwasher.
           "hestara_popup_contact", "hestara_popup_aquarium", "hestara_popup_aquarium_light",
           "hestara_popup_vacuum", "hestara_popup_geschirrspueler",
           # Phone hub popup (26.10.63): its content moved into the group badges' tap action in the same
           # release, so no released template or card ever named it.
           "hestara_popup_phone_hub")
for name in REMOVED:
    tpl.pop(name, None)
# Leistung 1.3: das Bündel steckt in jeder Dashboard-Konfiguration (wird bei jedem Laden übertragen
# und geparst). Darum ausgeliefert ohne Kommentarzeilen/Einrückung in den JS-Ausdrücken (Quelle bleibt
# lesbar) und ohne doppelte icon_tap_action (tools/js_schlank.py, dev/unit/vorlagen_schlank_test.py).
from js_schlank import schlank_vorlage  # noqa: E402


def _ohne_icon_doppel(alle: dict) -> dict:
    """icon_tap_action weglassen, wenn sie dasselbe Popup öffnet wie tap_action: ohne eigene
    Symbol-Aktion löst ein Tipp aufs Symbol die tap_action der Kachel aus (button-card). „Dasselbe“ =
    gleich bis auf popup_styles (die Symbol-Kopien hingen dort hinterher). Nicht, wenn eine erbende
    Vorlage tap_action ändert, ohne icon_tap_action zu setzen – deren Symbol bliebe sonst nicht gleich."""
    def ohne_stil(a):
        if not isinstance(a, dict):
            return a
        a = dict(a)
        if isinstance(a.get("hestara_popup"), dict):
            a["hestara_popup"] = {k: v for k, v in a["hestara_popup"].items() if k != "popup_styles"}
        return a
    eltern = {k: ([v.get("template")] if isinstance(v.get("template"), str) else list(v.get("template") or []))
              for k, v in alle.items() if isinstance(v, dict)}
    def vorfahren(k, seen=()):
        out = []
        for p in eltern.get(k, []):
            if p in alle and p not in seen:
                out += [p] + vorfahren(p, seen + (p,))
        return out
    weg = []
    for k, v in alle.items():
        if not isinstance(v, dict) or "icon_tap_action" not in v or "tap_action" not in v:
            continue
        if ohne_stil(v["icon_tap_action"]) != ohne_stil(v["tap_action"]):
            continue
        if any(k in vorfahren(c) and "tap_action" in alle[c] and "icon_tap_action" not in alle[c]
               for c in alle if isinstance(alle[c], dict)):
            continue
        weg.append(k)
    out = dict(alle)
    for k in weg:
        out[k] = {kk: vv for kk, vv in alle[k].items() if kk != "icon_tap_action"}
    return out


added = [k for k in overlay if k not in tpl]
changed = [k for k in overlay if k in tpl and tpl[k] != overlay[k]]
tpl.update(schlank_vorlage(_ohne_icon_doppel(overlay)))
tmp = OUT + ".tmp"
with open(tmp, "w", encoding="utf-8") as fh:
    fh.write(json_lines.dumps(bundle))  # one template per line (#263)
os.replace(tmp, OUT)
print(f"{len(tpl)} Vorlagen: {len(added)} neu, {len(changed)} ersetzt")


# Namensliste für die Umstellung Hemma → Hestara (Import, Dienst hestara.umstellen,.
# Übergangsschicht): welche Entitäten Hestara gehören und deshalb mit umbenannt
# werden. Alles andere mit „hemma“ im Namen (eigene Pakete) bleibt unangetastet.
import re as _re
pkg = open(os.path.join(ROOT, "custom_components/hestara/helfer.yaml"), encoding="utf-8").read()
eigene = sorted(set(_re.findall(r"^  (hestara_\w+):", pkg, _re.M)))
ki = open(os.path.join(ROOT, "custom_components/hestara/ki.py"), encoding="utf-8").read()
eigene += sorted(set(_re.findall(r'"object": "(hestara_\w+)"', ki)))
ziel = os.path.join(ROOT, "custom_components/hestara/panel/umbenennung.json")
with open(ziel, "w", encoding="utf-8") as fh:
    json.dump({"eigene": eigene, "praefixe": ["hestara_motion_"]}, fh, ensure_ascii=False, indent=1)
print(f"umbenennung.json: {len(eigene)} eigene Entitäten")
