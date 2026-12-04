import test from 'node:test';
import assert from 'node:assert/strict';
import {marioLevels, marioState, MARIO_PERIOD} from '../content/mario-attract.js';
test('native four-level deterministic attract frames',()=>{
 const a=marioLevels(0), b=marioLevels(120);
 assert.equal(a.length,160*144);
 assert.deepEqual([...new Set(a)].sort(),[0,1,2,3]);
 assert.notDeepEqual(a,b);
 assert.deepEqual(a,marioLevels(MARIO_PERIOD));
 assert.deepEqual(b,marioLevels(120));
 for(let i=0;i<MARIO_PERIOD;i+=17){const f=marioLevels(i);assert.equal(f.length,23040);assert.ok(f.every(n=>n<=3));}
 assert.ok(marioState(250).x>marioState(0).x);
 assert.ok(Array.from({length:MARIO_PERIOD},(_,i)=>marioState(i).y).some(y=>y<100));
});
