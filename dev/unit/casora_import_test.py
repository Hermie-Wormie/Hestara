"""Move from Casora (casora_import.py) without a running HA: names, dashboards, files, settings.

  uv run --python 3.14 --with homeassistant python dev/unit/casora_import_test.py

Casora and Hestara share one code base, so Casora's templates are the shipped Hestara bundle with the names turned back.
Everything here works on copies: the last check compares Casora's files and data before and after.
"""

from __future__ import annotations

import copy
import hashlib
import json
import os
import re
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)

from custom_components.hestara import casora_import as ci  # noqa: E402
from custom_components.hestara import template_print as tp  # noqa: E402

fails: list[str] = []


def check(name, cond, got=None):
    print(("ok   " if cond else "FAIL ") + name + ("" if cond or got is None else f" – {got!r}"))
    if not cond:
        fails.append(name)


def to_casora(x):
    text = json.dumps(x, ensure_ascii=False)
    text = re.sub("hestara", lambda m: "CASORA" if m[0].isupper() else "Casora" if m[0][0].isupper() else "casora", text, flags=re.I)
    return json.loads(text)


BASE = os.path.join(ROOT, "custom_components", "hestara")
with open(os.path.join(BASE, "panel", "hestara-templates.json"), encoding="utf-8") as fh:
    BUNDLE = json.load(fh)["templates"]
OLD = to_casora(BUNDLE)
OWN, PREFIXES = ci.own_names(BASE)


def names(**kw):
    return ci.Names(own=OWN, prefixes=PREFIXES, **kw)


# ── Names ────────────────────────────────────────────────────────────────────
n = names(entities={"sensor.casora_timers": "sensor.hestara_timers", "sensor.my_coach": "sensor.hestara_energie_coach"},
          urls={"casora-home": "hestara-home-2", "casora-home-mobile": "hestara-home-2-mobile", "wall": "hestara-wall"},
          files={"cam/door.jpg": None, "logo.png": "/local/hestara/logo-casora.png"})
for old, new in {
    '{"type":"custom:casora-nav"}': '{"type":"custom:hestara-nav"}',
    '"var(--casora-accent)"': '"var(--hestara-accent)"',
    '"window.CASORA_SETTINGS Casora"': '"window.HESTARA_SETTINGS Hestara"',
    '"casora.set_timer"': '"hestara.set_timer"',
    # Entities: Casora's own move, the user's own stay, a Casora entity the user renamed is found by the registry.
    '"input_boolean.casora_motion_badges"': '"input_boolean.hestara_motion_badges"',
    '"sensor.casora_timers"': '"sensor.hestara_timers"',
    '"sensor.casora_washing_machine"': '"sensor.casora_washing_machine"',
    '"sensor.my_coach"': '"sensor.hestara_energie_coach"',
    '"sensor.my_coach_2"': '"sensor.my_coach_2"',
    # Links: to a copied dashboard → to its copy, to another one → unchanged.
    '"/casora-home/kitchen"': '"/hestara-home-2/kitchen"',
    '"/casora-home-mobile/kitchen"': '"/hestara-home-2-mobile/kitchen"',
    '"/casora-home"': '"/hestara-home-2"',
    '"casora-home"': '"hestara-home-2"',
    '"/wall/0?edit=1"': '"/hestara-wall/0?edit=1"',
    '"/wallpaper/0"': '"/wallpaper/0"',
    '"wall"': '"wall"',
    '"/casora-guests/0"': '"/casora-guests/0"',
    '"/casora-studio"': '"/hestara-studio"',
    # Files: copied ones move, the ones that stay keep their address.
    '"/local/casora/icons/a.svg"': '"/local/hestara/icons/a.svg"',
    '"/local/casora/cam/door.jpg?v=3"': '"/local/casora/cam/door.jpg?v=3"',
    '"/local/casora/logo.png?v=3"': '"/local/hestara/logo-casora.png?v=3"',
    '"url(/api/casora/photo/kueche.jpg)"': '"url(/api/hestara/photo/kueche.jpg)"',
    '"/local/casora-own/card.js"': '"/local/casora-own/card.js"',
    '"https://example.com/casora/x.png"': '"https://example.com/casora/x.png"',
    '"media-source://media_source/local/casora/x.mp3"': '"media-source://media_source/local/casora/x.mp3"',
}.items():
    got = n.text(old)
    check(f"{old} → {new}", got == new, got)

# ── Addresses of the copies ──────────────────────────────────────────────────
check("free address", ci.target_urls(["casora-dashboard", "casora-dashboard-mobile"], {"casora-dashboard", "casora-dashboard-mobile"})
      == {"casora-dashboard": "hestara-dashboard", "casora-dashboard-mobile": "hestara-dashboard-mobile"})
got = ci.target_urls(["casora-dashboard", "casora-dashboard-mobile"], {"hestara-dashboard-mobile"})
check("taken address: desktop and phone keep matching names",
      got == {"casora-dashboard": "hestara-dashboard-2", "casora-dashboard-mobile": "hestara-dashboard-2-mobile"}, got)
got = ci.target_urls(["wall", "lovelace", "casora-wall"], set())
check("addresses without casora and the default dashboard", got == {"wall": "hestara-wall", "lovelace": "hestara-home", "casora-wall": "hestara-wall-2"}, got)

check("names in the sidebar stay different", ci.target_titles({"a": "Casora", "b": "Casora", "c": "Wall"}, {"Hestara", "Wall"})
      == {"a": "Hestara 2", "b": "Hestara 3", "c": "Wall (Hestara)"}, ci.target_titles({"a": "Casora", "b": "Casora", "c": "Wall"}, {"Hestara", "Wall"}))

# ── Dashboards ───────────────────────────────────────────────────────────────
demo = names(urls={"dashboard-casora": "dashboard-hestara"})  # example links inside the shipped templates
wrong = [k for k in OLD if demo.rename(OLD[k]) != BUNDLE.get(demo.text(k))]
check("templates get exactly the shipped names", not wrong, wrong[:5])

edited = copy.deepcopy(OLD)
edited["casora_entity"]["styles"] = {"card": [{"background": "pink"}]}
edited["my_tile"] = {"template": "casora_entity"}
old_tpl = copy.deepcopy(edited)
old_tpl["casora_default"]["name"] = "an older Casora version"  # written by Casora, not touched by the user
prints = {k: ci.casora_print(v, k) for k, v in OLD.items()}
prints["casora_default"] = ci.casora_print(old_tpl["casora_default"], "casora_default")
del prints["casora_custom"]
src = {"casora_template_fingerprint": prints, "button_card_templates": old_tpl, "views": [{"path": "home", "cards": [
    {"type": "custom:button-card", "template": "casora_room", "variables": {"image": "kueche", "name": "kueche"}}]}]}
check("a Casora dashboard is recognised", ci.is_casora(src) and not ci.is_casora(names().rename(src)))
check("one that only shows a Casora sensor is not", not ci.is_casora({"views": [{"cards": [{"entity": "sensor.casora_timers"}]}]}))
before = json.dumps(src)
new = ci.convert_dashboard(src, names(photos={"kueche": "kueche-casora"}), None)
check("the source stays as it was", json.dumps(src) == before)
check("nothing named casora is left", "casora" not in json.dumps({**new, "views": []}).lower().replace("an older casora version", "")
      or not re.search(r"casora[_-]", json.dumps(new["button_card_templates"])))
card = new["views"][0]["cards"][0]
check("a photo copied under another name is used", card["variables"] == {"image": "kueche-casora", "name": "kueche"}, card)
fresh, res = tp.refresh_dashboard(new, BUNDLE)
check("templates from an older version are renewed", (fresh or new)["button_card_templates"]["hestara_default"] == BUNDLE["hestara_default"], res["mine"])
check("templates changed by the user stay", res["mine"] == ["hestara_entity"], res["mine"])
check("the example links in Casora's own templates are Hestara's, so the copy matches what ships",
      "dashboard-casora" not in json.dumps(new["button_card_templates"]) and new["button_card_templates"]["hestara_room"] == BUNDLE["hestara_room"])
check("without a known state nothing is guessed", "hestara_custom" not in new["hestara_template_fingerprint"])
check("own templates stay", new["button_card_templates"]["my_tile"] == {"template": "hestara_entity"})

for popup in ("casora_popup_network", "casora_popup_energy"):
    cut = {popup: json.loads(json.dumps(OLD[popup]).replace("m.slice(17, -1)", "m.slice(16, -1)"))}
    cut[popup]["note"] = "changed by the user"
    got = json.dumps(ci.convert_dashboard({"button_card_templates": cut, "casora_template_fingerprint": {}, "views": []}, names(), None))
    check(f"{popup}: the fixed length follows the longer name", "m.slice(17, -1)" in got and "m.slice(16, -1)" not in got)

# ── Files ────────────────────────────────────────────────────────────────────
with tempfile.TemporaryDirectory() as cfg:
    def put(rel, data):
        path = os.path.join(cfg, *rel.split("/"))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as fh:
            fh.write(data.encode())

    def read(rel):
        with open(os.path.join(cfg, *rel.split("/")), "rb") as fh:
            return fh.read().decode()

    def state():
        out = {}
        for base in ("casora_photos", "www/casora"):
            for root, _d, files in os.walk(os.path.join(cfg, base)):
                for f in files:
                    with open(os.path.join(root, f), "rb") as fh:
                        out[os.path.join(root, f)] = hashlib.sha256(fh.read()).hexdigest()
        return out

    put("casora_photos/kueche.jpg", "casora kitchen")
    put("casora_photos/kueche-night.jpg", "casora kitchen night")
    put("casora_photos/bad.jpg", "bath")
    put("hestara_photos/kueche.jpg", "another kitchen")
    put("www/casora/rooms/flur.jpg", "hall")
    put("www/casora/icons/eigene/sofa.svg", "<svg/>")
    put("www/casora/fonts/Own-Bold.woff2", "font")
    put("www/casora/fonts/casora-fonts.json", json.dumps({"Own": ["Own-Bold.woff2"]}))
    put("www/casora/fonts/casora-fonts.css", "/* built */")
    put("www/hestara/fonts/Mine.woff2", "mine")
    put("www/hestara/fonts/hestara-fonts.json", json.dumps({"Mine": ["Mine.woff2"]}))
    put("www/casora/einstellungen.js", "window.CASORA_SETTINGS = {};")
    put("www/casora/cam/door.jpg", "still")
    put("www/casora/cam/gate.jpg", "still")
    put("www/casora/cam2/7.jpg", "still")
    put("www/casora/scripts/old.js", "x")
    put("www/casora/.DS_Store", "x")
    put("automations.yaml", "- alias: Door still\n  actions:\n    - data:\n        filename: /config/www/casora/cam/door.jpg\n"
        "- alias: Gate still\n  actions:\n    - data: {filename: /config/www/casora/cam/gate.jpg}\n    - data: {filename: \"/config/www/casora/cam2/{{ n }}.jpg\"}\n"
        "- alias: Timer\n  actions:\n    - action: casora.set_timer\n- alias: Lights\n  actions: []\n")
    put("scripts.yaml", "badges:\n  alias: Badges off\n  sequence:\n    - target: {entity_id: input_boolean.casora_motion_badges}\n")
    put("packages/heat.yaml", "template:\n  - sensor:\n      - state: \"{{ states('sensor.casora_timers') }}\"\n")
    was = state()
    plan = ci.plan_files(cfg)
    check("planning writes nothing", state() == was and not os.path.exists(os.path.join(cfg, "hestara_photos", "bad.jpg")))
    check("plan counts", (plan["photos"], plan["fonts"], plan["icons"], plan["other"]) == (3, 1, 1, 1), {k: plan[k] for k in ("photos", "fonts", "icons", "other")})
    done = ci.copy_files(cfg)
    check("photos are copied", read("hestara_photos/bad.jpg") == "bath" and read("hestara_photos/flur.jpg") == "hall")
    check("an existing photo is never overwritten", read("hestara_photos/kueche.jpg") == "another kitchen")
    check("the other one gets its own name, day and night together",
          read("hestara_photos/kueche-casora.jpg") == "casora kitchen" and read("hestara_photos/kueche-casora-night.jpg") == "casora kitchen night")
    check("the dashboards learn the new name", done["names"]["photos"] == {"kueche": "kueche-casora"}, done["names"])
    check("icons and settings file", read("www/hestara/icons/eigene/sofa.svg") == "<svg/>" and read("www/hestara/einstellungen.js") == "window.HESTARA_SETTINGS = {};")
    check("fonts join the ones already there", json.loads(read("www/hestara/fonts/hestara-fonts.json")) == {"Mine": ["Mine.woff2"], "Own": ["Own-Bold.woff2"]}
          and "/local/hestara/fonts/Own-Bold.woff2" in read("www/hestara/fonts/hestara-fonts.css"))
    check("a folder an automation writes to stays", not os.path.exists(os.path.join(cfg, "www", "hestara", "cam")) and not os.path.exists(os.path.join(cfg, "www", "hestara", "cam2"))
          and all(done["names"]["files"].get(k, 0) is None for k in ("cam/door.jpg", "cam/gate.jpg", "cam2/7.jpg", "cam2/")), done["names"]["files"])
    check("scripts and hidden files are left out", not os.path.exists(os.path.join(cfg, "www", "hestara", "scripts")) and not os.path.exists(os.path.join(cfg, "www", "hestara", ".DS_Store")))
    again = ci.copy_files(cfg)
    check("a second run copies nothing and uses the same names", again["copied"] == 0 and again["names"]["photos"] == {"kueche": "kueche-casora"}, again)
    check("what else names Casora is listed", ci.find_mentions(cfg) == [
        {"kind": "automation", "name": "Door still"}, {"kind": "automation", "name": "Gate still"}, {"kind": "automation", "name": "Timer"},
        {"kind": "script", "name": "Badges off"}, {"kind": "file", "name": "packages/heat.yaml"}], ci.find_mentions(cfg))
    check("Casora's files are unchanged", state() == was)

# ── Settings ─────────────────────────────────────────────────────────────────
ident = names()
got = ci.merge_store("settings", {"waste": {"sensor": "sensor.casora_timers"}, "media": {"a": 1}, "welcome": {"seen": "x"}, "umzug": {"done": []}},
                     {"media": {"a": 2}, "welcome": {"seen": "y"}}, names(entities={"sensor.casora_timers": "sensor.hestara_timers"}))
check("settings fill what is empty, Hestara's own win",
      got == ({"waste": {"sensor": "sensor.hestara_timers"}, "media": {"a": 2}, "welcome": {"seen": "y"}}, ["waste"], ["media"]), got)
check("the same value is not a conflict", ci.merge_store("settings", {"media": {"a": 1}}, {"media": {"a": 1}}, ident) == (None, [], []))
got = ci.merge_store("tanken", {"key": "k", "radius": 5.0, "cars": {"d": {"fuel": "e10"}}, "last_request": 99.0, "home_fuels": ["e10"]},
                     {"key": None, "radius": 5.0, "cars": {}, "last_request": 0.0, "home_fuels": ["diesel"]}, ident)
check("fuel prices: key and cars come along, own fuels stay",
      got == ({"key": "k", "radius": 5.0, "cars": {"d": {"fuel": "e10"}}, "last_request": 0.0, "home_fuels": ["diesel"]}, ["key", "cars"], ["home_fuels"]), got)
got = ci.merge_store("live_activity", {"targets": ["notify.phone"], "devices": {"x": True}, "active": {"x": {}}, "log": [1]}, None, ident)
check("live activities: the choice, not what is running", got == ({"targets": ["notify.phone"], "devices": {"x": True}}, ["targets", "devices"], []), got)
check("nothing in Casora: nothing to do", ci.merge_store("charging", None, {"key": "k"}, ident) == (None, [], []))
got = ci.merge_options({"price_kwh": 0.3, "update_push": ["notify.a"], "beta_updates": True, "update_token": "t", "ai_task_entity": "ai_task.x"},
                       {"price_kwh": 0.4}, ident)
check("options of the integration", got == ({"price_kwh": 0.4, "update_push": ["notify.a"], "ai_task_entity": "ai_task.x"}, ["ai_task_entity", "update_push"], ["price_kwh"]), got)

print()
if fails:
    print(len(fails), "FAILED")
    sys.exit(1)
print("ok casora_import_test")
