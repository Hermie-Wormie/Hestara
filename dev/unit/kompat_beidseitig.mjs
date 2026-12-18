// Übergangsschicht in beide Richtungen (hestara-kompat.js, 03.10.2026): Ein eigenes Modul des
// Nutzers (als Ressource geladen) setzt noch window._hemmaX, die umgezogenen Vorlagen rufen
// window._hestaraX. Fehlt _hestaraX, zeigt es auf _hemmaX; Hestaras eigene Module bleiben unberührt
// (auch wenn sie _hestaraX erst später anlegen), und die alte Richtung (_hemmaX → _hestaraX) gilt weiter.
//   node dev/unit/kompat_beidseitig.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';

const code = fs.readFileSync(new URL('../../custom_components/hestara/scripts/hestara-kompat.js', import.meta.url), 'utf8');

function setup(hemmaInstalled) {
  const timers = [];
  const win = {};
  const doc = {
    querySelector: () => (hemmaInstalled ? {} : null),
    documentElement: { style: { length: 0 } },
    head: { appendChild() {} },
    createElement: () => ({ textContent: '', isConnected: true }),
  };
  const env = {
    window: win, document: doc,
    setTimeout: (fn) => { timers.push(fn); return 0; },
    customElements: { whenDefined: () => new Promise(() => {}), get: () => null, define() {} },
    MutationObserver: class { observe() {} },
  };
  const ev = {};
  win.addEventListener = (n, f) => { (ev[n] = ev[n] || []).push(f); };
  const run = () => new Function(...Object.keys(env), code)(...Object.values(env));
  // Hestaras Module fertig geladen (hestara-local.js): erst dann legt die Gegenrichtung Zwillinge an (#14).
  const loaded = () => { win._hestaraLocalLoaded = ['x']; (ev['hestara-local-loaded'] || []).forEach((f) => f()); };
  return { win, run, loaded, tick: () => timers.splice(0).forEach((f) => f()) };
}

{
  const { win, run, loaded, tick } = setup(false);
  // Hestara selbst: ein eigenes Modul (wird wie bisher vorwärts gespiegelt).
  win._hestaraLaundry = { own: 'hestara' };
  // Eigenes Modul des Nutzers, alter Name.
  const mine = { popup: () => 'beispiel' };
  win._hemmaBeispiel = mine;
  run();
  // Vor dem Laden der Hestara-Module noch kein Zwilling: Er würde ein Modul mit
  // „if (window._hestaraX) return;“ am Start hindern (Issue #14).
  assert.equal(Object.getOwnPropertyDescriptor(win, '_hestaraBeispiel'), undefined, 'kein Zwilling vor hestara-local-loaded');
  loaded();

  assert.equal(win._hestaraBeispiel, mine, '_hestaraBeispiel → _hemmaBeispiel');
  assert.equal(win._hestaraBeispiel.popup(), 'beispiel');
  assert.equal(win._hemmaLaundry, win._hestaraLaundry, 'alte Richtung: _hemmaLaundry → _hestaraLaundry');
  assert.deepEqual(win._hestaraLaundry, { own: 'hestara' }, 'Hestaras Modul nicht überschrieben');

  // Ein später geladenes Modul des Nutzers wird beim nächsten Durchgang erfasst.
  const late = { tile: () => 'spaet' };
  win._hemmaSpaet = late;
  tick();
  assert.equal(win._hestaraSpaet, late, 'später geladenes Modul wird nachgezogen');

  // Legt ein Hestara-Modul _hestaraBeispiel später selbst an: Hestaras Fassung gewinnt,
  // das Modul des Nutzers bleibt unter seinem alten Namen unverändert.
  const hestaraOwn = { popup: () => 'hestara' };
  win._hestaraBeispiel = hestaraOwn;
  assert.equal(win._hestaraBeispiel, hestaraOwn, 'Hestaras eigene Zuweisung gewinnt');
  assert.equal(win._hemmaBeispiel, mine, 'Modul des Nutzers unverändert');
  tick();
  assert.equal(win._hestaraBeispiel, hestaraOwn, 'auch nach dem nächsten Durchgang');

  // Ersetzt das Modul des Nutzers sein Objekt, sieht der Zwilling das neue.
  const late2 = { tile: () => 'neu' };
  win._hemmaSpaet = late2;
  assert.equal(win._hestaraSpaet, late2);
}

{
  // Hemma noch installiert: nichts spiegeln (Hemmas Module sind eine eigene Welt).
  const { win, run } = setup(true);
  win._hemmaBeispiel = { x: 1 };
  run();
  assert.equal(win._hestaraBeispiel, undefined, 'mit Hemma keine Gegenrichtung');
}
console.log('ok kompat_beidseitig');
