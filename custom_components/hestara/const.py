"""Constants of the Hestara integration (based on Casora, itself a fork of Hemma)."""

import json
from pathlib import Path

DOMAIN = "hestara"
# Our public repo: updates come anonymously from its releases (update_source.py).
UPDATE_REPO = "Hermie-Wormie/Hestara"
# Its GitHub id: HACS keys the repository's device and update entity by it (update.hacs_repo_id).
UPDATE_REPO_ID = "1501958619"

# manifest.json is the single source of truth: HACS reads it.
VERSION = json.loads(
    (Path(__file__).parent / "manifest.json").read_text(encoding="utf-8")
)["version"]

URL_BASE = "/hestara_panel"

SCRIPTS_URL_BASE = "/hestara_scripts"
SCRIPTS_DIR = f"custom_components/{DOMAIN}/scripts"

# Order matters: hestara-core defines what the others build on, and hestara-i18n
# wants to be in place before core flushes its waiter queue.
SHARED_SCRIPTS = (
    "hestara-i18n.js",
    "hestara-core.js",
    "hestara-icons.js",
    "hestara-redirect.js",
    "layout-offsets.js",
    "layout-card-modified.js",
    "smart-row.js",
    "filter-overlay.js",
    # Hestara: eigene Karten und eigene Erweiterungen (Lader für scripts/local/)
    "hestara-swipe-card.js",
    "hestara-chart.js",
    "hestara-local.js",
    # Übergang: alte Namen für nicht umgestellte Dashboards
    "hestara-kompat.js",
)

# Files hestara-core.js loads itself (not resources, so not in SHARED_SCRIPTS): their change time counts into
# core's ?v=, which core puts on the import, so a changed file is fetched anew.
CORE_PARTS = ("hestara-time.js",)

# Dashboard translation: the runtime plus one phrases file per language (scripts/i18n/<lang>.json),
# fetched with the runtime's ?v= – its stamp counts the language files too.
I18N_SCRIPT = "hestara-i18n.js"
I18N_DIR = "i18n"

# Lader, dessen ?v= aus der jüngsten Änderung seiner Module berechnet wird.
LOCAL_LOADER = "hestara-local.js"
LOCAL_MODULES_DIR = "local"

# Frühere Ressourcen aus www/, die jetzt die Integration ausliefert und die
# sonst doppelt laden würden – werden beim Start entfernt.
LEGACY_RESOURCES = ("/local/hemma/scripts/hemma-notify-local.js",)
# Ressourcen aus Hemma bzw. Hestara ≤ 0.1 (alte Adresse /hemma_scripts): werden entfernt.
LEGACY_SCRIPT_BASES = ("/hemma_scripts/",)

ASSETS_URL_BASE = "/hestara_assets"
ASSETS_DIR = f"custom_components/{DOMAIN}/assets"
USER_ASSETS_DIR = "www/hestara"
# Frühere Ablage (Hestara): füllt Lücken, wenn www/hestara eine Datei nicht hat.
LEGACY_USER_ASSETS_DIR = "www/hemma"
# Uploaded room photos: outside www (HA serves www as /local without auth), next to Hestara's
# other data folders (hestara_sicherungen, hestara_versionen). Served only by images.HestaraPhotoView.
PHOTOS_DIR = "hestara_photos"
PHOTO_URL_BASE = "/api/hestara/photo"

# The panel keeps the url it was given in 2.0.5; only its title changed.
PANEL_URL = "hestara-studio"
PANEL_TITLE = "Hestara Studio"
PANEL_ICON = "mdi:view-dashboard-edit"

# Registered at /hestara before the rename, so setup removes the old one.
LEGACY_PANEL_URL = "hemma"
