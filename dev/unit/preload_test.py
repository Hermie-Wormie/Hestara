"""Early fetch of the dashboard's core scripts (preload.py, Ladezeit stage 3.2), without a running HA.

  uv run --python 3.14 --with homeassistant python dev/unit/preload_test.py

Covers the preload URL (exactly the resource URLs of i18n, core and loader, in that order, plus hestara-time.js, which core
imports with core's own ?v=; nothing else), the
registration on every page (frontend.add_extra_js_url), the swap on a new stamp, none in yaml mode, the removal
on unload, and the browser side (scripts/hestara-preload.js: modulepreload only, not on settings pages).
"""

from __future__ import annotations

import asyncio
import os
import sys
from types import SimpleNamespace
from urllib.parse import parse_qs, urljoin, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, ROOT)

from custom_components.hestara import preload  # noqa: E402

FAILS: list[str] = []


def check(cond, msg):
    print(("ok   " if cond else "FAIL ") + msg)
    if not cond:
        FAILS.append(msg)


RES = {
    "hestara-i18n.js": "/hestara_scripts/hestara-i18n.js?v=11",
    "hestara-core.js": "/hestara_scripts/hestara-core.js?v=22",
    "hestara-local.js": "/hestara_scripts/hestara-local.js?v=33",
    "smart-row.js": "/hestara_scripts/smart-row.js?v=44",
}
url = preload.preload_url(5, RES)
parts = urlsplit(url)
q = parse_qs(parts.query)
check(parts.path == "/hestara_scripts/hestara-preload.js" and q["v"] == ["5"], f"preload script with its stamp: {url}")
TIME = "/hestara_scripts/hestara-time.js?v=22"
check(q["u"] == [",".join([RES["hestara-i18n.js"], RES["hestara-core.js"], TIME, RES["hestara-local.js"]])],
      "the resource URLs of i18n, core and loader, and hestara-time.js after core")
# The URL core imports hestara-time.js from: next to core (import.meta.url), carrying core's own search.
HOST = "https://ha.example"
core_url = HOST + RES["hestara-core.js"]
imported = urljoin(core_url, "./hestara-time.js" + urlsplit(core_url).query.join(["?", ""]))
check(urljoin(HOST + "/lovelace/0", q["u"][0].split(",")[2]) == imported,
      f"the preloaded hestara-time.js URL is byte-identical to the one core imports: {imported}")
check(preload.preload_url(5, {"hestara-i18n.js": RES["hestara-i18n.js"]}) is not None and "hestara-time" not in preload.preload_url(5, {"hestara-i18n.js": RES["hestara-i18n.js"]}),
      "no core resource: no hestara-time.js either")
check('"' not in url and "<" not in url, "safe inside HA's import(\"…\")")
check(preload.preload_url(5, {"smart-row.js": "x"}) is None, "nothing to preload: no script")

# Registration
registered: set[str] = set()
preload.add_extra_js_url = lambda hass, u: registered.add(u)
preload.remove_extra_js_url = lambda hass, u: registered.discard(u)


async def executor(fn, *args):
    return fn(*args)


hass = SimpleNamespace(data={}, async_add_executor_job=executor)
scripts = os.path.join(ROOT, "custom_components", "hestara", "scripts")
asyncio.run(preload.async_set_preload(hass, scripts, RES))
check(len(registered) == 1 and next(iter(registered)).startswith("/hestara_scripts/hestara-preload.js?v="), "registered on every page")
first = next(iter(registered))
asyncio.run(preload.async_set_preload(hass, scripts, RES))
check(registered == {first}, "same URLs: unchanged")
asyncio.run(preload.async_set_preload(hass, scripts, {**RES, "hestara-core.js": "/hestara_scripts/hestara-core.js?v=23"}))
check(len(registered) == 1 and first not in registered, "new stamp: the former one is replaced")
asyncio.run(preload.async_set_preload(hass, scripts, None))
check(not registered, "yaml mode (no resource URLs of its own): no preload")
asyncio.run(preload.async_set_preload(hass, scripts, RES))
preload.async_unload_preload(hass)
check(not registered, "unload removes it")

# Browser side
js = open(os.path.join(scripts, "hestara-preload.js"), encoding="utf-8").read()
check("modulepreload" in js and "import(" not in js.replace("import.meta", ""), "only announces, runs nothing")
check("config" in js and "hestara-studio" in js, "not on settings pages or in the Studio")
check("/hestara_scripts/" in js and "location.origin" in js, "only Hestara's own scripts on this server")

print("preload: " + ("ok" if not FAILS else f"{len(FAILS)} Fehler"))
sys.exit(1 if FAILS else 0)
