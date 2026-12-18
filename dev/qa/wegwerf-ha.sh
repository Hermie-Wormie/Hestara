#!/bin/sh
# Wegwerf-Test-HA fürs parallele Gate (dev/qa/gate.sh): je Zustand ein eigener Docker-Container
# (tools/ha-docker.sh; ohne Docker: HESTARA_HA_BACKEND=venv) „hestara-gate-<name>“ mit einer Kopie des Zustands aus ~/hestara-haus/zustaende/ – hestara-test
# (:8124) und ~/hestara-haus/config bleiben unberührt.
#
#   dev/qa/wegwerf-ha.sh start <name> <port> arbeit|frisch|stress|demo   anlegen + starten (ohne Warten)
#                                                                    HA-Version: HESTARA_HA_VERSION=… (z. B. beta),
#                                                                    sonst die Standardversion von tools/ha-venv.sh
#   dev/qa/wegwerf-ha.sh wait  <name> <port>                         warten, bis es bereit ist
#   dev/qa/wegwerf-ha.sh weg   <name>                                HA beenden + Daten entfernen
#   dev/qa/wegwerf-ha.sh konten <name> <port>                        für Nutzertests: Benutzer „Kind“ (kein Admin)
#                                                                    + Handy-Empfänger im Lüften-Coach (wegwerf-testkonten.mjs)
#
# Eingespielt wird wie bei dev/haus.sh sync der Arbeitsstand dieses Checkouts (custom_components/hestara
# und dev/hestara_mock, im Zustand stress dazu stress.json). Die i18n-Dateien baut gate.sh vorher
# einmal (build-i18n) – hier wird nur kopiert. Daten: ~/hestara-agents/gate/<name>/config
set -e
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
NODE="${NODE:-/opt/homebrew/opt/node@22/bin/node}"
[ -x "$NODE" ] || NODE="$(command -v node)"
cmd="$1"; name="$2"
case "$name" in ''|*[!a-z0-9-]*) echo "wegwerf-ha: Name nur a-z0-9-" >&2; exit 2 ;; esac
N="hestara-gate-$name"; D="$HOME/hestara-agents/gate/$name"
HAV="$REPO/tools/ha-${HESTARA_HA_BACKEND:-docker}.sh"

case "$cmd" in
  weg)
    "$HAV" stop "$D/config"
    rm -rf "$D"
    exit 0 ;;
  konten)
    # Nur auf Wunsch (Nutzertests), nicht im Gate: ein zweiter Benutzer ändert z. B. „Wer sieht das?“.
    P="$3"
    case "$P" in ''|*[!0-9]*|8124|8123) echo "wegwerf-ha: Port $P nicht erlaubt" >&2; exit 2 ;; esac
    "$HAV" laeuft "$D/config" || { echo "wegwerf-ha: $N läuft nicht" >&2; exit 1; }
    HESTARA_URL="http://localhost:$P" "$NODE" "$REPO/dev/qa/wegwerf-testkonten.mjs"
    # Optionen geändert → Hestara lädt neu; danach wieder bereit sein.
    HESTARA_URL="http://localhost:$P" "$NODE" "$REPO/dev/qa/bereit.mjs" --max 120
    exit 0 ;;
  wait)
    P="$3"
    i=0; until curl -s -o /dev/null -w '%{http_code}' "http://localhost:$P/manifest.json" | grep -q 200; do
      i=$((i+1)); [ $i -gt 120 ] && { echo "$N antwortet nicht (Port $P)"; "$HAV" log "$D/config" 30; exit 1; }; /bin/sleep 2
    done
    # --recorder: from a saved state the recorder first catches up on missed statistics and the test house's demo
    # history, and records no new state until then (r303); wait for it, at most 5 minutes (bereit.mjs, step 5).
    HESTARA_URL="http://localhost:$P" "$NODE" "$REPO/dev/qa/bereit.mjs" --max 120 --recorder 300
    echo "$N bereit (Port $P)"
    exit 0 ;;
  start) ;;
  *) echo "Aufruf: $0 start <name> <port> <zustand> | wait <name> <port> | konten <name> <port> | weg <name>" >&2; exit 2 ;;
esac

P="$3"; Z="$4"
case "$P" in ''|*[!0-9]*|8124|8123) echo "wegwerf-ha: Port $P nicht erlaubt" >&2; exit 2 ;; esac
case "$Z" in arbeit|frisch|stress|demo) ;; *) echo "wegwerf-ha: Zustand arbeit|frisch|stress|demo" >&2; exit 2 ;; esac
SRC="$Z"; [ "$Z" = stress ] && SRC=frisch
TGZ="$HOME/hestara-haus/zustaende/$SRC.tgz"
[ -f "$TGZ" ] || { echo "wegwerf-ha: $TGZ fehlt" >&2; exit 1; }

"$HAV" stop "$D/config"
rm -rf "$D"; mkdir -p "$D"
tar -xzf "$TGZ" -C "$D"
CFG="$D/config"
# The states were made in Docker, where the config lives at /config; YAML dashboards (Hemma test
# dashboards) include their files by that absolute path, which does not exist without Docker.
[ "${HESTARA_HA_BACKEND:-docker}" = docker ] || grep -rlE '!include[a-z_]* /config/' "$CFG/dashboards" 2>/dev/null | while IFS= read -r f; do
  sed -i '' -E "s#(!include[a-z_]*) /config/#\\1 $CFG/#g" "$f"
done
rsync -a --delete --exclude __pycache__ --exclude panel/hestara-studio.js "$REPO/custom_components/hestara/" "$CFG/custom_components/hestara/"
rsync -a --exclude __pycache__ --exclude stress.json "$REPO/dev/hestara_mock/" "$CFG/custom_components/hestara_mock/"
# demo: neutrales Demo-Haus (wie dev/haus.sh demo) – Fixture aus dev/demo/demo_fixture.py, nie die Test-Fixture.
if [ "$Z" = demo ]; then
  # Fixture und Wortliste sind nicht im Repo – in einem Worktree liegen sie im Haupt-Checkout.
  MAIN="$(cd "$(git -C "$REPO" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)"
  F="$REPO/dev/hestara_mock/fixture.json"; [ -f "$F" ] || F="$MAIN/dev/hestara_mock/fixture.json"
  W="$REPO/dev/demo/privat.json"; [ -f "$W" ] || W="$MAIN/dev/demo/privat.json"
  [ -f "$W" ] || { echo "wegwerf-ha: dev/demo/privat.json fehlt – demo abgebrochen" >&2; exit 1; }
  (cd /tmp && HESTARA_MOCK_FIXTURE="$F" HESTARA_DEMO_PRIVAT="$W" python3 "$REPO/dev/demo/demo_fixture.py" "$CFG/custom_components/hestara_mock/fixture.json" >/dev/null)
  # Energie-Kachel mit Solar, Akku und Netz (Variablen wie im Studio).
  python3 "$REPO/dev/demo/demo_fixture.py" --dashboards "$CFG" >/dev/null
fi
if [ "$Z" = stress ]; then
  python3 "$REPO/dev/stress/stress_fixture.py" "$CFG/custom_components/hestara_mock/stress.json" >/dev/null
else
  rm -f "$CFG/custom_components/hestara_mock/stress.json"
fi
# Szenen aus dem Studio („Aus aktuellem Zustand“) landen in scenes.yaml – HA lädt sie nur mit dieser
# Zeile. Die Zustände haben sie nicht; jeder Tester musste sie nachtragen (Nutzertest 3).
grep -q '^scene:' "$CFG/configuration.yaml" 2>/dev/null || printf '\nscene: !include scenes.yaml\n' >> "$CFG/configuration.yaml"
[ -f "$CFG/scenes.yaml" ] || echo '[]' > "$CFG/scenes.yaml"
echo "$Z" > "$D/zustand"
# HESTARA_HA_VERSION: andere HA-Version (z. B. beta vor dem nächsten HA-Release); sonst die Standardversion.
HA_NAME="$N" "$HAV" start "$CFG" "$P" "${HESTARA_HA_VERSION:-}" >/dev/null
echo "$N gestartet: $Z auf Port $P"
