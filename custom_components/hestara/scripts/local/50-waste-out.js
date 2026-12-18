// ── Waste put out (issue #211) ───────────────────────────────────────────────
// On the pickup day (or the evening before, while the waste tile is active) a tap on the tile's icon confirms
// "put out": the tile hides until the next pickup, a notice offers „Rückgängig“. The waste popup carries the same
// as a switch row „Rausgestellt“ (on/off, so it is also the way back). The header line under the greeting keeps
// naming the pickup (hestaraHomeNext reads the bins, not this list); the bell's waste row for that pickup goes too.
// Shared by every device and user: the integration keeps the list (waste_out.py, hestara/waste_out/subscribe|set)
// and pushes changes to every open dashboard; localStorage only gives the first paint before the push arrives.
// A confirmation is keyed by the pickup („2026-11-20|restmüll“), so the next pickup has another key and the tile
// comes back by itself.
//   window._hestaraWasteOut.key(W, now)        → key of the pickup the tile is active for, or null
//   window._hestaraWasteOut.isOut(W, now)      → that pickup is confirmed
//   window._hestaraWasteOut.hidden(hass, vars) → the tile hides (template `hidden`)
//   window._hestaraWasteOut.due(hass, vars)    → an icon tap confirms (template `icon_tap_action`)
//   window._hestaraWasteOut.confirm(hass, vars)  icon tap
//   window._hestaraWasteOut.set(hass, key, out)  write (optimistic), push to the server
//   window._hestaraWasteOut.rowHtml(hass, W)   → the popup's „Rausgestellt“ row ('' when nothing is due)
(function () {
  if (window._hestaraWasteOut) return;
  var O = window._hestaraWasteOut = {};
  var LS = 'hestara_waste_out';
  var T = function (x) { return typeof window.hestaraTr === 'function' ? window.hestaraTr(x) : x; };
  var esc = function (t) { return (window.hestaraEsc || function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); })(t); };
  var rows = {};
  try {
    var cached = JSON.parse(localStorage.getItem(LS) || 'null');
    if (cached && typeof cached === 'object' && cached.rows && typeof cached.rows === 'object') rows = cached.rows;
  } catch (e) { /* first paint without the cache */ }
  var two = function (n) { return (n < 10 ? '0' : '') + n; };

  O.key = function (W, now) {
    if (!W || !W.next || W.days == null || !isFinite(W.days) || W.days < 0 || W.days > 1 || W.duty === false) return null;
    var d = new Date(now || Date.now());
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + W.days);
    var label = String(W.next.label || '').trim().toLowerCase();
    if (!label) return null;
    return (d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '|' + label).slice(0, 200);
  };
  O.isOut = function (W, now) {
    var k = O.key(W, now);
    return !!(k && rows[k] > 0);
  };
  O.rows = function () { return rows; };

  var wasteOf = function (hass, variables) {
    try { return window.hestaraDevice && window.hestaraDevice.waste ? window.hestaraDevice.waste(hass, variables || {}) : null; } catch (e) { return null; }
  };

  // ── Server list: subscribe once per connection ─────────────────────────────
  var conn = null;
  var apply = function (next) {
    var before = JSON.stringify(rows);
    rows = next && typeof next === 'object' ? next : {};
    try { localStorage.setItem(LS, JSON.stringify({ rows: rows })); } catch (e) { /* shared list only */ }
    if (JSON.stringify(rows) !== before) O.redraw();
  };
  O.ensure = function (hass) {
    var c = hass && hass.connection;
    if (!c || c === conn || typeof c.subscribeMessage !== 'function') return;
    conn = c;
    try {
      Promise.resolve(c.subscribeMessage(function (v) {
        if (conn === c && v && typeof v === 'object') apply(v.rows);
      }, { type: 'hestara/waste_out/subscribe' })).catch(function () { if (conn === c) conn = null; });
    } catch (e) { conn = null; }
  };
  // Waste tiles draw again (hidden or back); other tiles stay as they are.
  var isTrash = function (el) {
    var t = el && el._config && el._config.template;
    return /hestara_trash/.test(JSON.stringify(t || ''));
  };
  O.redraw = function () {
    try { if (typeof window.hestaraKickAll === 'function') window.hestaraKickAll('waste-out', isTrash); } catch (e) { /* the next state push redraws */ }
    // The bell's „Abfall heute/morgen“ row follows the confirmation (01-basis.js, #211).
    try { if (window._hestaraNotify && typeof window._hestaraNotify.refresh === 'function') window._hestaraNotify.refresh(); } catch (e) { /* next collect */ }
  };

  O.hidden = function (hass, variables) {
    if (window.hestaraInStudio && window.hestaraInStudio()) return false;
    O.ensure(hass);
    return O.isOut(wasteOf(hass, variables));
  };
  O.due = function (hass, variables) {
    O.ensure(hass);
    var W = wasteOf(hass, variables);
    return !!(O.key(W) && !O.isOut(W));
  };

  var notice = function (detail) {
    if (typeof window.hestaraNotice === 'function') { window.hestaraNotice(detail, { overPopup: true }); return; }
    var ha = document.querySelector('home-assistant');
    if (!ha) return;
    var ev = new Event('hass-notification', { bubbles: true, composed: true });
    ev.detail = detail;
    ha.dispatchEvent(ev);
  };
  O.set = function (hass, key, out) {
    if (!key) return Promise.resolve(false);
    var prev = rows[key];
    var next = Object.assign({}, rows);
    if (out) next[key] = Date.now(); else delete next[key];
    apply(next);
    O.ensure(hass);
    var c = hass && hass.connection;
    if (!c || typeof c.sendMessagePromise !== 'function') return Promise.resolve(true);
    return Promise.resolve(c.sendMessagePromise({ type: 'hestara/waste_out/set', key: key, out: !!out })).then(function (r) {
      if (r && r.rows) apply(r.rows);
      return true;
    }, function () {
      // Not saved (older integration, no connection): back to what it was, and say so.
      var back = Object.assign({}, rows);
      if (prev) back[key] = prev; else delete back[key];
      apply(back);
      notice({ message: T('Hat nicht geklappt') });
      return false;
    });
  };
  O.confirm = function (hass, variables) {
    var W = wasteOf(hass, variables), key = O.key(W);
    if (!key) return;
    if (window.hestaraHaptic) window.hestaraHaptic('success');
    O.set(hass, key, true).then(function (ok) {
      if (!ok) return;
      notice({ message: T('Müll ist rausgestellt'), duration: 6000,
        action: { text: T('Rückgängig'), action: function () { O.set(hass, key, false); } } });
    });
  };

  // ── Popup row ──────────────────────────────────────────────────────────────
  var switchHtml = function (key, on) {
    return '<div role="switch" tabindex="0" aria-label="' + esc(T('Rausgestellt')) + '" aria-checked="' + (on ? 'true' : 'false') + '"'
      + ' data-hestara-wasteout="' + esc(key) + '" style="position:relative;width:44px;height:26px;cursor:pointer;'
      + 'border-radius:999px;flex:none;transition:background .2s ease;background:'
      + (on ? 'var(--hestara-sw-on, var(--hestara-lps-switch-on, #B67A50))' : 'var(--hestara-sw-off, rgba(58,50,43,0.38))') + ';">'
      + '<div style="position:absolute;top:3px;left:' + (on ? '21px' : '3px') + ';width:20px;height:20px;border-radius:50%;pointer-events:none;'
      + 'background:var(--hestara-lps-knob, #fff);box-shadow:var(--hestara-sw-ks, 0 1px 3px rgba(0,0,0,0.2));transition:left .2s ease;"></div></div>';
  };
  var innerRowHtml = function (W, key, on) {
    var UI = window._hestaraUI;
    if (!UI || !UI.group) return '';
    return UI.group([{
      icon: on ? 'mdi:check' : (W.next.icon || 'mdi:trash-can-outline'), iconTone: on ? 'good' : (W.next.color || null),
      label: 'Rausgestellt',
      sub: on ? 'Kachel bis zur nächsten Abholung ausgeblendet' : W.next.label + ' · ' + window.hestaraDayWord(W.days),
      active: on, tappable: true, noChev: true, endHtml: switchHtml(key, on),
    }]);
  };
  O.rowHtml = function (hass, W) {
    O.ensure(hass);
    var key = O.key(W);
    if (!key) return '';
    var on = !!(rows[key] > 0);
    // ha-card.disabled: the popup's content card has no tap action, its rows still take taps.
    return '<style>ha-card.disabled{pointer-events:auto!important;}</style>'
      + '<div data-hestara-wasteout-box="" data-hestara-wasteout-w="' + esc(JSON.stringify({ label: W.next.label, color: W.next.color || null, icon: W.next.icon || null, days: W.days })) + '">'
      + innerRowHtml(W, key, on) + '</div>';
  };
  // A tap on the row or its switch flips it; the row redraws at once (the tile behind hides or comes back).
  var flip = function (box, key) {
    var hass = (document.querySelector('home-assistant') || {}).hass;
    var on = !(rows[key] > 0);
    if (window.hestaraHaptic) window.hestaraHaptic('selection');
    O.set(hass, key, on);
    var W = null;
    try { W = JSON.parse(box.getAttribute('data-hestara-wasteout-w') || 'null'); } catch (e) { W = null; }
    if (W && W.label) box.innerHTML = innerRowHtml({ next: { label: W.label, color: W.color, icon: W.icon }, days: W.days }, key, on);
  };
  // #306: the popup cancels the touchend, so on a touch device no click follows a finger; hestaraTap counts the
  // finger on touchend (a swipe does not count, the click echo is swallowed), a mouse click and Enter/Space too.
  var hitOf = function (path) {
    var key = null, box = null;
    for (var i = 0; i < path.length; i++) {
      var n = path[i];
      if (!n || n.nodeType !== 1) continue;
      if (!key && n.hasAttribute('data-hestara-wasteout')) key = n.getAttribute('data-hestara-wasteout');
      if (!key && n.classList && n.classList.contains('hui-row')) {
        var sw = n.querySelector('[data-hestara-wasteout]');
        if (sw) key = sw.getAttribute('data-hestara-wasteout');
      }
      if (n.hasAttribute('data-hestara-wasteout-box')) { box = n; break; }
    }
    return key && box ? { box: box, key: key } : null;
  };
  // hestara-core loads first (hestara-local waits for it); unit tests may load this module alone.
  if (typeof window.hestaraTap === 'function') window.hestaraTap(window, hitOf, function (hit) { flip(hit.box, hit.key); });
})();
