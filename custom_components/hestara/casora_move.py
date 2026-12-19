"""Move from Casora, inside Home Assistant (admins only; Studio → Settings → Updates & setup).

  hestara/casora/status → what there is and what a copy would take over; changes nothing
  hestara/casora/copy   ← {"dashboards": [url_path], "settings": bool} → {"ok", "steps", "backup"}

Casora is only read: its dashboards, settings, options, helpers and files stay as they are, so it can keep running until
the user has looked at the copies. Hestara's own values are never overwritten (casora_import.py); a backup of them goes
to /config/hestara_sicherungen first, and without it nothing is changed.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import zipfile
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import casora_import as ci
from .const import DOMAIN
from .hemma_cleanup import BACKUP_DIR, _carry_values, _dashboards, _load, call_ws
from .template_refresh import async_refresh_dashboards
from .theme import async_set_design, async_set_scope

_LOGGER = logging.getLogger(__name__)

STORE_KEY = f"{DOMAIN}.casora_copy"
HELPERS = ("input_boolean", "input_text", "input_select", "input_number", "input_datetime")
# Lists each person keeps in HA's user data: removed messages of the bell, own wishes for new cards.
USER_KEYS = ("notify_hidden", "community_wishes")
# Stores that stay loaded while Hestara runs: the same object, or a write it still has pending would win.
CACHED = {"settings": "settings_store", "notify_hidden": "notify_hidden_store", "waste_out": "waste_out_store",
          "media_pause": "media_pause_store", "vacuum_rooms": "vacuum_rooms_store"}
RUNNING = {"tanken": ("tanken", "_store"), "tanken_verlauf": ("tanken", "_hstore"), "charging": ("charging", "_store"),
           "live_activity": ("live", "store")}
PUSH_OPTIONS = ("update_push", "gefahr_push", "lueften_push", "lueften_personen")


def _area(store: str, key: str) -> str:
    """Where a setting shows up for the user: home, ai, push or fuel."""
    if store == "options":
        return "push" if key in PUSH_OPTIONS else "ai" if key.startswith(("ki_", "ai_", "rezept")) else "home"
    return {"live_activity": "push", "tanken": "fuel", "tanken_verlauf": "fuel", "charging": "fuel"}.get(store, "home")


def _entry(hass: HomeAssistant, domain: str):
    return next(iter(hass.config_entries.async_entries(domain)), None)


def _store(hass: HomeAssistant, name: str) -> Store:
    data = hass.data.get(DOMAIN) or {}
    if name in RUNNING:
        owner, attr = RUNNING[name]
        store = getattr(data.get(owner), attr, None)
    else:
        store = data.get(CACHED[name])
    return store or Store(hass, 1, ci.STORES[name].format(DOMAIN))


async def _read(store: Store) -> Any:
    try:
        return await store.async_load()
    except Exception:  # noqa: BLE001 - written by a newer version or damaged: as if it were not there
        _LOGGER.warning("Hestara: %s could not be read", store.key)
        return None


def _entity_map(hass: HomeAssistant) -> dict[str, str]:
    """Casora's entities and helpers → Hestara's, by unique ID, so changed entity IDs are found too."""
    reg = er.async_get(hass)
    out = {}
    for entry in reg.entities.values():
        uid = str(entry.unique_id)
        if not uid.startswith("casora_") or not (entry.platform == ci.CASORA or (entry.platform in HELPERS and entry.domain == entry.platform)):
            continue
        platform = DOMAIN if entry.platform == ci.CASORA else entry.platform
        new = reg.async_get_entity_id(entry.domain, platform, "hestara_" + uid[len("casora_"):])
        if new is None and entry.entity_id.split(".", 1)[1].startswith("casora_"):
            new = entry.entity_id.replace(".casora_", ".hestara_", 1)  # comes with the settings (fuel prices)
        if new:
            out[entry.entity_id] = new
    return out


async def _names(hass: HomeAssistant, **kw) -> ci.Names:
    own, prefixes = await hass.async_add_executor_job(ci.own_names, os.path.dirname(__file__))
    return ci.Names(own=own, prefixes=prefixes, entities=_entity_map(hass), **kw)


async def _merges(hass: HomeAssistant, names: ci.Names) -> tuple[dict[str, dict], dict | None, list, list]:
    """({store: new data}, new options, [(store, key)] taken over, kept as Hestara has them)."""
    stores, taken, kept = {}, [], []
    for name, key in ci.STORES.items():
        theirs = await _read(Store(hass, 1, key.format(ci.CASORA)))
        if not theirs:
            continue
        new, yes, no = ci.merge_store(name, theirs, await _read(_store(hass, name)), names)
        if new is not None:
            stores[name] = new
        taken += [(name, k) for k in yes]
        kept += [(name, k) for k in no]
    options = None
    old, mine = _entry(hass, ci.CASORA), _entry(hass, DOMAIN)
    if old and mine:
        options, yes, no = ci.merge_options(dict(old.options), dict(mine.options), names)
        taken += [("options", k) for k in yes]
        kept += [("options", k) for k in no]
    return stores, options, taken, kept


async def _design(hass: HomeAssistant, names: ci.Names) -> dict | None:
    """Casora's design; taken over only while none is chosen in Hestara."""
    saved = await _read(Store(hass, 1, f"{ci.CASORA}.theme"))
    if not isinstance(saved, dict) or saved.get("design") is None:
        return None
    rt = (hass.data.get(DOMAIN) or {}).get("theme_rt")
    return {"name": names.text(saved["design"]), "scope": "hestara" if saved.get("scope") == ci.CASORA else "all",
            "taken": bool(rt) and rt.design is None}


def _package(config_dir: str) -> dict | None:
    """Version and card templates of the installed Casora, None without it."""
    base = os.path.join(config_dir, *ci.CASORA_DIR.split("/"))
    if not os.path.isdir(base):
        return None
    out: dict[str, Any] = {"version": None, "templates": None}
    for rel, key, name in (("manifest.json", "version", "version"), ("panel/casora-templates.json", "templates", "templates")):
        try:
            with open(os.path.join(base, *rel.split("/")), encoding="utf-8") as fh:
                out[name] = json.load(fh).get(key)
        except (OSError, ValueError, AttributeError):
            continue
    return out


async def _boards(hass: HomeAssistant) -> tuple[dict[str, dict], list[str]]:
    """(Casora dashboards with their configuration, titles of the ones set up in YAML)."""
    found, yaml = {}, []
    for url, dash in _dashboards(hass).items():
        cfg = await _load(dash)
        if not ci.is_casora(cfg):
            continue
        item = getattr(dash, "config", None) or {}
        if getattr(dash, "mode", None) != "storage":
            yaml.append(item.get("title") or url)
            continue
        found[url] = {"cfg": cfg, "item": item, "title": item.get("title") or ("Home" if url == "lovelace" else url)}
    return found, yaml


def _titles(hass: HomeAssistant, boards: dict[str, dict], urls: list[str]) -> dict[str, str]:
    used = {(getattr(d, "config", None) or {}).get("title") for d in _dashboards(hass).values()}
    return ci.target_titles({u: boards[u]["title"] for u in urls}, {t for t in used if t})


async def _copied(hass: HomeAssistant) -> dict:
    rec = await _read(Store(hass, 1, STORE_KEY))
    return rec if isinstance(rec, dict) else {}


async def async_status(hass: HomeAssistant) -> dict:
    """The preview. Reads only."""
    run = hass.async_add_executor_job
    config_dir = hass.config.config_dir
    entry = _entry(hass, ci.CASORA)
    package = await run(_package, config_dir)
    boards, yaml = await _boards(hass)
    if not (entry or package or boards or yaml):
        return {"present": False}
    names = await _names(hass)
    _stores, _options, taken, kept = await _merges(hass, names)
    urls = ci.target_urls(list(boards), set(_dashboards(hass)))
    titles = _titles(hass, boards, list(boards))
    done = (await _copied(hass)).get("dashboards") or {}
    plan = await run(ci.plan_files, config_dir)
    areas = sorted({_area(*x) for x in taken})
    return {
        "present": True,
        "version": (package or {}).get("version"),
        "running": bool(entry and entry.state is ConfigEntryState.LOADED),
        "dashboards": [{
            "url_path": url, "title": b["title"], "target": urls[url], "new_title": titles[url],
            "mobile": url + "-mobile" if url + "-mobile" in boards else None,
            "copied_to": done.get(url) if done.get(url) in _dashboards(hass) else None,
        } for url, b in boards.items() if not (url.endswith("-mobile") and url[: -len("-mobile")] in boards)],
        "yaml": yaml,
        "settings": {"taken": areas, "kept": sorted({_area(*x) for x in kept})},
        "theme": {k: v for k, v in d.items() if k != "scope"} if (d := await _design(hass, names)) else None,
        "files": {k: plan[k] for k in ("photos", "fonts", "icons", "other", "stays")},
        "mentions": await run(ci.find_mentions, config_dir),
        # Runs in both while Casora stays switched on: the same push twice, AI checks asked (and paid) twice.
        "twice": [a for a in areas if a in ("ai", "push")],
    }


def _write_backup(path: str, parts: dict[str, Any]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with zipfile.ZipFile(path, "x", zipfile.ZIP_DEFLATED) as zf:
        for name, data in parts.items():
            zf.writestr(f"{name}.json", json.dumps(data, ensure_ascii=False, indent=1, default=str))


async def _backup(hass: HomeAssistant, stamp: str) -> str:
    """Hestara's settings, options and helper values from before the copy."""
    parts: dict[str, Any] = {key.format(DOMAIN): await _read(_store(hass, name)) for name, key in ci.STORES.items()}
    entry = _entry(hass, DOMAIN)
    parts["options"] = dict(entry.options) if entry else {}
    parts["helpers"] = {s.entity_id: s.state for s in hass.states.async_all(HELPERS) if s.entity_id.split(".", 1)[1].startswith("hestara_")}
    rt = (hass.data.get(DOMAIN) or {}).get("theme_rt")
    parts["design"] = rt.data if rt else None
    rel = f"{BACKUP_DIR}/casora_{stamp}.zip"
    await hass.async_add_executor_job(_write_backup, hass.config.path(*rel.split("/")), parts)
    return rel


async def _apply_settings(hass: HomeAssistant, names: ci.Names) -> list:
    """Write the merged settings while Hestara is stopped; running parts would save their old state over them."""
    entry = _entry(hass, DOMAIN)
    stores, options, taken, _kept = await _merges(hass, names)
    if not taken:
        return []
    objects = {name: _store(hass, name) for name in stores}
    data = hass.data.setdefault(DOMAIN, {})
    data["reloading"] = True  # keeps the Studio page, like a reload after changed options (__init__._options_changed)
    try:
        if not await hass.config_entries.async_unload(entry.entry_id):
            raise RuntimeError("Hestara could not be stopped")
        try:
            for name, new in stores.items():
                await objects[name].async_save(new)
            if options is not None:
                hass.config_entries.async_update_entry(entry, options=options)
        finally:
            started = await hass.config_entries.async_setup(entry.entry_id)
        if not started:
            raise RuntimeError("Hestara could not be started again, see the log")
    finally:
        hass.data.setdefault(DOMAIN, {}).pop("reloading", None)
    return taken


async def _user_lists(hass: HomeAssistant) -> None:
    from homeassistant.components.frontend.storage import async_user_store

    for user in await hass.auth.async_get_users():
        if user.system_generated:
            continue
        store = await async_user_store(hass, user.id)
        for key in USER_KEYS:
            value = store.data.get(f"{ci.CASORA}_{key}")
            if value and not store.data.get(f"{DOMAIN}_{key}"):
                await store.async_set_item(f"{DOMAIN}_{key}", value)


async def _copy_boards(hass: HomeAssistant, wanted: list[str], names: ci.Names) -> tuple[dict[str, str], list[dict]]:
    """Create the copies: ({source: copy}, [{"title", "error"}])."""
    boards, _yaml = await _boards(hass)
    chosen = [u for u in boards if u in wanted or (u.endswith("-mobile") and u[: -len("-mobile")] in wanted)]
    names.urls = ci.target_urls(chosen, set(_dashboards(hass)))
    titles = _titles(hass, boards, chosen)
    ship = ((await hass.async_add_executor_job(_package, hass.config.config_dir)) or {}).get("templates")
    made, failed = {}, []
    for url in chosen:
        b, target = boards[url], names.urls[url]
        created = None
        try:
            cfg = await hass.async_add_executor_job(ci.convert_dashboard, b["cfg"], names, ship)
            created = await call_ws(hass, "lovelace/dashboards/create", {
                "url_path": target, "title": titles[url], "icon": b["item"].get("icon") or "mdi:home",
                "require_admin": bool(b["item"].get("require_admin")), "show_in_sidebar": bool(b["item"].get("show_in_sidebar", True))})
            await _dashboards(hass)[target].async_save(cfg)
            made[url] = target
        except Exception as err:  # noqa: BLE001 - the other dashboards still get their copy
            _LOGGER.exception("Hestara: dashboard %s could not be copied", url)
            failed.append({"title": b["title"], "error": str(err) or type(err).__name__})
            if created:
                try:
                    await call_ws(hass, "lovelace/dashboards/delete", {"dashboard_id": created["id"]})
                except Exception:  # noqa: BLE001
                    _LOGGER.warning("Hestara: the empty dashboard %s is left over", target)
    return made, failed


async def async_copy(hass: HomeAssistant, dashboards: list[str], settings: bool) -> dict:
    data = hass.data.setdefault(DOMAIN, {})
    async with data.setdefault("casora_copy_lock", asyncio.Lock()):
        return await _async_copy(hass, dashboards, settings)


async def _async_copy(hass: HomeAssistant, dashboards: list[str], settings: bool) -> dict:
    steps: list[dict] = []
    now = dt_util.now()

    def step(name: str, ok: bool = True, /, **info) -> None:
        steps.append({"step": name, "ok": ok, **info})

    try:
        backup = await _backup(hass, now.strftime("%Y-%m-%d_%H%M%S"))
    except Exception as err:  # noqa: BLE001
        _LOGGER.exception("Hestara: backup before the copy from Casora failed")
        step("backup", False, error=str(err))
        return {"ok": False, "steps": steps, "backup": None}
    step("backup", path=backup)

    files = await hass.async_add_executor_job(ci.copy_files, hass.config.config_dir)
    step("files", not files["failed"], **{k: files[k] for k in ("photos", "fonts", "icons", "other", "stays", "failed")},
         renamed=sorted(files["names"]["photos"].values()))

    if settings:
        names = await _names(hass, **files["names"])
        try:
            taken = await _apply_settings(hass, names)
            carried = await _carry_values(hass, ci.CASORA)
            await _user_lists(hass)
            step("settings", areas=sorted({_area(*x) for x in taken}), helpers=len(carried))
        except Exception as err:  # noqa: BLE001
            _LOGGER.exception("Hestara: settings from Casora not taken over")
            step("settings", False, error=str(err) or type(err).__name__)
        design = await _design(hass, names)
        if design and design["taken"]:
            ok = await async_set_design(hass, design["name"])
            if ok:
                await async_set_scope(hass, design["scope"])
            step("theme", ok, name=design["name"])

    if dashboards:
        made, failed = await _copy_boards(hass, dashboards, await _names(hass, **files["names"]))
        rec = await _copied(hass)
        await Store(hass, 1, STORE_KEY).async_save({
            "dashboards": {**(rec.get("dashboards") or {}), **made}, "at": now.isoformat(), "backup": backup})
        step("dashboards", not failed, made=[{"url_path": t, "title": _dashboards(hass)[t].config.get("title")}
                                             for s, t in made.items() if not s.endswith("-mobile") or s[: -len("-mobile")] not in made],
             failed=failed)
        if made:
            # Templates the user never changed move on to this version, like after an update.
            await async_refresh_dashboards(hass)
    _LOGGER.info("Hestara: copied from Casora: %s", ", ".join(s["step"] + ("" if s["ok"] else " (failed)") for s in steps))
    return {"ok": all(s["ok"] for s in steps), "steps": steps, "backup": backup}


# ── WebSocket ────────────────────────────────────────────────────────────────
@websocket_api.require_admin
@websocket_api.websocket_command({vol.Required("type"): "hestara/casora/status"})
@websocket_api.async_response
async def ws_status(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    try:
        connection.send_result(msg["id"], await async_status(hass))
    except Exception as err:  # noqa: BLE001
        _LOGGER.exception("Hestara: Casora status failed")
        connection.send_error(msg["id"], "status_failed", str(err))


@websocket_api.require_admin
@websocket_api.websocket_command({
    vol.Required("type"): "hestara/casora/copy",
    vol.Required("dashboards"): [str],
    vol.Optional("settings", default=True): bool,
})
@websocket_api.async_response
async def ws_copy(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    try:
        connection.send_result(msg["id"], await async_copy(hass, msg["dashboards"], msg["settings"]))
    except Exception as err:  # noqa: BLE001
        _LOGGER.exception("Hestara: copy from Casora failed")
        connection.send_error(msg["id"], "copy_failed", str(err) or type(err).__name__)


def async_setup_casora_move(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_status)
    websocket_api.async_register_command(hass, ws_copy)
