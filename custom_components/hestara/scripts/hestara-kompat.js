// Hestara – Übergangsschicht für Dashboards, die noch alte Hemma-Namen nutzen.
//
// Nach der Umbenennung heißen Karten, Vorlagen und JS-Helfer „hestara…“. Ein nicht
// umgestelltes Dashboard (Dienst hestara.umstellen) findet seine Karten und Helfer
// trotzdem: Die alten Element-Namen werden als Alias registriert und die alten
// window-Namen zeigen auf die neuen. Entfällt, sobald alle Dashboards umgestellt sind.
(function () {
  if (window.__hestaraKompat) return;
  window.__hestaraKompat = true;

  // Ist Hemma selbst noch installiert, bringt es seine hemma-…-Elemente und window.hemma…
  // mit. Dann nichts vorwegnehmen: Ein Alias, der vor Hemmas Skript da ist, lässt dessen
  // customElements.define scheitern („already been used“), und ein window-Zwilling würde
  // Hemmas Zuweisung auf die Hestara-Funktion umleiten. HA hängt alle Ressourcen auf
  // einmal ein – diese Datei steht als letzte in der Liste, Hemmas <script> sind also da.
  var HEMMA = !!document.querySelector('script[src*="/hemma_scripts/"], script[src*="/local/hemma/scripts/"]');

  var ELEMENTS = ['hestara-filter-overlay', 'hestara-mobile-nav', 'hestara-nav', 'hestara-nav-bar',
    'hestara-popup', 'hestara-popup-hass', 'hestara-smart-row', 'hestara-swipe-card'];
  ELEMENTS.forEach(function (name) {
    var old = name.replace(/^hestara-/, 'hemma-');
    customElements.whenDefined(name).then(function () {
      // Mit Hemma: abwarten, ob Hemma das Element selbst anmeldet; nur Fehlendes ergänzen.
      return HEMMA ? Promise.race([customElements.whenDefined(old), new Promise(function (r) { setTimeout(r, 10000); })]) : null;
    }).then(function () {
      if (customElements.get(old)) return;
      var C = customElements.get(name);
      try { customElements.define(old, class extends C {}); } catch (e) { /* schon belegt */ }
    });
  });

  // window._hestaraX → window._hemmaX, window.hestaraX → window.hemmaX, HESTARA_X → HEMMA_X
  // Selbst angelegte Zwillinge (Accessoren) – die Gegenrichtung fasst sie nicht an.
  var made = {};
  function twin(key) {
    if (HEMMA) return;
    var old = key.replace(/^_hestara/, '_hemma').replace(/^hestara/, 'hemma').replace(/^HESTARA_/, 'HEMMA_');
    if (old === key || made[key] || Object.prototype.hasOwnProperty.call(window, old)) return;
    try {
      Object.defineProperty(window, old, {
        configurable: true,
        get: function () { return window[key]; },
        set: function (v) { window[key] = v; },
      });
      made[old] = true;
    } catch (e) { /* nicht umlegbar */ }
  }
  // Gegenrichtung (03.10.2026): Eigene Module des Nutzers (z. B. /local/hemma-local/…, als
  // Ressource geladen) setzen noch window._hemmaX, die umgezogenen Vorlagen rufen window._hestaraX.
  // Fehlt _hestaraX (Hestara selbst definiert es nicht), zeigt es auf _hemmaX. Legt ein Hestara-Modul
  // _hestaraX später selbst an, ersetzt die Zuweisung den Zwilling – Hestaras Fassung gewinnt, das
  // Modul des Nutzers bleibt unter seinem alten Namen unberührt.
  // Erst nach den Hestara-Modulen (hestara-local-loaded, spätestens nach 30 s): Sonst steht ein
  // Zwilling schon da, wenn ein Modul mit „if (window._hestaraX) return;“ prüft – der Getter
  // liefert dann das alte Nutzer-Modul, Hestaras Fassung startet nie (Issue #14, _hestaraTank).
  function twinBack(key) {
    if (HEMMA || made[key]) return;
    if (!window._hestaraLocalLoaded && (typeof performance === 'undefined' || performance.now() < 30000)) return;
    var neu = key.replace(/^_hemma/, '_hestara').replace(/^hemma/, 'hestara').replace(/^HEMMA_/, 'HESTARA_');
    if (neu === key || Object.prototype.hasOwnProperty.call(window, neu)) return;
    try {
      Object.defineProperty(window, neu, {
        configurable: true,
        enumerable: false,
        get: function () { return window[key]; },
        set: function (v) {
          Object.defineProperty(window, neu, { configurable: true, enumerable: true, writable: true, value: v });
          delete made[neu];
        },
      });
      made[neu] = true;
    } catch (e) { /* nicht umlegbar */ }
  }
  function sweep() {
    Object.keys(window).forEach(function (k) {
      if (/^(_hestara|hestara|HESTARA_)/.test(k)) twin(k);
      else if (/^(_hemma|hemma|HEMMA_)/.test(k)) twinBack(k);
    });
  }
  sweep();
  // Module laden nach und nach (hestara-local.js, eigene Ressourcen) – mehrmals nachziehen.
  [1000, 3000, 8000, 20000, 31000, 45000].forEach(function (ms) { setTimeout(sweep, ms); });
  window.addEventListener('hestara-local-loaded', function () { sweep(); });
  window.__hestaraKompatSweep = sweep;

  // Theme-Variablen: HA schreibt das aktive Theme inline auf <html>. Das Hestara-Theme
  // kennt nur --hestara-…, alte Hemma-Dashboards lesen --hemma-…. Ohne Brücke fallen sie
  // auf ihre Fallbacks zurück (z. B. weiße Schrift auf aktiven Karten). Ein echtes
  // Hemma-Theme setzt seine Werte ebenfalls inline und gewinnt damit vor dieser Regel.
  var bridge = document.createElement('style');
  bridge.id = 'hestara-kompat-vars';
  var last = '';
  function bridgeVars() {
    var st = document.documentElement.style;
    var own = {};
    var out = [];
    for (var i = 0; i < st.length; i++) if (st[i].indexOf('--hemma-') === 0) own[st[i]] = true;
    for (var j = 0; j < st.length; j++) {
      var k = st[j];
      if (k.indexOf('--hestara-') !== 0) continue;
      var old = '--hemma-' + k.slice(10);
      if (!own[old]) out.push(old + ':var(' + k + ')');
    }
    var css = out.length ? ':root{' + out.join(';') + '}' : '';
    if (css === last) return;
    last = css;
    bridge.textContent = css;
    if (!bridge.isConnected) document.head.appendChild(bridge);
  }
  bridgeVars();
  new MutationObserver(bridgeVars).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
})();
