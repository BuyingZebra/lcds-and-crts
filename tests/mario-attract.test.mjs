import test from 'node:test';
import assert from 'node:assert/strict';
import {marioLevels, marioState, MARIO_PERIOD, marioLevelStrip, marioPoseBottoms} from '../content/mario-attract.js';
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

test('original intro map crop retains source metatile ordering',()=>{
 const m=marioLevelStrip();
 assert.equal(m.length,200);
 assert.deepEqual([...m.slice(0,8)],[96,117,118,96,96,96,108,97]);
 assert.deepEqual([...m.slice(140,148)],[122,109,122,109,122,122,122,122]);
});

test('Mario rests on actual terrain surface, with a complete metasprite',()=>{
 const stand=marioState(0);
 assert.equal(stand.y,120);
 assert.equal(stand.pose,0);
 assert.equal(stand.ground,true);
 assert.deepEqual(marioPoseBottoms(),[19,19,19,19,18]);
 for(let i=0;i<MARIO_PERIOD;i++){const s=marioState(i);if(s.ground)assert.equal(s.y,120);}
 const a=marioLevels(0); assert.equal(a[120*160+4],3);
 assert.deepEqual(a,marioLevels(1));
});
