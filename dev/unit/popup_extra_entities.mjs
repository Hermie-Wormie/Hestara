// Entities picked in the Studio for a tile's popup (#32): hestaraPopupExtras hands them over as one card before the
// pasted cards – Hestara's own rows (<hestara-popup-entities>) when that element exists, else HA's entities card.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const core = fs.readFileSync(new URL('../../custom_components/hestara/scripts/hestara-core.js', import.meta.url), 'utf8');
const src = core.slice(core.indexOf('window.hestaraPopupExtras = function'), core.indexOf('window.hestaraPopup = {'));
const card = { _config: { variables: { popup_extra_entities: ['switch.boost', 'nonsense'], popup_extra_cards: [{ type: 'markdown', content: 'x' }] } } };

// Without the element: HA's entities card stands in (no error card in the popup).
const w1 = {};
new Function('window', src)(w1);
const ex1 = w1.hestaraPopupExtras(card);
assert.deepEqual(ex1.cards.map((c) => c.type), ['entities', 'markdown']);
assert.deepEqual(ex1.cards[0].entities, ['switch.boost'], 'only real entity ids');

// With the element: Hestara's own rows.
const w2 = { customElements: { get: (n) => (n === 'hestara-popup-entities' ? class {} : undefined) } };
new Function('window', src)(w2);
const ex2 = w2.hestaraPopupExtras(card);
assert.deepEqual(ex2.cards.map((c) => c.type), ['custom:hestara-popup-entities', 'markdown']);
assert.deepEqual(ex2.cards[0].entities, ['switch.boost']);
assert.equal(w2.hestaraPopupExtras({ _config: { variables: { popup_extra_entities: [] } } }), null, 'nothing picked, nothing shown');

// Studio: the field stores variables.popup_extra_entities.
const pop = fs.readFileSync(new URL('../../custom_components/hestara/panel/hestara-panel-popups.js', import.meta.url), 'utf8');
assert.ok(/advRow\("Entities in popup"/.test(pop) && /popup_extra_entities = next/.test(pop), 'Studio field');
console.log('ok popup_extra_entities');
