import test from 'node:test';
import assert from 'node:assert/strict';
import {marioLevels, marioState, MARIO_PERIOD, marioLevelStrip, marioPoseBottoms, marioCoinSlots} from '../content/mario-attract.js';
test('native four-level deterministic attract frames',()=>{
 const a=marioLevels(0),b=marioLevels(120);
 assert.equal(a.length,160*144);assert.deepEqual([...new Set(a)].sort(),[0,1,2,3]);assert.notDeepEqual(a,b);
 assert.deepEqual(a,marioLevels(MARIO_PERIOD));assert.deepEqual(b,marioLevels(120));
 for(let i=0;i<MARIO_PERIOD;i+=17){const f=marioLevels(i);assert.equal(f.length,23040);assert.ok(f.every(n=>n<=3));}
});
test('fixed scene, no jumps, independent enemy patrol',()=>{
 assert.equal(marioState(0).x,43);assert.equal(marioState(MARIO_PERIOD-1).x,43);assert.equal(marioState(0).pose,0);
 assert.ok(marioState(120).x>43);assert.notEqual(marioState(0).enemyX,marioState(40).enemyX);
 for(let i=0;i<MARIO_PERIOD;i++){const s=marioState(i);assert.equal(s.y,120);assert.equal(s.ground,true);assert.equal(s.cam,32);assert.ok(s.x>=43&&s.x<=106);assert.ok(s.enemyX>=80&&s.enemyX<=120);}
 assert.deepEqual(marioPoseBottoms(),[19,19,19,19,19,19,19,19]);assert.equal(marioLevelStrip().length,200);
});

test('original coin variants have matching background borders and native grid alignment',()=>{
 const f=marioLevels(0),slots=marioCoinSlots();
 assert.equal(slots.length,3);
 for(const {x,y,id,bg} of slots){
  assert.equal((x+32)%16,0);assert.equal((y+376)%16,0);
  assert.equal(id,bg?0x49:0x48);
  for(let i=0;i<16;i++)for(const [xx,yy] of [[i,0],[i,15],[0,i],[15,i]])assert.equal(f[(y+yy)*160+x+xx],bg);
 }
});
test('original HUD countdown changes after 48 native refreshes',()=>{
 const hud=t=>marioLevels(t).slice(136*160);
 assert.deepEqual(hud(0),hud(47));assert.notDeepEqual(hud(47),hud(48));
 assert.deepEqual(hud(48),hud(95));assert.notDeepEqual(hud(95),hud(96));
});
