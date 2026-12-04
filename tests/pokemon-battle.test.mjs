import test from 'node:test';
import assert from 'node:assert/strict';
import {pokemonBattleLevels} from '../content/pokemon-battle.js';

test('Pokémon battle frame preserves all native cell indices', () => {
 const frame = pokemonBattleLevels();
 assert.ok(frame instanceof Uint8Array);
 assert.equal(frame.length, 160 * 144);
 const counts = [0, 0, 0, 0];
 let hash = 2166136261;
 for (const level of frame) {
  assert.ok(level <= 3);
  counts[level]++;
  hash = Math.imul(hash ^ level, 16777619) >>> 0;
 }
 assert.deepEqual(counts, [17682, 1134, 644, 3580]);
 assert.equal(hash, 0x90067a3f);
 assert.notEqual(frame, pokemonBattleLevels());
});
