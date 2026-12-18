"""Hestara's designs served by the integration (theme.py), without a running HA.

  uv run --python 3.14 --with homeassistant python dev/unit/theme_served_test.py

HACS review (hacs/default#12143): Hestara must not write a theme file into the config folder and must not
put its designs into HA's theme registry. The designs come from the integration over the WebSocket and
scripts/hestara-theme.js applies them. Covers: merged designs, the one-time takeover of the former HA default
theme (old names, Hemma looks with notice, own theme), the subscription payload (theme only when the browser
lacks that version), setting the design, the page script registration and the former theme file
(found by its marker, deleted only on removal and only when it is Hestara's).
"""

from __future__ import annotations

import asyncio
import os
import sys
import tempfile
from types import SimpleNamespace

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)

from custom_components.hestara import theme  # noqa: E402

FAILS: list[str] = []
L, D = "frontend_default_theme", "frontend_default_dark_theme"
G = "Hestara Glas"


def check(cond, msg):
    if not cond:
        FAILS.append(msg)
        print("FAIL:", msg)


# 1. Designs
themes = theme.load_themes()
check(list(themes) == ["Hestara", "Hestara Dämmerung", "Hestara Farbe", "Hestara Glas", "Hestara Marine", "Hestara Nebel", "Hestara Salbei"], f"designs: {list(themes)}")
check(all(set(t["modes"]) == {"light", "dark"} for t in themes.values()), "every design has light and dark")
check(themes["Hestara"].get("uix-theme") == "Hestara" and themes[G].get("uix-theme") == G, "uix-theme names the design")
check("hestara-theme-base" not in themes["Hestara Nebel"], "control key not in the design")
check(theme.theme_hash(themes["Hestara"]) == theme.theme_hash(dict(themes["Hestara"])), "hash is stable")
check(theme.theme_hash(themes["Hestara"]) != theme.theme_hash(themes[G]), "hash differs per design")

# 2. Takeover of HA's former default theme
names = list(themes)
M = theme.migrate_design
check(M({L: "Hestara Nebel"}, names, True) == ("Hestara Nebel", None), "Nebel stays Nebel")
check(M({L: "Hestara Weich"}, names, True) == ("Hestara", None), "old name Hestara Weich → Hestara")
check(M({L: "Hemma 2", D: "Hemma 1"}, names, True) == (G, "Hemma 2"), "Hemma 2 → Hestara Glas with notice")
check(M({L: "Hestara Glass"}, names, True) == (G, "Hemma 1"), "Hestara Glass (Hemma 1) → Hestara Glas")
check(M({L: "Hemma"}, names, True) == (G, "Hemma"), "Hemma's theme, Hemma gone → Hestara Glas")
check(M({L: "Hemma"}, names, False) == ("", None), "Hemma's theme while Hemma is there: own theme")
check(M({L: "Moonbeam"}, names, True) == ("", None), "own theme kept (no Hestara design)")
check(M({L: "Moonbeam", D: "Hestara"}, names, True) == ("Hestara", None), "Hestara as dark default counts")
check(M({L: "default"}, names, True) == (None, None) and M({}, names, True) == (None, None), "nothing saved: open")
check(M({L: "Hestara Basis"}, names, True) == ("", None), "base values are no design")


class FakeStore:
    saved: dict = {}

    def __init__(self, hass, version, key):
        self.key = key

    async def async_load(self):
        return FakeStore.saved.get(self.key)

    async def async_save(self, data):
        FakeStore.saved[self.key] = dict(data)


class UserStore:
    def __init__(self, data):
        self.data = data

    async def async_set_item(self, key, value):
        self.data[key] = value


USERS = {
    "a": UserStore({"theme": {"theme": "Hemma 1", "dark": False}}),
    "b": UserStore({"theme": {"theme": "Moonbeam"}}),
    "c": UserStore({}),
    "sys": UserStore({}),
}


async def user_store(_hass, uid):
    return USERS[uid]


async def users():
    return [SimpleNamespace(id="a", system_generated=False), SimpleNamespace(id="b", system_generated=False),
            SimpleNamespace(id="c", system_generated=False), SimpleNamespace(id="sys", system_generated=True)]


import homeassistant.components.frontend.storage as fs  # noqa: E402

fs.async_user_store = user_store

extra: list[str] = []
registered: list[str] = []


def make_hass(d):
    tasks = []

    async def job(fn, *a):
        return fn(*a)

    hass = SimpleNamespace(
        data={}, config=SimpleNamespace(config_dir=d, path=lambda *p: os.path.join(d, *p)),
        async_add_executor_job=job, async_create_task=lambda c: tasks.append(asyncio.ensure_future(c)),
        auth=SimpleNamespace(async_get_users=users),
        bus=SimpleNamespace(async_listen=lambda ev, fn: BUS.setdefault(ev, []).append(fn) or (lambda: BUS[ev].remove(fn)),
                            async_listen_once=lambda ev, fn: BUS.setdefault(ev, []).append(fn)),
    )
    return hass, tasks


BUS: dict = {}


async def hemma_absent(_hass):
    return False


import custom_components.hestara.hemma_cleanup as hc  # noqa: E402

hc.async_hemma_present = hemma_absent
theme.Store = FakeStore
theme.add_extra_js_url = lambda hass, url: extra.append(url)
theme.remove_extra_js_url = lambda hass, url: extra.remove(url)
theme.websocket_api.async_register_command = lambda hass, cmd: registered.append(cmd)


def at_started(hass, fn):
    fn(hass)  # HA already running: at once, like the helper
    return lambda: None


theme.async_at_started = at_started


async def setup(d):
    hass, tasks = make_hass(d)
    await theme.async_setup_theme(hass)
    await asyncio.gather(*tasks)
    return hass


with tempfile.TemporaryDirectory() as d:
    # 3. First start after the update: HA's store still names the former Hestara theme.
    FakeStore.saved = {"frontend_theme": {L: "Hemma 2", D: "Hemma 2"}}
    hass = asyncio.run(setup(d))
    check(FakeStore.saved["hestara.theme"] == {"design": G, "migrated": True}, f"taken over: {FakeStore.saved}")
    check(FakeStore.saved["frontend_theme"] == {L: "Hemma 2", D: "Hemma 2"}, "HA's theme store is only read")
    N = theme.THEME_NOTICE_KEY
    check(USERS["a"].data.get(N) == {"from": "Hemma 1", "to": G}, f"notice a: {USERS['a'].data}")
    check(USERS["c"].data.get(N) == {"from": "Hemma 2", "to": G}, f"notice c: {USERS['c'].data}")
    check(N not in USERS["b"].data and N not in USERS["sys"].data, "no notice for own theme / system user")
    check(len(extra) == 1 and extra[0].startswith("/hestara_scripts/hestara-theme.js?v="), f"page script: {extra}")
    check(len(registered) == 3, "three WebSocket commands")

    # 4. Payload: theme only when the browser does not have it
    rt = hass.data["hestara"]["theme_rt"]
    p = rt.payload(None)
    check(p["design"] == G and p["theme"] == themes[G] and p["names"] == names, "first payload carries the design")
    check("theme" not in rt.payload(p["hash"]), "cached version: no theme sent again")
    check(p["hashes"] == {n: theme.theme_hash(t) for n, t in themes.items()},
          "payload names every design's version (the browser loads them all for HA's theme picker)")
    check(set(p["hashes"]) == set(names) and p["hashes"][G] == p["hash"], f"hashes: {p.get('hashes')}")

    # 5. Setting the design: saved, every subscriber hears it; unknown names refused
    sent = []
    rt.subs.add(lambda: sent.append(rt.payload(None)["design"]))
    check(asyncio.run(theme.async_set_design(hass, "Hestara Nebel")) is True, "Nebel accepted")
    check(FakeStore.saved["hestara.theme"]["design"] == "Hestara Nebel" and sent == ["Hestara Nebel"], "saved and sent")
    check(asyncio.run(theme.async_set_design(hass, "Moonbeam")) is False, "unknown design refused")
    check(asyncio.run(theme.async_set_design(hass, "")) is True and rt.payload(None)["design"] == "", "\"\" = own theme")
    check("theme" not in rt.payload(None), "no design, no theme")

    # 5b. Issue 129: where the design applies. "all" by default; "hestara" lists the Hestara dashboards
    #     (dashboard_kinds rules, default dashboard as "lovelace") and follows saved dashboards (lovelace_updated).
    check(rt.payload(None)["scope"] == "all" and rt.payload(None)["dashboards"] == [], "scope all by default")
    LD = __import__("homeassistant.components.lovelace.const", fromlist=["LOVELACE_DATA"]).LOVELACE_DATA

    class Dash:
        def __init__(self, cfg, admin=False):
            self.cfg = cfg
            self.config = {"require_admin": admin}

        async def async_load(self, force):
            if self.cfg is None:
                raise ValueError("never saved")
            return self.cfg

    room = {"views": [{"cards": [{"template": "hestara_room"}]}]}
    tile = {"views": [{"cards": [{"type": "grid", "cards": [{"type": "custom:button-card", "template": ["hestara_light"]}]}]}]}
    hemma = {"views": [{"cards": [{"type": "custom:button-card", "template": "hemma_room"}]}]}
    dashes = {None: Dash(room), "home-hestara": Dash(room), "mine": Dash({"views": [{"cards": [{"type": "tile"}]}]}),
              "own-hestara": Dash(tile), "admin-hestara": Dash(room, admin=True), "empty": Dash(None), "old-hemma": Dash(hemma)}
    hass.data[LD] = SimpleNamespace(dashboards=dashes)
    sent.clear()
    rt.paths_ready = False
    rt.data["scope"] = "hestara"
    check("dashboards" not in rt.payload(None), "HA still starting: no list sent (browsers keep their cached one)")
    rt.data["scope"] = "all"
    check(asyncio.run(theme.async_set_scope(hass, "hestara")) is True, "scope hestara accepted")
    p = rt.payload(None)
    check(p["scope"] == "hestara" and p["dashboards"] == ["admin-hestara", "home-hestara", "lovelace", "old-hemma", "own-hestara"],
          f"Hestara dashboards (also one of the user's own with Hestara tiles): {p['dashboards']}")
    check(rt.payload(None, admin=False)["dashboards"] == ["home-hestara", "lovelace", "old-hemma", "own-hestara"],
          "an admin-only dashboard is not named to other users")
    check(FakeStore.saved["hestara.theme"]["scope"] == "hestara" and sent, "scope saved and sent")
    dashes["mine"].cfg = room
    dashes["home-hestara"].cfg = None  # a moment unreadable: keeps its place
    hass.async_create_task = lambda c: asyncio.get_running_loop().create_task(c)

    async def saved_dash():
        for fn in BUS.get("lovelace_updated", []):
            fn(None)
        for _ in range(3):
            await asyncio.sleep(0)

    asyncio.run(saved_dash())
    check(rt.payload(None)["dashboards"] == ["admin-hestara", "home-hestara", "lovelace", "mine", "old-hemma", "own-hestara"],
          "a saved dashboard joins the list")
    check(asyncio.run(theme.async_set_scope(hass, "rooms")) is False, "unknown scope refused")
    check(asyncio.run(theme.async_set_scope(hass, "all")) is True and rt.payload(None)["dashboards"] == [], "back to all")
    theme.async_unload_theme(hass)
    check(extra == [], "unload removes the page script")
    check(not BUS.get("lovelace_updated"), "unload stops listening")

    # 6. Second start: nothing taken over again (the choice stays)
    FakeStore.saved["frontend_theme"] = {L: "Hestara"}
    USERS["a"].data[N] = None
    hass2 = asyncio.run(setup(d))
    check(hass2.data["hestara"]["theme_rt"].design == "", "later choice stays")
    check(USERS["a"].data.get(N) is None, "notice not written twice")

    # 7. Former theme file: found by its marker, deleted only when it is Hestara's
    with open(os.path.join(d, "configuration.yaml"), "w") as f:
        f.write("frontend:\n  themes: !include_dir_merge_named themes\n")
    os.mkdir(os.path.join(d, "themes"))
    path = os.path.join(d, "themes", theme.OLD_THEME_FILE)
    check(theme.old_theme_file(d) is None, "no file, nothing found")
    with open(path, "w", encoding="utf-8") as f:
        f.write("# My own themes\nMine: {}\n")
    check(theme.old_theme_file(d) is None, "a file of the user's own is not Hestara's")
    theme.remove_old_theme_file(d)
    check(os.path.exists(path), "the user's own file stays")
    with open(path, "w", encoding="utf-8") as f:
        f.write(theme.OLD_THEME_MARKER + " und bei jedem Start aktualisiert – nicht bearbeiten.\nHestara: {}\n")
    check(theme.old_theme_file(d) == os.path.join("themes", theme.OLD_THEME_FILE), "Hestara's file found")
    theme.remove_old_theme_file(d)
    check(not os.path.exists(path), "removal of the integration deletes Hestara's file")

print("OK" if not FAILS else f"{len(FAILS)} failures")
sys.exit(1 if FAILS else 0)
