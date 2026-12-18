"""Move from Casora inside a real HA core: the copy arrives, Casora stays as it was (casora_move.py)."""

from __future__ import annotations

import copy
import json
import os
import zipfile
from unittest.mock import patch

import pytest
from ha_common import MockConfigEntry
from test_setup import _setup, http, panel  # noqa: F401 - fixtures

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component

CFG = {
    "casora_template_fingerprint": {},
    "button_card_templates": {},
    "views": [{"path": "home", "cards": [
        {"type": "custom:button-card", "template": "casora_room", "variables": {"image": "kueche"}},
        {"type": "custom:casora-nav", "routes": [{"url": "/casora-dashboard/home"}, {"url": "/guests/0"}]},
        {"type": "entity", "entity": "sensor.my_coach"},
        {"type": "entity", "entity": "sensor.casora_boiler"},
    ]}],
}


def _stored(key: str, data: dict) -> dict:
    return {"version": 1, "minor_version": 1, "key": key, "data": data}


@pytest.fixture
async def casora(hass: HomeAssistant, http, hass_storage, tmp_path):  # noqa: F811
    """A Casora installation as HA sees it: entry with options, entities, stores, dashboards, files."""
    hass_storage["casora.settings"] = _stored("casora.settings", {"waste": {"sensor": "sensor.waste"}, "welcome": {"seen": "x"}})
    hass_storage["casora.tanken"] = _stored("casora.tanken", {"key": "abc", "radius": 8.0, "cars": {}, "home_fuels": ["e10"]})
    hass_storage["casora.theme"] = _stored("casora.theme", {"design": "Casora Glas", "migrated": True, "scope": "casora"})
    entry = MockConfigEntry(domain="casora", title="Casora", data={}, version=1, minor_version=2,
                            options={"price_kwh": 0.31, "ki_plan_energie": "sun 18:00", "update_push": ["notify.phone"]})
    entry.add_to_hass(hass)
    er.async_get(hass).async_get_or_create("sensor", "casora", "casora_energie", suggested_object_id="my_coach", config_entry=entry)
    for rel, data in {"casora_photos/kueche.jpg": b"mine", "hestara_photos/kueche.jpg": b"other"}.items():
        path = tmp_path / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    set.discard(hass.config.components, "lovelace")  # the http fixture only claims it; here the real one
    assert await async_setup_component(hass, "lovelace", {})
    from custom_components.hestara.hemma_cleanup import _dashboards, call_ws

    for url, title in (("casora-dashboard", "Casora"), ("casora-dashboard-mobile", "Casora Mobile"), ("guests", "Guests")):
        await call_ws(hass, "lovelace/dashboards/create", {"url_path": url, "title": title, "icon": "mdi:sofa", "allow_single_word": True,
                                                           "require_admin": url == "casora-dashboard", "show_in_sidebar": True})
    boards = _dashboards(hass)
    await boards["casora-dashboard"].async_save(copy.deepcopy(CFG))
    await boards["casora-dashboard-mobile"].async_save(copy.deepcopy(CFG))
    await boards["guests"].async_save({"views": [{"cards": []}]})
    return entry


async def test_status_shows_what_would_move(hass: HomeAssistant, casora, panel, hass_storage) -> None:  # noqa: F811
    from custom_components.hestara import casora_move

    await _setup(hass)
    before = copy.deepcopy(dict(hass_storage))
    st = await casora_move.async_status(hass)
    assert st["present"] is True
    assert [(d["url_path"], d["target"], d["mobile"], d["copied_to"]) for d in st["dashboards"]] == [
        ("casora-dashboard", "hestara-dashboard", "casora-dashboard-mobile", None)]
    assert st["files"]["photos"] == 1
    assert st["settings"]["taken"] == ["ai", "fuel", "home", "push"]
    assert st["theme"] == {"name": "Hestara Glas", "taken": True}
    assert st["twice"] == ["ai", "push"]
    assert dict(hass_storage) == before


async def test_copy(hass: HomeAssistant, casora, panel, hass_storage, tmp_path) -> None:  # noqa: F811
    from custom_components.hestara import casora_move
    from custom_components.hestara.hemma_cleanup import _dashboards

    entry = await _setup(hass)
    theirs = {k: copy.deepcopy(v) for k, v in hass_storage.items() if k.startswith("casora")}
    options = dict(casora.options)
    res = await casora_move.async_copy(hass, ["casora-dashboard"], True)
    await hass.async_block_till_done()
    assert res["ok"], res
    assert [s["step"] for s in res["steps"]] == ["backup", "files", "settings", "theme", "dashboards"]

    # Dashboards: both layouts, same rights, links to the copy, other dashboards and own sensors untouched.
    boards = _dashboards(hass)
    assert {"hestara-dashboard", "hestara-dashboard-mobile", "casora-dashboard", "casora-dashboard-mobile"} <= set(boards)
    item = boards["hestara-dashboard"].config
    assert (item["title"], item["icon"], item["require_admin"]) == ("Hestara", "mdi:sofa", True)
    cards = (await boards["hestara-dashboard"].async_load(False))["views"][0]["cards"]
    assert cards[0]["template"] == "hestara_room" and cards[0]["variables"]["image"] == "kueche-casora"
    assert cards[1]["routes"] == [{"url": "/hestara-dashboard/home"}, {"url": "/guests/0"}]
    assert cards[2]["entity"] == "sensor.hestara_energie_coach"
    assert cards[3]["entity"] == "sensor.casora_boiler"

    # Settings: stored, options merged, Hestara runs again with them.
    assert hass_storage["hestara.settings"]["data"] == {"waste": {"sensor": "sensor.waste"}}
    assert hass_storage["hestara.tanken"]["data"]["key"] == "abc"
    assert dict(entry.options) == {"price_kwh": 0.31, "ki_plan_energie": "sun 18:00", "update_push": ["notify.phone"]}
    assert entry.state is ConfigEntryState.LOADED
    assert hass.data["hestara"]["tanken"].cfg["radius"] == 8.0
    assert hass.data["hestara"]["theme_rt"].design == "Hestara Glas" and hass.data["hestara"]["theme_rt"].scope == "hestara"
    assert "reloading" not in hass.data["hestara"]

    # The backup holds Hestara's state from before.
    with zipfile.ZipFile(tmp_path / res["backup"]) as zf:
        assert json.loads(zf.read("options.json")) == {}

    # Casora: nothing changed.
    assert {k: v for k, v in hass_storage.items() if k.startswith("casora")} == theirs
    assert dict(casora.options) == options
    for url in ("casora-dashboard", "casora-dashboard-mobile"):
        assert await boards[url].async_load(False) == CFG
    assert (tmp_path / "casora_photos" / "kueche.jpg").read_bytes() == b"mine"
    assert (tmp_path / "hestara_photos" / "kueche.jpg").read_bytes() == b"other"

    st = await casora_move.async_status(hass)
    assert st["dashboards"][0]["copied_to"] == "hestara-dashboard" and st["dashboards"][0]["target"] == "hestara-dashboard-2"
    assert st["settings"]["taken"] == []


async def test_no_backup_no_change(hass: HomeAssistant, casora, panel, hass_storage, tmp_path) -> None:  # noqa: F811
    from custom_components.hestara import casora_move
    from custom_components.hestara.hemma_cleanup import _dashboards

    entry = await _setup(hass)
    with patch.object(casora_move, "_write_backup", side_effect=OSError("disk full")):
        res = await casora_move.async_copy(hass, ["casora-dashboard"], True)
    assert res["ok"] is False and [(s["step"], s["ok"]) for s in res["steps"]] == [("backup", False)]
    assert "hestara-dashboard" not in _dashboards(hass) and dict(entry.options) == {}
    assert not os.path.exists(tmp_path / "hestara_photos" / "kueche-casora.jpg")


async def test_only_dashboards(hass: HomeAssistant, casora, panel) -> None:  # noqa: F811
    from custom_components.hestara import casora_move

    entry = await _setup(hass)
    res = await casora_move.async_copy(hass, ["casora-dashboard"], False)
    assert res["ok"] and [s["step"] for s in res["steps"]] == ["backup", "files", "dashboards"]
    assert dict(entry.options) == {}
