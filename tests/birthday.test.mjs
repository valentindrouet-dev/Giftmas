// node tests/birthday.test.mjs
import assert from 'node:assert/strict';
import { nextBirthday, ageOn } from '../birthday.js';

const day = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const fmt = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;

let n = nextBirthday('2017-12-27', day('2026-12-25'));
assert.deepEqual([fmt(n.date), n.days, n.age], ['2026-12-27', 2, 9], 'dans 2 jours, 9 ans');
n = nextBirthday('2017-12-25', day('2026-12-25'));
assert.deepEqual([n.days, n.age], [0, 9], "c'est aujourd'hui");
n = nextBirthday('2017-12-24', day('2026-12-25'));
assert.deepEqual([fmt(n.date), n.days, n.age], ['2027-12-24', 364, 10], 'passé : l’an prochain');
n = nextBirthday('2016-02-29', day('2027-02-01'));
assert.equal(fmt(n.date), '2027-02-28', '29 février fêté le 28 en année normale');
n = nextBirthday('2016-02-29', day('2028-02-01'));
assert.equal(fmt(n.date), '2028-02-29', '29 février en année bissextile');
n = nextBirthday('1990-03-30', day('2027-03-27'));
assert.equal(n.days, 3, 'passage à l’heure d’été sans erreur d’un jour');
assert.equal(ageOn('2017-12-27', day('2026-12-25')), 8, 'pas encore 9 ans');
assert.equal(ageOn('2017-12-25', day('2026-12-25')), 9, '9 ans le jour même');
assert.equal(nextBirthday(null), null);
console.log('anniversaires OK');

import { parseBirth, maskBirth } from '../birthday.js';
assert.equal(parseBirth('25/12/2017', day('2026-12-28')), '2017-12-25');
assert.equal(parseBirth('25122017', day('2026-12-28')), '2017-12-25', 'sans barres');
assert.equal(parseBirth('  '), null, 'vide = pas de date');
assert.throws(() => parseBirth('31/02/2017'), /invalide/, '31 février refusé');
assert.throws(() => parseBirth('01/01/2030', day('2026-12-28')), /invalide/, 'date future refusée');
assert.throws(() => parseBirth('1/1/17'), /JJ\/MM\/AAAA/, 'format incomplet');
assert.equal(parseBirth('29/02/2016'), '2016-02-29', '29 février bissextile accepté');
assert.equal(maskBirth('2512'), '25/12');
assert.equal(maskBirth('25122017'), '25/12/2017');
assert.equal(maskBirth('2'), '2');
assert.equal(maskBirth('25/12/20179'), '25/12/2017', 'coupé à 8 chiffres');
console.log('saisie de date OK');
