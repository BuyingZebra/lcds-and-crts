import test from 'node:test';
import assert from 'node:assert/strict';
import {marioLevels, marioState, MARIO_PERIOD, marioLevelStrip, marioPoseBottoms, marioCoinSlots} from '../content/mario-attract.js';
test('native four-level deterministic attract frames',()=>{
 const a=marioLevels(0),b=marioLevels(120);
 assert.equal(a.length,160*144);assert.deepEqual([...new Set(a)].sort(),[0,1,2,3]);assert.notDeepEqual(a,b);
 assert.deepEqual(a,marioLevels(MARIO_PERIOD));assert.deepEqual(b,marioLevels(120));
 for(let i=0;i<MARIO_PERIOD;i+=17){const f=marioLevels(i);assert.equal(f.length,23040);assert.ok(f.every(n=>n<=3));}
});
test('scrolling scene, no jumps, bounded patrol and seamless camera return',()=>{
 assert.equal(marioState(0).x,75);assert.equal(marioState(MARIO_PERIOD-1).x,75);assert.equal(marioState(0).pose,0);
 assert.equal(marioState(0).cam,32);assert.equal(marioState(MARIO_PERIOD-1).cam,32);
 assert.ok(marioState(120).x>75);assert.notEqual(marioState(0).enemyX,marioState(40).enemyX);
 let maxCam=0,maxX=0;
 for(let i=0;i<MARIO_PERIOD;i++){const s=marioState(i);assert.equal(s.y,120);assert.equal(s.ground,true);assert.ok(s.cam>=32&&s.cam<=224);assert.ok(s.x>=75&&s.x<=262);assert.ok(s.enemyX>=112&&s.enemyX<=152);assert.ok(s.x-s.cam>=0&&s.x-s.cam<160);maxCam=Math.max(maxCam,s.cam);maxX=Math.max(maxX,s.x);if(i)assert.ok(Math.abs(s.cam-marioState(i-1).cam)<=3);}
 assert.ok(maxCam>=180);assert.equal(maxX,262);
 assert.deepEqual(marioPoseBottoms(),[19,19,19,19,19,19,19,19]);assert.equal(marioLevelStrip().length,240);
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
