"""Texts from the integration that people read: nobody outside Germany gets German by accident.

  uv run --python 3.14 --with homeassistant python dev/unit/visible_texts_test.py

1. Log messages are English.
2. Messages for the Studio (send_error) are English like the Studio itself, and every language translates them.
3. Messages of the AI features for the dashboard are German like the dashboard; every phrases file translates them.
4. The notice about missing helpers and the names of the fuel price sensors follow Home Assistant's language.
"""

from __future__ import annotations

import ast
import glob
import json
import os
import re
import sys
from types import SimpleNamespace

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)
CC = os.path.join(ROOT, "custom_components", "hestara")

from custom_components.hestara import ai_jobs, helfer, ki, tanken  # noqa: E402

FAILS: list[str] = []
GERMAN = re.compile(r"[äöüß]|\b(der|das|den|dem|und|oder|nicht|nichts|kein|keine|keinen|ist|sind|wurde|wird|ein|eine|mit|von|vom|"
                    r"zum|zur|aus|auf|bei|noch|neu|alte|eigene|eigenes|zu viele|gefunden|geladen|abgelehnt|Abruf|Auffrischen|"
                    r"Antwort|Verbindung|Vorlage|Vorlagen|Karte|entfernt|entfernen|umgestellt|Sicherung|Zutat|Dateien|"
                    r"Ablauf|Heizungs|Energie|Doktor|Rad|fehlgeschlagen|braucht)\b", re.I)
NAMES = re.compile(r"Tankerkönig")  # proper names


def check(cond, msg):
    if not cond:
        FAILS.append(msg)
        print("FAIL:", msg)


def load(*parts):
    with open(os.path.join(CC, *parts), encoding="utf-8") as fh:
        return json.load(fh)


def text_of(node) -> str | None:
    """Text of a string or f-string; a value in it becomes {}."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(v.value if isinstance(v, ast.Constant) else "{}" for v in node.values)
    return None


def german(text: str) -> bool:
    return bool(GERMAN.search(NAMES.sub("", text)))


def calls(path):
    with open(path, encoding="utf-8") as fh:
        for node in ast.walk(ast.parse(fh.read())):
            if isinstance(node, ast.Call):
                yield node, ast.unparse(node.func)


check(german("Keine Antwort der KI") and german("Hestara: alte Ressource %s entfernt"), "detector finds German")
check(not german("Hestara: could not remove %s") and not german("Tankerkönig rejected the key"), "detector leaves English alone")

# 1. Log messages
logs = 0
for path in sorted(glob.glob(os.path.join(CC, "*.py"))):
    for node, func in calls(path):
        if func.startswith("_LOGGER.") and node.args and (text := text_of(node.args[0])):
            logs += 1
            check(not german(text), f"log message in German: {os.path.basename(path)}:{node.lineno} {text[:80]}")
check(logs > 80, f"log messages found ({logs})")

# 2. Studio messages
PANEL = {name[:-5]: load("translations", "panel", name)["exact"]
         for name in sorted(os.listdir(os.path.join(CC, "translations", "panel"))) if name != "en.json"}
studio = set(ki.STUDIO_ERRORS.values())
for name in ("settings.py", "kachelart.py"):
    for node, func in calls(os.path.join(CC, name)):
        text = text_of(node.args[2]) if func == "connection.send_error" and len(node.args) > 2 else (
            text_of(node.args[0]) if func == "ValueError" and node.args else None)
        if not text:
            continue
        check(not german(text), f"Studio message in German: {name}:{node.lineno} {text}")
        if ast.unparse(node.args[1]) in ("'not_set_up'", "'weak_ai'", "'no_wish'", "'too_big'", "'bad_card'", "'bad_json'", "'bad_ops'") \
                if func == "connection.send_error" else text.startswith("The AI"):
            studio.add(text)
for mod in ("charging.py", "tanken.py"):
    cls = {"charging.py": "ChargingError", "tanken.py": "TankenError"}[mod]
    for node, func in calls(os.path.join(CC, mod)):
        if func == cls and ast.unparse(node.args[0]) == "'format'":
            studio.add(text_of(node.args[1]))
check(len(studio) >= 14, f"Studio messages found ({len(studio)})")
check(len(PANEL) == 9, f"Studio languages found ({len(PANEL)})")
for text in sorted(studio):
    check(not german(text), f"Studio message in German: {text}")
    for lang, table in PANEL.items():
        check(text in table, f"no {lang} translation for the Studio: {text}")
check(ki.studio_error(ValueError(ki.NO_AI)) == "No AI set up (Settings → AI tasks)", "missing AI in English for the Studio")
check(ki.studio_error(RuntimeError("quota exceeded")) == "quota exceeded", "messages of other integrations pass unchanged")

# 3. Dashboard messages
dash = {ki.NO_AI, ai_jobs.TIMEOUT, ai_jobs.FULL, ai_jobs.CANCELLED, ai_jobs.GONE, ai_jobs.LOST}
check({ki.NO_AI, ai_jobs.TIMEOUT, ai_jobs.FULL, ai_jobs.CANCELLED, ai_jobs.GONE, ai_jobs.LOST} == set(ki.STUDIO_ERRORS),
      "every message of the AI jobs has a Studio version")
for node, func in calls(os.path.join(CC, "ki.py")):
    if func == "ValueError" and node.args and (text := text_of(node.args[0])) and german(text):
        dash.add(text)
check("Keine Antwort der KI" in dash, "messages of the AI features found")
dash.add("Im Energie-Dashboard ist kein Netzbezug eingerichtet.")
with open(os.path.join(CC, "ki.py"), encoding="utf-8") as fh:
    check("Im Energie-Dashboard ist kein Netzbezug eingerichtet." in fh.read(), "grid message still the same text")
for name in sorted(os.listdir(os.path.join(CC, "translations", "dashboard", "phrases"))):
    if name == "de.json":
        continue
    table = load("translations", "dashboard", "phrases", name)["exact"]
    for text in sorted(dash):
        check(text in table, f"no {name[:-5]} phrase for the dashboard: {text}")

# 4. Helper notice and sensor names
LANGS = sorted(n[:-5] for n in os.listdir(os.path.join(CC, "translations")) if n.endswith(".json"))
check(len(LANGS) == 10, f"languages found ({LANGS})")
for lang in LANGS:
    text = helfer.failed_text(lang, ["input_boolean.hestara_a"])
    check("`input_boolean.hestara_a`" in text, f"{lang}: helper named in the notice")
    check((text.startswith(helfer.FAILED["de"])) == (lang == "de"), f"{lang}: notice in this language: {text}")
check(helfer.failed_text("en", ["x"]).startswith("Hestara could not create"), "English notice")
check(helfer.failed_text("en-GB", ["x"]) == helfer.failed_text("en", ["x"]), "regional variant of a language")
check(helfer.failed_text("ja", ["x"]) == helfer.failed_text("en", ["x"]), "unknown language falls back to English")

home = tanken.TankenSensor(SimpleNamespace(), "u1", {"home": True, "fuel": "e10"})
car = tanken.TankenSensor(SimpleNamespace(), "u2", {"name": "Testauto", "fuel": "diesel"})
check((home.entity_id, car.entity_id) == ("sensor.hestara_tanken_zuhause_e10", "sensor.hestara_tanken_testauto_diesel"),
      "entity IDs unchanged")
names = {}
for lang in LANGS:
    table = load("translations", lang + ".json")["entity"]["sensor"]
    names[lang] = [table[s.translation_key]["name"].format(**s.translation_placeholders) if s.translation_key in table else ""
                   for s in (home, car)]
    check(all(names[lang]), f"{lang}: names of the fuel price sensors")
    check("E10" in names[lang][0] and "Testauto" in names[lang][1] and "Diesel" in names[lang][1], f"{lang}: {names[lang]}")
check(home.has_entity_name and car.has_entity_name, "Home Assistant translates the names")
check(names["de"] == ["Zuhause günstigster Preis E10", "Testauto günstigster Preis Diesel"], "German names unchanged")
check(not any(german(n) for n in names["en"]), f"English names: {names['en']}")

if FAILS:
    sys.exit(f"{len(FAILS)} failed")
print("ok visible_texts_test")
