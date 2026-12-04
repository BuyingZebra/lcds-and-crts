import test from 'node:test';
import assert from 'node:assert/strict';
import {marioLevels, marioState, MARIO_PERIOD, marioLevelStrip, marioPoseBottoms, marioCoinSlots, marioGeometry, marioGoalStrip} from '../content/mario-attract.js';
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

test('pipe abutment, original block spacing, centered coins and plant motion',()=>{
 const g=marioGeometry();assert.equal(g.raisedX,g.pipeX+32);assert.equal(g.groundY-g.blockY,48);assert.equal(g.raisedY-g.rightBlockY,48);
 const coins=marioCoinSlots();assert.deepEqual(coins.map(c=>c.x),[80,96,112]);assert.equal((coins[0].x+coins[2].x)/2+8,104);
 const s=Array.from({length:MARIO_PERIOD},(_,i)=>marioState(i));assert.equal(Math.max(...s.map(v=>v.plantRise)),32);assert.ok(s.some(v=>v.cam>150&&v.plantRise===32));
 for(let i=1;i<s.length;i++){assert.ok(Math.abs(s[i].plantRise-s[i-1].plantRise)<=1);assert.ok(s[i].plantPose===0||s[i].plantPose===1);}
});

test('plant uses original alternating object dispatcher and half-rate animation counter',()=>{
 const s=Array.from({length:MARIO_PERIOD},(_,i)=>marioState(i));
 assert.equal(s[64].plantRise,32);assert.equal(s[128].plantRise,0);assert.equal(s[128].plantState,3);assert.equal(s[176].plantState,0);
 for(let i=1;i<s.length;i++){if(i&1)assert.equal(s[i].plantRise,s[i-1].plantRise);if(s[i].plantPose!==s[i-1].plantPose)assert.equal(i%8,0);}
 const g=marioGeometry();assert.equal(g.treeX,192);assert.equal(g.treeTop,24);
});

test('original suspended GOAL metatiles retain their source arrangement and placement',()=>{
 const g=marioGeometry();assert.deepEqual([...marioGoalStrip()],[0x58,0x59,0x58,0x59,0x58,0x59,0x58,0x59,0x5a,0x5b]);
 assert.equal(g.goalX,224);assert.equal(g.goalY,64);assert.equal(g.goalWidth,32);assert.equal(g.goalHeight,8);assert.ok(g.goalX>=g.treeX+32);assert.ok(g.goalX+g.goalWidth<g.pipeX);
 const s=marioState(390),f=marioLevels(390),x=g.goalX-s.cam;assert.ok(x>=0&&x+32<=160);
 for(let y=g.goalY;y<g.goalY+8;y++)assert.ok(f.slice(y*160+x,y*160+x+32).some(v=>v===3));
});
