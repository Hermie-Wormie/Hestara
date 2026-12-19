"""Move from Casora: what a copy looks like (names, dashboards, files, settings).

Hestara is built on Casora, so a Casora setup only needs other names. Nothing here touches Casora: dashboards and
settings are converted as copies, files are copied and never overwritten. casora_move.py runs it inside HA.

Names, like umstellen.py does it for Hemma:
  • "casora" → "hestara" in templates, cards, CSS variables and template JS,
  • entities only if they belong to Casora; sensors from the user's own packages keep their ID,
  • links to a copied dashboard lead to its copy, other dashboards and foreign addresses stay,
  • own files follow where they were copied to; a folder an automation writes to keeps its address.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import unquote

from homeassistant.util.yaml import load_yaml

from .fonts import CSS_NAME, INDEX_NAME, _read_index, _write_css
from .images import EXTENSIONS, NIGHT_SUFFIX, ROOMS_DIR
from .template_print import _MISSING, FINGERPRINT_KEY, hash_str, stable, template_print
from .umstellen import DOMAINS, load_names
from .update_source import LEGACY_OPTIONS, OPT_BETA

CASORA = "casora"
CASORA_DIR = "custom_components/casora"
PHOTOS_CASORA = "casora_photos"
WWW_CASORA = "www/casora"
WWW_HESTARA = "www/hestara"
SETTINGS_FILE = "einstellungen.js"
CASORA_FINGERPRINT = "casora_template_fingerprint"
CASORA_NAV = "custom:casora-nav"
CASORA_SCENE_ROW = "casora_scene_row"
# Casora's scripts come with the integration; photos under rooms/ are the place before casora_photos.
SKIP_DIRS = ("scripts", "rooms")
# These skip 'data-casora-mi="' by its length; the new name is one letter longer (dev/unit/template_fixed_lengths.mjs).
LENGTH_POPUPS = ("hestara_popup_network", "hestara_popup_energy")

_WORD = re.compile(CASORA, re.IGNORECASE)
_ENTITY = re.compile(r"\b([a-z_]+)\.(casora_[a-z0-9_]*)")
_FILE = re.compile(r"/local/casora/([^\"'?#()\s\\]*)")
_PHOTO = re.compile(r"/api/casora/photo/([^\"'?#()\s\\]*)")
# Addresses that only happen to contain the word: other sites, media, the user's own folders.
_FOREIGN = re.compile(r"(?:https?://|media-source://|/media/|/local/(?!casora/))[^\s\"'()<>\\]*casora[^\s\"'()<>\\]*", re.IGNORECASE)
_PATH = re.compile(r"""(["'(\s])(/[a-z0-9-]*casora[a-z0-9-]*)(?=[/"'?#])""")
_IS_CASORA = re.compile(r'"(?:custom:casora-|casora_)[a-z]')
_WRITES = re.compile(r"www/casora/([^\s\"'`,;()\[\]}]*)")
_TEMPLATE_START = re.compile(r"[{%$<*]")
_PHOTO_KEYS = re.compile(r"^(image|photo)")
_OURS = re.compile(r"\b([a-z_]+)\.(hestara_[a-z0-9_]*[a-z0-9])\b")


def _word(m: re.Match) -> str:
    return "HESTARA" if m[0].isupper() else "Hestara" if m[0][0].isupper() else "hestara"


def own_names(base: str) -> tuple[set[str], list[str]]:
    """Entities of Hestara itself: panel/umbenennung.json plus the ones the shipped templates read (timers, airing …)."""
    own, prefixes = load_names(base)
    with open(os.path.join(base, "panel", "hestara-templates.json"), encoding="utf-8") as fh:
        own |= {m.group(2) for m in _OURS.finditer(fh.read()) if m.group(1) in DOMAINS}
    return own, prefixes


@dataclass
class Names:
    """Every old name → new name for one move."""

    own: set[str] = field(default_factory=set)  # panel/umbenennung.json: entities every installation has
    prefixes: list[str] = field(default_factory=list)
    entities: dict[str, str] = field(default_factory=dict)  # from the registry, also IDs the user changed
    urls: dict[str, str] = field(default_factory=dict)  # dashboards being copied
    files: dict[str, str | None] = field(default_factory=dict)  # below www/casora; None = stays, "folder/" = all in it
    photos: dict[str, str] = field(default_factory=dict)  # photo names that were taken

    def _file(self, rel: str) -> str | None:
        """New address, "" for the usual renaming, None when the file stays."""
        for key in (rel, unquote(rel)):
            if key in self.files:
                return self.files[key]
            if any(v is None and k.endswith("/") and key.startswith(k) for k, v in self.files.items()):
                return None
            if key.startswith("rooms/") and (new := self._photo(key[len("rooms/"):])):
                return f"/local/hestara/rooms/{new}"
        return ""

    def _photo(self, name: str) -> str | None:
        stem, ext = os.path.splitext(name)
        night = NIGHT_SUFFIX if stem.endswith(NIGHT_SUFFIX) else ""
        new = self.photos.get(stem[: len(stem) - len(night)] if night else stem)
        return f"{new}{night}{ext}" if new else None

    def text(self, text: str) -> str:
        keep: list[str] = []

        def hold(s: str) -> str:
            keep.append(s)
            return f"\x01{len(keep) - 1}\x01"

        def entity(m: re.Match) -> str:
            if m.group(0) in self.entities:
                return hold(self.entities[m.group(0)])
            new = "hestara_" + m.group(2)[len("casora_"):]
            mine = new in self.own or any(new.startswith(p) for p in self.prefixes)
            # "input_boolean.casora_" + name in template JS: a beginning, not an entity.
            start = new.endswith("_") and any(o.startswith(new) for o in self.own)
            return hold(m.group(0)) if m.group(1) in DOMAINS and not mine and not start else m.group(0)

        def file(m: re.Match) -> str:
            new = self._file(m.group(1))
            return m.group(0) if new == "" else hold(new or m.group(0))

        def photo(m: re.Match) -> str:
            new = self._photo(m.group(1))
            return hold(f"/api/hestara/photo/{new}") if new else m.group(0)

        text = _FOREIGN.sub(lambda m: hold(m.group(0)), text)
        text = _FILE.sub(file, text)
        text = _PHOTO.sub(photo, text)
        if changed := [e for e in self.entities if not _ENTITY.fullmatch(e)]:
            text = re.sub(r"(?<![\w.])(" + "|".join(map(re.escape, changed)) + r")(?!\w)",
                          lambda m: hold(self.entities[m.group(1)]), text)
        text = _ENTITY.sub(entity, text)
        text = text.replace("/casora-studio", "/hestara-studio")
        if self.urls:
            some = "|".join(re.escape(u) for u in sorted(self.urls, key=len, reverse=True))
            text = re.sub(r"""(["'(\s]/)(""" + some + r""")(?=[/"'?#)\\])""", lambda m: m.group(1) + hold(self.urls[m.group(2)]), text)
            # The address alone, only where it can't be an ordinary word.
            if bare := [re.escape(u) for u in sorted(self.urls, key=len, reverse=True) if CASORA in u]:
                text = re.sub(r"""(["'])(""" + "|".join(bare) + r""")(?=["'/\\])""",
                              lambda m: m.group(1) + hold(self.urls[m.group(2)]), text)
        text = _PATH.sub(lambda m: m.group(1) + hold(m.group(2)), text)
        text = _WORD.sub(_word, text)
        return re.sub(r"\x01(\d+)\x01", lambda m: keep[int(m.group(1))], text)

    def rename(self, obj: Any) -> Any:
        """A renamed copy of JSON data."""
        out = json.loads(self.text(json.dumps(obj, ensure_ascii=False)))
        return self._image_names(out) if self.photos else out

    def _image_names(self, x: Any, hit: bool = False) -> Any:
        if isinstance(x, dict):
            return {k: self._image_names(v, bool(_PHOTO_KEYS.match(k))) for k, v in x.items()}
        if isinstance(x, list):
            return [self._image_names(v, hit) for v in x]
        return self.photos.get(x, x) if hit and isinstance(x, str) else x


# ── Dashboards ───────────────────────────────────────────────────────────────

def is_casora(cfg: Any) -> bool:
    """A dashboard built with Casora (not one that only shows a Casora sensor)."""
    return isinstance(cfg, dict) and (CASORA_FINGERPRINT in cfg or bool(_IS_CASORA.search(json.dumps(cfg, ensure_ascii=False))))


def target_urls(sources: list[str], taken: set[str]) -> dict[str, str]:
    """Free address for each copy; a phone layout keeps the address of its dashboard plus "-mobile"."""
    out: dict[str, str] = {}
    used = set(taken)
    have = set(sources)
    for src in sources:
        if src.endswith("-mobile") and src[: -len("-mobile")] in have:
            continue
        base = "hestara-home" if src == "lovelace" else _WORD.sub("hestara", src) if CASORA in src else f"hestara-{src}"
        phone = src + "-mobile" if src + "-mobile" in have else None
        new, n = base, 2
        while new in used or (phone and new + "-mobile" in used):
            new, n = f"{base}-{n}", n + 1
        out[src] = new
        if phone:
            out[phone] = new + "-mobile"
        used.update((new, new + "-mobile") if phone else (new,))
    return out


def target_titles(titles: dict[str, str], taken: set[str]) -> dict[str, str]:
    """Title of each copy: Casora → Hestara, other names with an addition, so the sidebar tells them apart."""
    out, used = {}, set(taken)
    for url, title in titles.items():
        base = _WORD.sub(_word, title)
        base = base if base != title else f"{title} (Hestara)"
        new, n = base, 2
        while new in used:
            new, n = f"{base} {n}", n + 1
        out[url] = new
        used.add(new)
    return out


def casora_print(template: Any, name: str) -> str:
    """Fingerprint of a template as Casora computes it."""
    return template_print(template, name, CASORA_NAV, CASORA_SCENE_ROW)


def _untouched(last: Any, have: Any, name: str) -> bool:
    return last is not _MISSING and last in (casora_print(have, name), hash_str(stable(have)))


def convert_dashboard(cfg: dict, names: Names, ship: dict | None) -> dict:
    """A Hestara copy of a Casora dashboard; cfg stays as it is. ship: the templates of the installed Casora.

    The fingerprint says which templates Casora wrote unchanged. They get Hestara's fingerprint, so they are renewed
    like any other; a template the user changed keeps the old one and is recognised as theirs.
    """
    new = names.rename({k: v for k, v in cfg.items() if k != CASORA_FINGERPRINT})
    prints = cfg.get(CASORA_FINGERPRINT)
    tpl = new.get("button_card_templates") or {}
    for popup in LENGTH_POPUPS:
        if popup in tpl:
            tpl[popup] = json.loads(json.dumps(tpl[popup], ensure_ascii=False).replace("m.slice(16, -1)", "m.slice(17, -1)"))
    if isinstance(prints, dict):
        out = {}
        for name, last in prints.items():
            have = (cfg.get("button_card_templates") or {}).get(name, _MISSING)
            renamed = names.text(name)
            same = have is not _MISSING and (_untouched(last, have, name) or (ship or {}).get(name, _MISSING) == have)
            if same:  # Casora's templates carry example links (/dashboard-casora/…)
                tpl[renamed] = json.loads(json.dumps(tpl.get(renamed), ensure_ascii=False).replace("/dashboard-casora/", "/dashboard-hestara/"))
            out[renamed] = template_print(tpl.get(renamed), renamed) if same else last
        new[FINGERPRINT_KEY] = out
    return new


# ── Files ────────────────────────────────────────────────────────────────────

def _bytes(path: str) -> bytes:
    with open(path, "rb") as fh:
        return fh.read()


def _same(src: str, dst: str) -> bool:
    return os.path.getsize(src) == os.path.getsize(dst) and hashlib.sha256(_bytes(src)).digest() == hashlib.sha256(_bytes(dst)).digest()


def _yaml_files(config_dir: str) -> list[str]:
    """The user's YAML where automations, scripts and packages live (relative paths)."""
    out = [f for f in ("configuration.yaml", "automations.yaml", "scripts.yaml", "scenes.yaml") if os.path.isfile(os.path.join(config_dir, f))]
    for folder in ("packages", "automations", "scripts"):
        for root, dirs, files in os.walk(os.path.join(config_dir, folder)):
            dirs.sort()
            out += [os.path.relpath(os.path.join(root, f), config_dir).replace(os.sep, "/")
                    for f in sorted(files) if f.endswith((".yaml", ".yml"))]
    return out


def _read_text(config_dir: str, rel: str) -> str:
    try:
        with open(os.path.join(config_dir, rel), encoding="utf-8", errors="replace") as fh:
            return fh.read()
    except OSError:
        return ""


def _written(config_dir: str) -> set[str]:
    """Paths below www/casora that an automation writes to (camera stills): a copy would go stale."""
    out = set()
    for rel in _yaml_files(config_dir):
        for m in _WRITES.finditer(_read_text(config_dir, rel)):
            path = m.group(1)
            if cut := _TEMPLATE_START.search(path):
                path = path[: cut.start()]
                path = path[: path.rfind("/") + 1]
            if path:
                out.add(path)
    return out


def _photo_groups(config_dir: str) -> dict[str, dict[str, str]]:
    """{photo: {file name: source path}}, day and night together; casora_photos before the former public folder."""
    out: dict[str, dict[str, str]] = {}
    for folder in (PHOTOS_CASORA, f"{WWW_CASORA}/rooms"):
        base = os.path.join(config_dir, folder)
        for f in sorted(os.listdir(base)) if os.path.isdir(base) else []:
            stem, ext = os.path.splitext(f)
            if ext.lower() not in EXTENSIONS or not os.path.isfile(os.path.join(base, f)):
                continue
            out.setdefault(stem.removesuffix(NIGHT_SUFFIX), {}).setdefault(f, os.path.join(base, f))
    return out


def _free(name: str, fits) -> str:
    for n in range(1, 100):
        new = name if n == 1 else f"{name}-casora" if n == 2 else f"{name}-casora-{n - 1}"
        if fits(new):
            return new
    raise OSError(f"no free name for {name}")


def _plan(config_dir: str) -> dict:
    steps: list[tuple[str, str]] = []  # (source, target), absolute
    photos: dict[str, str] = {}
    files: dict[str, str | None] = {}
    count = {"photos": 0, "fonts": 0, "icons": 0, "other": 0}

    rooms = os.path.join(config_dir, ROOMS_DIR)
    for base, group in _photo_groups(config_dir).items():
        def target(new: str, f: str, base=base) -> str:
            return os.path.join(rooms, new + f[len(base):])

        def fits(new: str, group=group, target=target) -> bool:
            for f, src in group.items():
                dst = target(new, f)
                stem = os.path.splitext(dst)[0]
                if os.path.isfile(dst):
                    if not _same(src, dst):
                        return False
                elif any(os.path.exists(stem + e) for e in EXTENSIONS):
                    return False
            return True

        new = _free(base, fits)
        if new != base:
            photos[base] = new
        count["photos"] += 1
        steps += [(src, target(new, f)) for f, src in group.items()]

    written = _written(config_dir)
    files.update({w: None for w in written})
    top = os.path.join(config_dir, *WWW_CASORA.split("/"))
    fonts: dict[str, str] = {}
    for root, dirs, names in os.walk(top):
        if root == top:
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        dirs[:] = sorted(d for d in dirs if not d.startswith("."))
        for f in sorted(names):
            src = os.path.join(root, f)
            rel = os.path.relpath(src, top).replace(os.sep, "/")
            if f.startswith(".") or f == "Thumbs.db" or rel in ("fonts/casora-fonts.css", "fonts/casora-fonts.json", SETTINGS_FILE):
                continue
            if any(rel == w or (w.endswith("/") and rel.startswith(w)) for w in written):
                files[rel] = None
                continue
            stem, ext = os.path.splitext(rel)
            dest = lambda name: os.path.join(config_dir, *WWW_HESTARA.split("/"), *(name + ext).split("/"))  # noqa: E731,B023
            new = _free(stem, lambda name: not os.path.exists(dest(name)) or (os.path.isfile(dest(name)) and _same(src, dest(name)))) + ext  # noqa: B023
            if new != rel or CASORA in rel:
                files[rel] = "/local/hestara/" + new
            if rel.startswith("fonts/"):
                fonts[rel[len("fonts/"):]] = new[len("fonts/"):]
            count["fonts" if rel.startswith("fonts/") else "icons" if rel.startswith("icons/") else "other"] += 1
            steps.append((src, dest(new[: len(new) - len(ext)] if ext else new)))
    settings = os.path.join(top, SETTINGS_FILE)
    own = os.path.join(config_dir, *WWW_HESTARA.split("/"), SETTINGS_FILE)
    settings = settings if os.path.isfile(settings) and not os.path.exists(own) else None
    count["other"] += bool(settings)
    return {**count, "steps": steps, "fonts_map": fonts, "settings": settings, "settings_to": own,
            "names": {"photos": photos, "files": files}, "stays": sorted(written)}


def plan_files(config_dir: str) -> dict:
    """What copy_files would do: counts, new names, folders that stay. Writes nothing."""
    plan = _plan(config_dir)
    return {k: plan[k] for k in ("photos", "fonts", "icons", "other", "names", "stays")}


def copy_files(config_dir: str) -> dict:
    """Copy photos, fonts, icons and other own files; nothing is overwritten and Casora keeps its files."""
    plan = _plan(config_dir)
    copied, failed = 0, []
    for src, dst in plan["steps"]:
        if os.path.exists(dst):
            continue
        try:
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(src, dst)
            copied += 1
        except OSError as err:
            failed.append({"file": os.path.relpath(src, config_dir).replace(os.sep, "/"), "error": str(err)})
    try:
        if plan["settings"]:
            os.makedirs(os.path.dirname(plan["settings_to"]), exist_ok=True)
            text = Names(files=plan["names"]["files"], photos=plan["names"]["photos"]).text(_bytes(plan["settings"]).decode("utf-8"))
            with open(plan["settings_to"], "x", encoding="utf-8", newline="") as fh:
                fh.write(text)
            copied += 1
        _join_fonts(config_dir, plan["fonts_map"])
    except (OSError, ValueError) as err:
        failed.append({"file": WWW_CASORA, "error": str(err)})
    return {k: plan[k] for k in ("photos", "fonts", "icons", "other", "names", "stays")} | {"copied": copied, "failed": failed}


def _join_fonts(config_dir: str, files: dict[str, str]) -> None:
    """Add Casora's fonts to Hestara's list and write its style sheet again."""
    try:
        theirs = json.loads(_read_text(config_dir, f"{WWW_CASORA}/fonts/casora-fonts.json") or "{}")
    except ValueError:
        return
    path = os.path.join(config_dir, *WWW_HESTARA.split("/"), "fonts")
    mine = _read_index(path)
    new = {k: list(v) for k, v in mine.items()}
    for family, names in theirs.items() if isinstance(theirs, dict) else ():
        have = new.setdefault(str(family), [])
        have += [files[f] for f in names if f in files and files[f] not in have]
    new = {k: v for k, v in new.items() if v}
    if new != mine or (new and not os.path.isfile(os.path.join(path, CSS_NAME))):
        _write_css(path, new)


def find_mentions(config_dir: str) -> list[dict]:
    """Automations, scripts and YAML files that name Casora. Only listed: the user decides about them."""
    out: list[dict] = []
    for rel in _yaml_files(config_dir):
        if not _WORD.search(_read_text(config_dir, rel)):
            continue
        items: list[tuple[Any, Any]] = []
        kind = {"automations.yaml": "automation", "scripts.yaml": "script"}.get(rel)
        if kind:
            try:
                data = load_yaml(os.path.join(config_dir, rel))
            except Exception:  # noqa: BLE001 - unreadable for us: name the file
                data = None
            items = [(a.get("alias") or a.get("id"), a) for a in data if isinstance(a, dict)] if isinstance(data, list) else \
                [(v.get("alias") or k, {k: v}) for k, v in data.items() if isinstance(v, dict)] if isinstance(data, dict) else []
        hits = [{"kind": kind, "name": str(n)} for n, x in items if _WORD.search(json.dumps(x, ensure_ascii=False, default=str))]
        out += hits or [{"kind": "file", "name": rel}]
    return out


# ── Settings ─────────────────────────────────────────────────────────────────

# Name → storage key below .storage. Left out on purpose: what is running right now (timers, hazard alarms), notices
# and what each integration finds out for itself (template state, versions already announced, setup proposals).
STORES = {
    "settings": "{}.settings", "tanken": "{}.tanken", "tanken_verlauf": "{}.tanken_verlauf", "charging": "{}.charging",
    "live_activity": "{}.live_activity", "notify_hidden": "{}_notify_hidden", "waste_out": "{}_waste_out",
    "media_pause": "{}_media_pause", "vacuum_rooms": "{}_vacuum_rooms",
}
# Fields that move, with the value that counts as "never set". settings: every section but SKIP_SECTIONS.
FIELDS: dict[str, dict[str, Any]] = {
    "tanken": {"key": None, "radius": 5.0, "cars": None, "home_fuels": None},
    "tanken_verlauf": {"hist": None, "last": None},
    "charging": {"key": None, "radius": 10.0},
    "live_activity": {"targets": None, "devices": None},
    "notify_hidden": {"all": None, "rows": None},
    "waste_out": {"rows": None},
    "media_pause": {"players": None, "contacts": None},
    "vacuum_rooms": {"runs": None},
}
# welcome: seen in Casora is not seen here. umzug: the dashboards Casora took over from Hemma.
SKIP_SECTIONS = ("welcome", "umzug")
SKIP_OPTIONS = (*LEGACY_OPTIONS, OPT_BETA, "ki_auto")


def _fill(fields: dict[str, Any], theirs: dict, mine: dict, names: Names) -> tuple[dict | None, list[str], list[str]]:
    """(new data or None, taken over, kept although Casora has another value). Hestara's own values win."""
    new, taken, kept = dict(mine), [], []
    for key, default in fields.items():
        value = theirs.get(key)
        if not value or value == default:
            continue
        value = names.rename(value)
        if not mine.get(key) or mine[key] == default:
            new[key] = value
            taken.append(key)
        elif mine[key] != value:
            kept.append(key)
    return (new if taken else None), taken, kept


def merge_store(name: str, theirs: Any, mine: Any, names: Names) -> tuple[dict | None, list[str], list[str]]:
    if not isinstance(theirs, dict):
        return None, [], []
    fields = {k: None for k in theirs if k not in SKIP_SECTIONS} if name == "settings" else FIELDS[name]
    return _fill(fields, theirs, mine if isinstance(mine, dict) else {}, names)


def merge_options(theirs: dict, mine: dict, names: Names) -> tuple[dict | None, list[str], list[str]]:
    """Options of the integration: AI tasks and schedules, notifications, electricity price."""
    return _fill({k: None for k in sorted(theirs) if k not in SKIP_OPTIONS}, dict(theirs), dict(mine), names)
