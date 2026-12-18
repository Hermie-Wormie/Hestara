// Hestara-Ergänzungen für das Studio-Panel (hestara-panel.js bleibt unverändert).
//
// Handy-Vorschau: Die Glas-Navigation unten (Home / Räume / Szenen) ist eine
// Hestara-eigene Karte (scripts/local/04-navigation.js). Das Panel zeichnet seine
// Vorschau aus dem eigenen Modell und kennt sie nicht – hier wird sie als
// nicht bedienbare Nachbildung in den Handy-Rahmen gesetzt, maßstabsgetreu
// zur echten Leiste (280 × 60 px auf einem 390 px breiten Handy).
(() => {
  if (window.__hestaraPanelAddons) return;
  window.__hestaraPanelAddons = true;

  // Schrift: Die Vorschau verlangt „Hanken Grotesk“ ohne Ersatz. Die Schrift kommt
  // sonst nur als Dashboard-Ressource – wer das Panel direkt öffnet, sah Times.
  if (!document.querySelector('link[data-hestara-font]')) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "/hestara_assets/fonts/hanken-grotesk.css";
    link.setAttribute("data-hestara-font", "");
    document.head.appendChild(link);
  }
  // Studio font (1.3): Inter 4.1 from the official release (rsms/inter), shipped locally, no
  // third-party servers. Own family name with weights 100-900; the dashboard "Inter"
  // (assets/fonts/hanken-grotesk.css, 400-900) uses the same file, so the Studio with its
  // preview downloads it once. Loaded only when the theme sets --hestara-font-studio (Hestara,
  // Nebel). The version is in the file name: a new font gets a new address.
  if (!document.getElementById("hestara-studio-font")) {
    const face = document.createElement("style");
    face.id = "hestara-studio-font";
    face.textContent = '@font-face{font-family:"Hestara Studio Inter";'
      + 'src:url("/hestara_assets/fonts/inter-4.1-latin-var.woff2") format("woff2");'
      + "font-weight:100 900;font-style:normal;font-display:swap}";
    document.head.appendChild(face);
  }

  const PHONE_WIDTH = 390;
  const LABELS = {
    de: ["Zuhause", "Räume", "Szenen"],
    en: ["Home", "Rooms", "Scenes"],
  };
  const CSS = `
    .hestara-mnav{position:absolute;left:50%;bottom:6px;z-index:5;pointer-events:none;
      width:280px;height:60px;border-radius:30px;box-sizing:border-box;padding:6px;display:flex;gap:4px;
      transform-origin:50% 100%;
      background:rgba(40,40,44,0.55);backdrop-filter:blur(28px) saturate(180%);-webkit-backdrop-filter:blur(28px) saturate(180%);
      box-shadow:0 10px 30px -10px rgba(0,0,0,0.55), inset 0 0.5px 0 rgba(255,255,255,0.22);
      font-family:inherit;}
    .hestara-mnav span.b{flex:1 1 0;border-radius:24px;display:flex;flex-direction:column;align-items:center;justify-content:center;
      gap:2px;font-family:inherit;font-size:11px;font-weight:500;letter-spacing:.01em;color:rgba(255,255,255,0.72);}
    .hestara-mnav span.b.on{background:rgba(255,255,255,0.14);color:#fff;}
    .hestara-mnav ha-icon{--mdc-icon-size:24px;width:24px;height:24px;display:flex;align-items:center;justify-content:center;}
    .hestara-mnav span.b.on ha-icon, .hestara-mnav span.b.on i{color:var(--hestara-color-teal, #00C3D0);}
    .hestara-mnav span.b > span{max-width:84px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
    .hestara-mnav i{width:24px;height:24px;display:block;background:currentColor;
      -webkit-mask:url(/hestara_assets/icons/rooms.svg?v=3) center/contain no-repeat;mask:url(/hestara_assets/icons/rooms.svg?v=3) center/contain no-repeat;}
  `;

  let lang = "en";

  // Wie die echte Leiste: in einem Raum leuchtet „Räume“ mit Symbol und Namen des Raums.
  function roomOf(panel) {
    const f = String((panel && panel._phoneFilter) || "");
    if (f.indexOf("room:") !== 0) return null;
    const name = f.slice(5);
    const I = window.__hestaraPanelInternals || {};
    const rooms = (((panel._pair || {}).desktop || panel._state || {}).compact || {}).rooms || [];
    const room = rooms.find((r) => r && r.name === name) || null;
    const glyph = I.roomGlyph ? I.roomGlyph(name, room) : "rooms";
    return { name, icon: I.roomIconSrc ? I.roomIconSrc(glyph) : "/hestara_assets/icons/" + glyph + ".svg" };
  }

  const esc = window.hestaraEsc || ((s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));

  function build(phone, room) {
    const labels = LABELS[lang] || LABELS[lang.split("-")[0]] || LABELS.en;
    const nav = document.createElement("div");
    nav.className = "hestara-mnav";
    nav.setAttribute("data-no-i18n", "");
    nav.setAttribute("data-lang", lang);
    nav.setAttribute("data-room", room ? room.name : "");
    const mask = room ? ` style="-webkit-mask-image:url('${esc(room.icon)}');mask-image:url('${esc(room.icon)}')"` : "";
    nav.innerHTML =
      `<span class="b${room ? "" : " on"}"><ha-icon icon="mdi:home-variant"></ha-icon><span>${labels[0]}</span></span>` +
      `<span class="b${room ? " on" : ""}"><i${mask}></i><span>${room ? esc(room.name) : labels[1]}</span></span>` +
      `<span class="b"><ha-icon icon="mdi:palette-outline"></ha-icon><span>${labels[2]}</span></span>`;
    if (getComputedStyle(phone).position === "static") phone.style.position = "relative";
    phone.appendChild(nav);
    return nav;
  }

  // Desktop-Vorschau: Hestara nutzt am Desktop die Glas-Pille der Tablet-Navigation
  // (scripts/local/01-basis.js). Die Tablet-Regeln des Panels werden zur Laufzeit für
  // Desktop übernommen – so bleiben sie bei Panel-Updates synchron. Größen = unsere
  // Desktop-Werte (46 px Pille, 6 px Innenabstand, Zeile 33 px, 265 px Randreserve)
  // mal Vorschau-Maßstab 0,583.
  const DESKTOP_VARS = `.card.map.size-desktop{--nav-top:28px;--nav-h:26.8px;--nav-inset:3.5px;--nav-gap:2.4px;
    --nav-label:10.5px;--nav-label-h:19.8px;--nav-pad-x:9.5px;--nav-reserve:154.5px;--chrome-top:37.2px;--chrome-font:10.5px;
    --chrome-top-btn:calc(var(--nav-top) + (var(--nav-h) - var(--chrome-btn)) / 2);}`
    // Uhr und Symbole rechts auf die Mitte der Pille – wie im echten Dashboard eine Linie.
    + `.card.map.size-desktop .mini-time{top:calc(var(--nav-top) + var(--nav-h) / 2);transform:translateY(-50%);line-height:1;}`;

  function desktopPill(root) {
    let src = "";
    root.querySelectorAll("style").forEach((s) => { if (s.id !== "hestara-addons-css") src += s.textContent; });
    const rules = src.match(/\.size-tablet \.mini-(?:nav|tabs|tab|time)[^{]*\{[^}]*\}/g) || [];
    return rules.map((r) => r.split(".size-tablet").join(".size-desktop")).join("\n") + "\n" + DESKTOP_VARS;
  }

  function sync(root) {
    if (!root.getElementById("hestara-addons-css")) {
      const st = document.createElement("style");
      st.id = "hestara-addons-css";
      st.textContent = CSS + desktopPill(root);
      root.appendChild(st);
    }
    const room = roomOf(root.host);
    root.querySelectorAll(".miniphone").forEach((phone) => {
      let nav = phone.querySelector(":scope > .hestara-mnav");
      if (nav && (nav.getAttribute("data-lang") !== lang
        || nav.getAttribute("data-room") !== (room ? room.name : ""))) { nav.remove(); nav = null; }
      if (!nav) nav = build(phone, room);
      const s = (phone.clientWidth || PHONE_WIDTH) / PHONE_WIDTH;
      const tf = `translateX(-50%) scale(${s})`;
      if (nav.style.transform !== tf) nav.style.transform = tf;
    });
  }

  customElements.whenDefined("hestara-panel").then(() => {
    const C = customElements.get("hestara-panel");
    const desc = Object.getOwnPropertyDescriptor(C.prototype, "hass");
    if (!desc || !desc.set || C.prototype.__hestaraAddonsHooked) return;
    C.prototype.__hestaraAddonsHooked = true;
    Object.defineProperty(C.prototype, "hass", {
      configurable: true,
      get: desc.get,
      set(h) {
        desc.set.call(this, h);
        lang = (h && ((h.locale && h.locale.language) || h.language)) || "en";
        const root = this.shadowRoot;
        if (!root) return;
        if (!root.__hestaraAddonsObs) {
          let queued = false;
          root.__hestaraAddonsObs = new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; sync(root); });
          });
          root.__hestaraAddonsObs.observe(root, { childList: true, subtree: true });
        }
        // Every state change in the house lands here; the observer already covers redraws,
        // so sync only on the first call and when the language changed.
        if (root.__hestaraAddonsLang === lang) return;
        root.__hestaraAddonsLang = lang;
        sync(root);
      },
    });
  });
})();

// Design & Bedienung (Schlüssel „General“) → Design: dieselbe Wahl wie im Einrichtungsassistenten, jederzeit änderbar.
customElements.whenDefined("hestara-panel").then(() => {
  const P = customElements.get("hestara-panel").prototype;
  if (P.__hestaraLookRow) return;
  P.__hestaraLookRow = true;
  // The preview needs no values of its own here: hestara-panel.js sets .soft on the preview card and
  // reads the theme variables itself (light and dark, also when switching without a reload).
  // The design comes from the integration (window.hestaraTheme, scripts/hestara-theme.js); "" = own HA theme.
  const themeNow = (panel) => {
    if (panel._lookNow) return panel._lookNow;
    const CT = window.hestaraTheme;
    const shown = CT ? CT.active(panel._hass) : "";
    if (shown) return shown;
    const t = (panel._hass && panel._hass.themes) || {};
    const sel = panel._hass && panel._hass.selectedTheme && panel._hass.selectedTheme.theme;
    return (sel && sel !== "default") ? sel : t.default_theme;
  };
  // The design applies to all dashboards right away (setting of the integration, not part of "Save"),
  // lässt sich aber mit Rückgängig zurücknehmen: der Undo-Eintrag trägt das vorige Design.
  const undo = P._undo;
  P._undo = function () {
    const stack = this._undoStack || [];
    const top = stack[stack.length - 1];
    const r = undo.apply(this, arguments);
    if (top && top.look) {
      this._lookNow = top.look;
      Promise.resolve(this._applyTheme(top.look)).then(() => this._renderForm());
    }
    return r;
  };
  // Die Design-Auswahl gilt für alle Dashboards und steht darum unter „Einstellungen › Design“
  // (hestara-panel-settings.js). Im Abschnitt „Bedienung“ des Dashboards bleibt nur ein Verweis dorthin.
  const renderForm = P._renderForm;
  P._renderForm = function () {
    const r = renderForm.apply(this, arguments);
    const card = this.$("pane") && this.$("pane").querySelector('section.card[data-k="General"]');
    if (!card || card.querySelector(".hestara-looklink")) return r;
    const tr = (x) => (window.hestaraI18n ? window.hestaraI18n.t(x) : x);
    const link = document.createElement("button");
    link.type = "button";
    link.className = "ghost hestara-looklink";
    link.style.cssText = "display:block;margin:2px 0 12px;padding:8px 0;min-height:0;height:auto;background:none;box-shadow:none;"
      + "color:var(--hestara-studio-link, var(--accent, #B67A50));font-weight:600;text-align:left";
    link.setAttribute("data-no-i18n", "");
    link.textContent = tr("Design (for all dashboards) ›");
    link.onclick = () => this._hestaraShowDesign();
    const head = card.querySelector(".chead");
    card.insertBefore(link, head ? head.nextSibling : card.firstChild);
    return r;
  };
  // Zur Seite „Einstellungen › Design“ (Desktop: Seite, Handy: Blatt).
  P._hestaraShowDesign = function () {
    if (this._bLeavePages) this._bLeavePages();
    this._bOpen = true;
    if (typeof this._csShow === "function") return this._csShow("design");
  };
  // Design-Auswahl (Karten mit Bild) in host zeichnen – für „Einstellungen › Design“.
  P._hestaraLookPicker = function (host) {
    const CT = window.hestaraTheme;
    const names = CT ? CT.names() : [];
    const themes = ((window.__hestaraPanelInternals || {}).HESTARA_THEMES || [])
      .filter((x) => CT && (!names.length || names.includes(x.name)));
    if (!host || !themes.length) return false;
    const t = this._hass.themes || {};
    const cur = themeNow(this);
    const ours = themes.find((x) => x.name === cur || (x.aliases || []).includes(cur));
    const tr = (x) => (window.hestaraI18n ? window.hestaraI18n.t(x) : x);
    const dark = !(t.darkMode === false);
    if (!this.shadowRoot.getElementById("hestara-look-css")) {
      const st = document.createElement("style");
      st.id = "hestara-look-css";
      st.textContent = ""
        // M10 (Weich-Audit): alle Designs nebeneinander (höchstens drei) statt Raster mit Lücke, Namen einzeilig.
        + ".hestara-looks{display:grid;grid-template-columns:repeat(var(--hestara-looks-n,3),minmax(0,1fr));gap:12px;padding:12px 0 14px}"
        + ".hestara-lookcard b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
        + ".hestara-looktag{display:block;margin-top:-4px;font-size:11px;font-weight:500;letter-spacing:.02em;color:var(--ink-2)}"  /* ds-17: Text 2 statt .6 */
        + ".hestara-lookcard{appearance:none;border:0;margin:0;padding:0;background:none;box-shadow:none;cursor:pointer;"
        + "display:flex;flex-direction:column;gap:7px;text-align:left;color:var(--ink,#fff);min-width:0}"
        + ".hestara-lookcard:hover{filter:none}"
        + ".hestara-lookshot{display:block;aspect-ratio:16/10;border-radius:var(--r-m);background:rgba(255,255,255,.08) center/cover no-repeat;"
        + "box-shadow:inset 0 0 0 1px rgba(255,255,255,.12);transition:box-shadow .15s}"
        + ".hestara-lookcard[aria-checked=true] .hestara-lookshot{box-shadow:0 0 0 2px var(--hestara-studio-accent, var(--hestara-color-teal,#00C3D0)),inset 0 0 0 1px rgba(255,255,255,.12)}"
        + ".hestara-lookcard b{font-size:var(--t-foot);font-weight:600}"
        + ".hestara-lookcard[aria-checked=true] b{color:var(--hestara-studio-accent, var(--hestara-color-teal,#00C3D0))}"
        + ".hestara-lookcard:disabled{cursor:progress;opacity:.7}";
      this.shadowRoot.appendChild(st);
    }
    const box = document.createElement("div");
    box.className = "subcard hestara-look";
    // Small cards (one per design) with a real screenshot each, like the setup assistant, instead of a
    // plain list: the choice is seen, not read.
    const grid = document.createElement("div");
    grid.className = "hestara-looks";
    grid.setAttribute("role", "radiogroup");
    grid.setAttribute("aria-label", tr("Dashboard design"));
    let now = ours ? ours.name : (cur || "");
    const cards = [];
    const paint = () => cards.forEach((c) => c.setAttribute("aria-checked", c.dataset.theme === now ? "true" : "false"));
    const add = (name, label, img, ph) => {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "hestara-lookcard";
      c.dataset.theme = name;
      c.setAttribute("role", "radio");
      const shot = document.createElement("span");
      shot.className = "hestara-lookshot";
      if (img) shot.style.backgroundImage = "url('" + img + "')" + (ph ? ", " + ph : "");
      const b = document.createElement("b");
      // „Hemma Glas (Legacy)“: Name einzeilig, der Zusatz in Klammern als kleines Etikett darunter.
      const m = /^(.*?)\s*\(([^)]*)\)\s*$/.exec(label || "");
      b.textContent = m ? m[1] : label;
      c.append(shot, b);
      if (m) { const tg = document.createElement("span"); tg.className = "hestara-looktag"; tg.textContent = m[2]; c.append(tg); }
      c.onclick = async () => {
        if (name === now) return;
        cards.forEach((x) => { x.disabled = true; });
        const before = now;
        now = name;
        paint();
        if (this._state && this._snap) {
          this._undoStack = (this._undoStack || []).concat([{ ...this._snap(), look: before }]).slice(-50);
          this._markDirty();
        }
        this._lookNow = name;
        try { await this._applyTheme(name); } finally { cards.forEach((x) => { x.disabled = false; }); }
      };
      grid.appendChild(c);
      cards.push(c);
    };
    const SL = (window.__hestaraPanelInternals || {}).shotLang || ((u) => u);
    themes.forEach((x) => add(x.name, tr(x.label), x.shot && SL(dark ? x.shot.dark : x.shot.light, this._hass),
      x.ph && (dark ? x.ph.dark : x.ph.light)));
    // The user's own HA theme only while HA knows it (not the removed "Hemma 2", not a copy of a Hestara design).
    if (!ours && cur && cur !== "default" && (t.themes || {})[cur] && !/^Hestara/.test(cur)) add(cur, cur, null);
    grid.style.setProperty("--hestara-looks-n", Math.min(3, cards.length) || 1);
    paint();
    box.appendChild(grid);
    const hint = document.createElement("div");
    hint.className = "hint";
    hint.textContent = tr("Undo brings the previous design back.");
    // Die Seite heißt schon „Design“ – keine zweite Überschrift.
    host.append(box, hint);
    // Issue 129: the design only on Hestara dashboards (and the Studio); other dashboards keep their own look.
    if (CT && typeof CT.setScope === "function" && typeof this._boolSwitch === "function" && this._hass.user && this._hass.user.is_admin) {
      const row = document.createElement("div");
      row.className = "row hestara-lookscope";
      const lab = document.createElement("label");
      lab.textContent = tr("Only on Hestara dashboards");
      // A draft like every other setting: "Save settings" applies it, discarding takes it back.
      const cs = this._cs || (this._cs = {});
      const sw = this._boolSwitch((cs.scope !== undefined ? cs.scope : CT.scope()) === "hestara", false, (v) => {
        if (cs.scope0 === undefined) cs.scope0 = CT.scope();
        cs.scope = v ? "hestara" : "all";
        if (typeof this._csBar === "function") this._csBar();
      }, tr("Only on Hestara dashboards"));
      row.append(lab, sw);
      // The first answer of the server may come after this page was drawn (no cache yet). One listener for the
      // module, holding only a weak reference to the newest switch (an old panel must not stay in memory).
      P._hestaraScopeSw = typeof WeakRef === "function" ? new WeakRef(sw) : null;
      if (!P._hestaraScopeHooked && typeof CT.onChange === "function") {
        P._hestaraScopeHooked = true;
        CT.onChange(() => {
          const cur = P._hestaraScopeSw && P._hestaraScopeSw.deref();
          const d = cur && cur.isConnected && cur.getRootNode().host;
          // An unsaved choice stays on the switch.
          if (cur && cur.isConnected && cur._set && !(d && d._cs && d._cs.scope !== undefined)) cur._set(CT.scope() === "hestara");
        });
      }
      const sh = document.createElement("div");
      sh.className = "hint";
      sh.textContent = tr("Other dashboards and Home Assistant's own pages keep their look.");
      host.append(row, sh);
    }
    return true;
  };
});

// Szenen → Anzeige: als Badge auf Home oder als Menü in der Leiste.
customElements.whenDefined("hestara-panel").then(() => {
  const P = customElements.get("hestara-panel").prototype;
  if (P.__hestaraSceneMode) return;
  P.__hestaraSceneMode = true;
  const renderForm = P._renderForm;
  P._renderForm = function () {
    const r = renderForm.apply(this, arguments);
    const card = this.$("pane") && this.$("pane").querySelector('section.card[data-k="Scenes"]');
    const mode = this._scenesMode && this._scenesMode();
    if (!card || card.querySelector(".hestara-scenemode") || !mode || mode === "off") return r;
    const row = document.createElement("div");
    row.className = "row hestara-scenemode";
    const lab = document.createElement("label");
    lab.textContent = "Show as";
    const t = (x) => (window.hestaraI18n ? window.hestaraI18n.t(x) : x);
    const combo = this._combo(mode, ["badge", "nav"], "", (v) => {
      if (!v || v === this._scenesMode()) return;
      Promise.resolve(this._setScenesMode(v)).then(() => {
        this._markDirty();
        this._renderForm();
        this._rebuildPreview();
      });
    }, { fixed: true, labels: { badge: t("Badge on Home"), nav: t("Menu in the navigation bar") } });
    row.append(lab, combo.wrap);
    const head = card.querySelector(".chead");
    card.insertBefore(row, head ? head.nextSibling : card.firstChild);
    // #243: on the phone the Home scenes sit behind the Scenes button of the bar. This switch also puts the badge
    // into the badge row of the phone's Home (hestara_mobile_filter_badges reads show_scenes_phone from the overview
    // room, like show_scenes). Off by default; a draft like every field (_markDirty), the bar button stays.
    const home = mode === "badge" && ((this._state && this._state.compact && this._state.compact.rooms) || [])[0];
    if (home && home.variables) {
      const prow = document.createElement("div");
      prow.className = "row hestara-scenephone";
      prow.dataset.key = "show_scenes_phone";
      const plab = document.createElement("label");
      plab.textContent = "Also show on the phone";
      prow.appendChild(plab);
      prow.appendChild(this._boolSwitch(home.variables.show_scenes_phone === true, false, (v) => {
        if (v === true) home.variables.show_scenes_phone = true;
        else delete home.variables.show_scenes_phone;
        this._markDirty();
        this._rebuildPreview();
      }, t("Also show on the phone")));
      const hint = document.createElement("div");
      hint.className = "hint hestara-scenephone-hint";
      hint.textContent = "The Scenes badge then also stands in the badge row of Home on the phone. The Scenes button at the bottom stays.";
      card.insertBefore(hint, row.nextSibling);
      card.insertBefore(prow, hint);
    }
    return r;
  };
});


// Eigene Schrift: Knopf „Upload font“ unter dem Feld „Font name“. Die Dateien gehen an
// /api/hestara/fonts (fonts.py), das config/www/hestara/fonts/hestara-fonts.css schreibt.
customElements.whenDefined("hestara-panel").then(() => {
  const P = customElements.get("hestara-panel").prototype;
  if (P.__hestaraFontUpload) return;
  P.__hestaraFontUpload = true;
  const t = (x) => (window.hestaraI18n ? window.hestaraI18n.t(x) : x);
  const CSS = ".hestara-fontup{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:2px 0 10px}"
    + ".hestara-fontup button{border:none;border-radius:999px;padding:7px 14px;font:inherit;font-size:var(--t-foot,13px);"
    + "font-weight:600;cursor:pointer;background:var(--hestara-studio-link-tint, rgba(10,132,255,.18));color:inherit}"
    + ".hestara-fontup button.fam{background:var(--hestara-studio-chip, rgba(118,118,128,.18));font-weight:500}"
    + ".hestara-fontup button.fam[aria-pressed=true]{background:var(--hestara-studio-link-tint, rgba(10,132,255,.32))}"
    + ".hestara-fontup .msg{flex-basis:100%;font-size:var(--t-caption,12px);opacity:.75}";
  const api = (panel, opts) => (panel._hass && panel._hass.fetchWithAuth
    ? panel._hass.fetchWithAuth("/api/hestara/fonts", opts || {})
    : fetch("/api/hestara/fonts", opts || {})).then(async (r) => {
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(data.message || r.status);
    return data;
  });
  const setName = (row, name) => {
    const input = row.querySelector("input");
    if (!input) return;
    input.value = name;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const renderForm = P._renderForm;
  P._renderForm = function () {
    const r = renderForm.apply(this, arguments);
    const pane = this.$("pane");
    const row = pane && pane.querySelector('.row[data-key="font_family"]');
    if (!row || row.nextElementSibling && row.nextElementSibling.classList.contains("hestara-fontup")) return r;
    const root = this.shadowRoot;
    if (root && !root.getElementById("hestara-fontup-css")) {
      const st = document.createElement("style"); st.id = "hestara-fontup-css"; st.textContent = CSS; root.appendChild(st);
    }
    const box = document.createElement("div");
    box.className = "hestara-fontup";
    const file = document.createElement("input");
    file.type = "file"; file.multiple = true; file.hidden = true; file.accept = ".woff2,.woff,.ttf,.otf";
    const up = document.createElement("button");
    up.type = "button"; up.textContent = t("Upload font");
    const msg = document.createElement("span"); msg.className = "msg";
    const fams = document.createElement("span"); fams.style.display = "contents";
    const internals = window.__hestaraPanelInternals || {};
    const showFams = (list) => {
      fams.innerHTML = "";
      const cur = (row.querySelector("input") || {}).value || "";
      (list || []).forEach((f) => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "fam"; b.textContent = f.family;
        b.setAttribute("data-no-i18n", "");
        b.style.fontFamily = '"' + f.family + '", system-ui';
        b.setAttribute("aria-pressed", String(f.family === cur));
        b.onclick = () => { setName(row, f.family); showFams(list); };
        fams.appendChild(b);
      });
    };
    up.onclick = () => { file.value = ""; file.click(); };
    file.onchange = async () => {
      if (!file.files.length) return;
      const body = new FormData();
      const typed = ((row.querySelector("input") || {}).value || "").trim();
      if (typed) body.append("family", typed);
      [...file.files].forEach((f) => body.append("file", f, f.name));
      up.disabled = true; msg.textContent = t("Uploading…");
      try {
        const data = await api(this, { method: "POST", body });
        if (internals.ensureCustomFontCss) internals.ensureCustomFontCss(Date.now());
        setName(row, data.family);
        msg.textContent = t("Font uploaded.");
        showFams(data.fonts);
      } catch (e) {
        msg.textContent = t("Upload failed") + ": " + e.message;
      }
      up.disabled = false;
    };
    box.append(up, fams, file, msg);
    row.after(box);
    api(this).then((d) => showFams(d.fonts)).catch(() => {});
    if (internals.ensureCustomFontCss) internals.ensureCustomFontCss();
    return r;
  };
});
