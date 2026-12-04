/* SML2 educational scrolling showcase, v0.58.12.
 * Original game graphics and maps: https://github.com/patricksmill/marioland2
 * and https://github.com/froggestspirit/marioland2. Custom scene composition.
 * Block clearance from intro map rows 28/31: 48px top-to-floor, 32px free.
 * Upward Piranha Plant mapping IDs $0A/$0B ($42B0/$42C9); ROM anim $0C
 * $584E0..$58537, source-derived state machine, foreground pipe occlusion.
 * Camera and movement remain source-derived with custom bounds.
 * No changes to LCD physics.
 */
const DATA = {"bg":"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","mario":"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","map":"9PX29/Dx8vP/////9PX29///////////paanqPj5+vsQERMUERIUFRMUEBEUFRESFhkXGhcaGBsZFhoXGhcbGBARExQREhQVExQQERQVERIWGRcaFxoYGxkWGhcaFxsY/////xMUExQUFRQVGRkaGhoaGxsoNSo8Nik9Kyo+MDI/KzMxKjwqPj0rPysoKSorKiswMSorKis8PTIzNTY8PTwuPj8vPT4//////zw9Pj8vLj4/PD0+LDw9LT///////3D/dHFydXZzc3d3F/8X/xf/F///////////////////////////////////////////////////////////////////////////////////////////////////////AAECAwQFBgf+D/4P/g/+D///////////////////////////JCQlJf///////////////////////////////wr/Cv//Cv8KCv8cHf8KHh8JC///CwsK/wsL/woLC////////zk5OTk4OTg5OTo5OkhJSElGR0ZHQUJERf9A//9D////SktO/0xN/09Q/1JT/1FUVSBjImP/Yv9iX2D/YmH///9ZWlxdW/9e////Vlf//1j/X2BWV2H/WP9mZ2praGlsbf//bm8gISIj/P3+D////////////////3p6eno=","h":[254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,255,254,255,255,254,255,254,255,255,255,254,255,255,255,254,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,0,255,255,255,0,255,255,0,255,255,0,255,0,255,0,255,0,255,0,255,0,255,0,0,255,0,0,255,0,255,0,0,0,255,0,0,0,255,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0,1,0,0,0,1,0,0,1,0,0,1,0,1,0,1,0,1,0,1,0,1,1,0,1,1,0,1,0,1,1,1,0,1,1,1,0,1,1,1,1,1,1,1,1,2,1,1,1,1,1,1,1,2,1,1,1,2,1,1,1,2,1,1,2,1,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1],"levelStrip":[96,117,118,96,96,96,108,97,97,105,96,96,96,96,113,114,96,106,97,107,96,96,96,96,96,113,114,96,96,96,106,97,97,107,96,96,96,96,113,114,96,96,106,105,96,96,96,108,96,113,114,115,116,96,96,106,97,97,107,96,96,96,113,114,96,96,108,107,96,96,96,106,96,111,112,113,114,96,96,108,97,97,105,96,96,96,111,112,96,96,106,105,115,116,96,96,96,110,96,111,112,96,96,106,97,97,107,96,96,96,110,96,96,96,96,96,113,114,96,96,96,110,96,110,96,96,96,96,106,97,105,96,96,96,110,96,96,96,96,96,113,114,1,96,96,110,96,110,96,96,96,96,108,105,119,120,121,96,110,96,96,96,96,96,111,112,96,96,122,109,122,109,122,122,122,122,122,122,122,122,122,122,109,122,122,122,122,122,109,122,122,122,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,39,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96,96],"poses":[[[244,249,1,32],[244,1,0,32],[252,249,17,32],[252,1,16,32],[4,248,35,32],[4,0,34,32],[12,248,55,32],[12,0,54,32]],[[244,248,1,32],[244,0,0,32],[252,248,17,32],[252,0,16,32],[4,248,33,32],[4,0,32,32],[12,248,49,32],[12,0,48,32]],[[244,249,1,32],[244,1,0,32],[252,249,17,32],[252,1,16,32],[4,248,35,32],[4,0,34,32],[12,248,51,32],[12,0,50,32]],[[244,249,1,32],[244,1,0,32],[252,249,17,32],[252,1,16,32],[4,248,37,32],[4,0,36,32],[12,248,53,32],[12,0,52,32]],[[244,247,0,0],[244,255,1,0],[252,247,16,0],[252,255,17,0],[4,248,34,0],[4,0,35,0],[12,248,54,0],[12,0,55,0]],[[244,248,0,0],[244,0,1,0],[252,248,16,0],[252,0,17,0],[4,248,32,0],[4,0,33,0],[12,248,48,0],[12,0,49,0]],[[244,247,0,0],[244,255,1,0],[252,247,16,0],[252,255,17,0],[4,248,34,0],[4,0,35,0],[12,248,50,0],[12,0,51,0]],[[244,247,0,0],[244,255,1,0],[252,247,16,0],[252,255,17,0],[4,248,36,0],[4,0,37,0],[12,248,52,0],[12,0,53,0]]],"enemyPoses":[[[233,246,184,0],[241,245,185,0],[241,253,186,0],[249,248,187,0],[249,0,188,0]],[[232,246,184,0],[240,245,185,0],[240,253,186,0],[248,248,189,0],[248,0,188,0]],[[232,246,184,0],[240,245,191,0],[240,253,186,0],[248,248,187,0],[248,0,190,0]]],"enemy":"AAcHOAE+CB8PPj1OfYZ/gAA/AT4AEwgZDz49Tn2Gf4BAvz9QAD8HDw8/M094hwD8AAAABgY/Pn945mDYQOAAQEC/P1AA/2efO0cbJwAbAAAAeHj8fI58/jxOPn8OPwAOAP48f27/fb4A/y9/cI8A+AB/PP52/759AP/0/g7xAB8AAAAAMDB4SH5ue295T7H/gP+J/5H/ov5ific/FR0dHYCAAAAAAHh4rPwa9q76Rf99bzgvPycfEDw/Jz9EfHx8WPiM/Pzk+Bg8/OT8Ij4+Pn1vOC9/d094jPz//x4eHh5Y+Iz8/u7yHjE///94eHh4gP+Z/6nvys4KDhMfJT0dHQAAAAAAAAAABwcKDxMfLD8oP1N/dH/6j//nPzAcHwcHAAAAAAAAAAADAwQHCA8THx4fPzE/Lj8/Mz8QHwwPBweY+FT8rPz+ev6G+v4M/PDwKT9XfE97//f8j3h/MD8PDyk/Un90f/qP/+dfcIz/9/cAAAYGPzl/Qeae2LjgoEBAeHj8hI7y/oJOcn9BPzEODgYGDwkfER8RFxk7LXtNS33rnLTPg/9JdltkOCccGwcH3zEl+8H/gn7aJpRsGPjg4AAAcHD4iPiIvMRcZC4yV3k8PEJ+mee9w73DmedCfjw8AAA8PGZ+WmZaZmZ+PDwAAHJzyvvmv7Lfnu9CfzI/DQ0AAB0dPic+I39x/4z/gn9hwMBAwOzs3DRomIT8xHz2Tl98i/f84ywzEB8sPzMyAQHzTYb+JNzoGMg4fPSMjAAABwcPCQ8IBwQDAgEBcXH8jDAw0PCg4Na27lrEfOQ89Kz/g39wb3+s89DfDg8LDwwM9q7Dfabe6BjIODz0zEyAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","shared":"AQEGBwgPEB9gf5D/qP+0/+DgGPgE/EL+gv4V+yX7Af9afy0/Lj8WHw8PFxsTHwwMAf8C/oL+hPxI+LDwIODg4A8PEB8gPyA/QH9Cf0J/QH9Af0B///+A/39/AgMCAwEBAAAMDBIeJjpMdJjocFAgIAAAGBgsNCw0LDQsNCw0LDR/f8DAv4e4iLCQs5Ozkr+N/v4DA/3jHRMNC83LzUuNi76CvoK/gb6CvoK/gcD/f38dE31j/YN9Q31D/YMD//7+f3/AwICAn4CfgJ+An4yfkv7+AwMBB/kH+Qf5B/k3+U+fgJ+An4CfgJ+AgL/A/39/+Qf5B/kH+Qf5BwH/A//+/n9//8DngMCfwJ/In+Sf5J/+/v8D/wcH/wf/F/8n/yf/4p/in+Cf4J/gn/+///9/f0f/R/8H/wf/B////////v5//3//f/9//3//f/9//3///v/+//7//v/+//7//v/+/3//f/9//3//f/9//3//f/8AAAAAAAAAAAAAAAAAAAAAAAABAQcGDwgcEhkUOSQ5JAAAwMCQcOgY9Ez0LPom+iY5JDkkGRQcEg8IBwYBAQAA+ib6JvQs9EzoGJBwwMAAAP8A/wH/Bv8I/BL5FPkk+ST/AP/Av3DvGPdM9yz7Jvsm+ST5JPkU/BL/CP8G/wH/APsm+yb3LPdM7xi/cP/A/wA8PH5C/5nnvee9/5l+Qjw8Pz9IT4e0hNeEx4S3Tk8/PxgYJCQkJBgYGBgkJCQkGBj//zjHA5gA/wz/cP/G////GBgkJCQkJCT//4T/iP+A/wAAAAAAAAAA//8A/wD/AP8YGCQkJCQkJP//Bf8J/wH//v/+//7//v/+//7//v/+/39/wP/F+sX6xfrF+sD/f3///wD//wD/AP8A/wAA/////v4D/6Nfo1+jX6NfA//+/sr1yvXK9cr1yvXK9cr1yvX/AP8A/wD/AP8A/wD/AP8AU69Tr1OvU69Tr1OvU69Tr35+//+B/4H/gf+9w4H/vcO9w73DvcO9w73DvcO9w73DvcOB/73Dgf+B/4H///9+fv////8A/wD//wAA//8AAP//AP8A/wD/AP8A/wD/AP8AAP//AAD//wAA/wD//////4D/gOCAz4DIgM6A4ID///8A/wDhAM4ATgDOAOEA////AP8A5wDbAJ0AgQCdAP///wH/AZ8BnwGfAZ8BgwH///8=","hudTiles":"AAA8PH5mZmZmZmZmfjw8AAAAODgYGBgYGBgYGBgYGAAAAHx8fgY+Pn5gYGB+fn4AAAB8fHwEPj4+BgYGfnx8AAAAPDx8TExMfn5+DAwMDAAAAHx8fEB8fH4GBgZ+fHwAAAA8PHxAfHx+RkZGfjw8AAAAfHx8DAwMHBwcHBwcHAAAADw8PCR+fn5GRkZ+fn4AAAB+fn5Gfn5+Dg4ODg4OAAAAAAAAAAAAAAAAAAAAAAAAAHx8fGR+fn5iZmZ+fHwAPABCAIkAhQCFAIEAQgA8AAAA/v7+ODg4ODg4ODg4OAA7Oz8kKTYRHg8PCA8/N39A/5z/jv+P/43/jH9ePyAfHwcHHhk+IXxDeUaD/LPM+Ybg4Bj4HOQO8uYa8Q/xD+cZ+Iewz4//f3I/Ij8gHxAPDwEBAgMCAwUGBQb7/P+AX2IvMhcaFxguMSk3Rn5YeGBgOzt/TP+M/8x/TH9Mf057e15e/6P/pf+l/6P+Jvxk3NwBASMidlVca4D/jP+S/4D/gP9AfzA/Pz96S35HPiMfHwAAAwMMDxMcLTIrNFtkW2QAAMDAMPDIOPRM9Cz6JvomAAAYGDQsekZ6Vt2r3avdqwAAGBg0LDQsNCw0LDQsNCwYGGR82ua9w73DmubC/jw8Hh5iYr+//8r/sf+f/sI8PDg4fETqhuqG6oZ0TDg4AAB2duu91t8NCw8PEB8mOSg33Nyu+n3fU/Pw8Aj4BPwE/CI/Eh8QHwgPCA8EBwIDAQEAADw8Qn6B/4zznuGf4J/gT3BHeCM8ER4IDwQHAgMBAX9/wMCAgJ+fn5CfkJ+Sn5L+/gMDAQf5//kP+Q/5T/lPn5KfkJ+Qn5Cfn4C/wP9/f/lP+Q/5D/kP+f8B/wP//v5/f8D/v8C/wL/Yv8S/wr/Av8C/wL/Av8C/wL/AwP9/fwAA7u4QfACSKLoA/rq6AHwAAEREKCgQECgoREQAAAAAAAAAAH9//8D/gMC/wP9/fwAAAAD///8A/wAA/wD///8AAAAA/v7/A/8BB/kD//7+","hud":[158,172,128,128,138,159,172,128,128,128,138,171,172,128,128,138,141,128,128,128],"plantPoses":[[[232,248,201,0],[232,0,201,32],[240,248,202,0],[240,0,203,0],[248,248,207,0],[248,0,207,32]],[[232,248,204,0],[232,0,204,32],[240,248,202,0],[240,0,203,0],[248,248,207,0],[248,0,207,32]]],"rightStrip":[96,96,96,106,105,115,116,96,106,97,105,96,96,96,96,96,113,114,96,108,97,96,96,96,96,96,96,111,112,96,106,97,107,96,96,96,96,96,110,96,96,108,97,97,96,96,96,96,96,110,96,96,106,105,106,96,96,96,96,96,110,96,96,96,96,96,96,96,29,39,30,110,96,29,39,30,96,122,122,33,43,34,109,122,33,43,34,122],"goalStrip":[88,89,88,89,88,89,88,89,90,91]};
function buildDemo(data,decode){
 const bg=decode(data.bg),player=decode(data.mario),map=decode(data.map),shared=decode(data.shared),hudTiles=decode(data.hudTiles),enemy=decode(data.enemy);
 const W=160,H=144,WORLD=384,COLS=WORLD/16,PERIOD=960,GROUND=120,TOP=376,START_CAM=32,LEFT=75,RIGHT=262,PIPE=272,PIPE_TOP=88,RAISED=104,BLOCK_RISE=48;
 const signed=n=>n<128?n:n-256;
 const pixel=(bytes,t,x,y)=>((bytes[t*16+y*2]>>(7-x))&1)|(((bytes[t*16+y*2+1]>>(7-x))&1)<<1);
 function tilePixel(t,x,y){
  if(t>=32&&t<128)return pixel(bg,t-32,x,y);
  if(t>=232||t<32)return pixel(shared,(t+256-232)%256,x,y);
  if(t>=128&&t<176)return pixel(hudTiles,t-128,x,y);
  if(t>=176&&t<232)return pixel(enemy,t-176,x,y);
  throw Error("unmapped tile "+t);
 }
 function sourcePixel(id,x,y){const t=map[id*4+(y>>3)*2+(x>>3)];return tilePixel(t,x&7,y&7);}
 const world=new Uint8Array(WORLD*136),composed=data.levelStrip.slice();
 // Widen the original left sky band by one original metatile so all three
 // centered coins fit a complete native background tile.
 for(let row=0;row<7;row++){
  const i=row*COLS;
  for(let col=6;col<=8;col++)if([0x6a,0x6c].includes(composed[i+col])&&composed[i+col-1]===0x60){
   composed[i+col-1]=composed[i+col];composed[i+col]=0x61;break;
  }
 }
 // Original alternate intro scenery, columns 50..60. Preserve its native
 // clouds/tree groups; remove incidental terrain/blocks before custom geometry.
 for(let row=0;row<8;row++)for(let col=0;col<11;col++){
  const id=data.rightStrip[row*11+col];
  composed[row*COLS+13+col]=id>=0x60?id:(row===7?0x7a:0x60);
 }
 // Relocate the original six-row small tree group (source cols 3..4,
 // rows 25..30) to cols 12..13. Remove the complete bush group first.
 for(let col=10;col<=12;col++){
  if(composed[6*COLS+col]!==0x77+col-10)throw Error("Unexpected bush mapping");
  composed[6*COLS+col]=0x60;
 }
 for(let row=2;row<=7;row++)for(let col=0;col<2;col++){
  const i=row*COLS+12+col;
  if(composed[i] !== (row===7?0x7a:0x60))throw Error("Tree background mismatch");
  composed[i]=data.levelStrip[row*COLS+3+col];
 }
 // Original level 01 goal sign and chains, source columns 251..252,
 // rows 23..27, relocated intact to world columns 14..15. Same height.
 // As with the original BG coins, never mask or recolor the metatile.
 for(let row=0;row<5;row++)for(let col=0;col<2;col++){
  const i=row*COLS+14+col;
  if(composed[i]!==0x60)throw Error("Goal background mismatch");
  composed[i]=data.goalStrip[row*2+col];
 }
 for(let y=0;y<136;y++)for(let x=0;x<WORLD;x++){const wy=y+TOP,id=composed[((wy>>4)-23)*COLS+(x>>4)];world[y*WORLD+x]=sourcePixel(id,x&15,wy&15);}
 function terrain(id,x,y){for(let yy=0;yy<16;yy++)for(let xx=0;xx<16;xx++)if(x+xx>=0&&x+xx<WORLD&&y+yy>=0&&y+yy<136)world[(y+yy)*WORLD+x+xx]=sourcePixel(id,xx,yy);}
 // Original ground-top $27 and uninterrupted interior $2B. The original
 // inside-corner $28 is used below each step, rather than a full vertical edge.
 terrain(0x1e,32,88);terrain(0x28,32,104);terrain(0x2b,32,120);
 terrain(0x1e,48,104);terrain(0x28,48,120);
 for(let x=64;x<PIPE;x+=16)terrain(0x27,x,GROUND);
 const blockY=GROUND-BLOCK_RISE;
 for(let i=0;i<5;i++)terrain(i===1||i===3?1:0,96+i*16,blockY);
 const coinSlots=[80,96,112].map(x=>({x,y:24,id:0x49,bg:1}));
 for(const {x,y,id,bg} of coinSlots){
  const wx=x+START_CAM;
  if(wx%16||(y+TOP)%16)throw Error("Coin off original metatile grid");
  for(let yy=0;yy<16;yy++)for(let xx=0;xx<16;xx++)if(world[(y+yy)*WORLD+wx+xx]!==bg)throw Error("Coin background mismatch");
  terrain(id,wx,y);
 }
 // Raised terrain begins directly at the pipe's right edge. No exterior
 // vertical edge/cap is needed where the ground meets the pipe.
 for(let x=PIPE+32;x<WORLD;x+=16){terrain(0x27,x,RAISED);terrain(0x2b,x,RAISED+16);}
 terrain(1,336,RAISED-BLOCK_RISE);
 terrain(0x08,PIPE,PIPE_TOP);terrain(0x09,PIPE+16,PIPE_TOP);
 for(let y=PIPE_TOP+16;y<136;y+=16){terrain(0x19,PIPE,y);terrain(0x1a,PIPE+16,y);}
 const states=[];let x=LEFT,vel=128,dir=1,walk=0,cam=START_CAM,rightEnabled=false,leftEnabled=true;
 let plantState=0,plantRise=0,plantPose=0,plantTimer=0;
 for(let tick=0;tick<PERIOD;tick++){
  const input=tick>=60&&tick<390?1:tick>=480&&tick<810?-1:0;
  if(input){dir=input;vel=Math.max(72,Math.min(191,vel+8*input));}
  else if(vel!==128)vel=(vel&252)===128?128:vel>128?vel-4:vel+4;
  const dx=signed(data.h[(vel+(tick&7))&255]),previous=x;
  x=Math.max(LEFT,Math.min(RIGHT,x+dx));
  if((x===LEFT&&input<0)||(x===RIGHT&&input>0))vel=128;
  if(vel!==128)walk=(walk+1)%12;
  if(tick>=900&&x===LEFT&&vel===128){dir=1;walk=0;}
  const moved=x-previous;
  if(moved>0&&rightEnabled){
   leftEnabled=false;cam+=moved;const sx=x-cam+8;
   if(sx>=0x40)cam++;else if(sx<0x3f)cam--;
  }else if(moved<0&&leftEnabled){
   rightEnabled=false;cam+=moved;const sx=x-cam+8;
   if(sx<0x70)cam--;else if(sx>=0x71)cam++;
  }
  cam=Math.max(START_CAM,Math.min(WORLD-W,cam));
  if(x-cam+8>=0x60)rightEnabled=true;else leftEnabled=true;
  const e=tick%160,enemyX=112+Math.floor((e<80?e:160-e)/2);
  const pose=(dir<0?4:0)+(vel===128?0:1+(walk>>2));
  // Normal upward Piranha Plant, anim $0C, ROM $584E0..$58537.
  // ROM $5802B dispatcher: nonzero actor state runs only on its slot's
  // alternating phase. $FFF0 increments every other refresh ($812E);
  // $5B51A tests its two low bits. Choose one slot parity for this demo.
  // Waiting (state 0) runs each refresh; 32 active updates each way and
  // 24 active rest updates, i.e. 64/64/48 LCD refreshes.
  const objectPhase=tick&1,objectClock=Math.floor(tick/2);
  if(plantState===0){if(Math.abs(signed((x-(PIPE+16))&255))>=24)plantState=1;}
  else if(objectPhase===0){
   if(plantState===1){if((objectClock&3)===0)plantPose^=1;if(++plantRise===32)plantState=2;}
   else if(plantState===2){if((objectClock&3)===0)plantPose^=1;if(--plantRise===0){plantState=3;plantTimer=24;}}
   else if(--plantTimer===0)plantState=0;
  }
  states.push({x,y:GROUND,dir,cam,ground:true,pose,tick,enemyX,enemyDir:e<80?1:-1,plantRise,plantPose,plantState});
 }
 function bottom(bytes,offset,pose){return Math.max(...pose.flatMap(([dy,dx,t,attr])=>Array.from({length:64},(_,i)=>pixel(bytes,t-offset,attr&32?7-i%8:i%8,attr&64?7-(i>>3):i>>3)?signed(dy)+(i>>3):-Infinity)));}
 const bottoms=data.poses.map(p=>bottom(player,0,p)),enemyBottoms=data.enemyPoses.map(p=>bottom(enemy,176,p));
 function sprite(out,bytes,offset,pose,cx,cy,flip=false,clipY=136){
  for(const [dy,dx,t,attr] of pose){const sx=signed(dx),sy=signed(dy),palette=attr&16?0x38:0xd0;
   for(let yy=0;yy<8;yy++)for(let xx=0;xx<8;xx++){
    const raw=pixel(bytes,t-offset,attr&32?7-xx:xx,attr&64?7-yy:yy);if(!raw)continue;
    const X=cx+(flip?-1-sx-xx:sx+xx),Y=cy+sy+yy;
    if(X>=0&&X<W&&Y>=0&&Y<clipY)out[Y*W+X]=(palette>>(2*raw))&3;
   }
  }
 }
 function hud(out,tick){
  const tiles=data.hud.slice(),timer=String(400-Math.floor(tick/48)).padStart(3,"0");
  tiles[2]=128;tiles[3]=133;for(let i=0;i<3;i++)tiles[17+i]=128+Number(timer[i]);
  for(let i=0;i<20;i++)for(let y=0;y<8;y++)for(let x=0;x<8;x++)out[(136+y)*W+i*8+x]=tilePixel(tiles[i],x,y);
 }
 function frame(tick){
  const s=states[((Math.floor(tick)%PERIOD)+PERIOD)%PERIOD],out=new Uint8Array(W*H);
  for(let y=0;y<136;y++)out.set(world.subarray(y*WORLD+s.cam,y*WORLD+s.cam+W),y*W);
  const ep=[0,1,0,2][(s.tick>>2)&3];
  sprite(out,enemy,176,data.enemyPoses[ep],s.enemyX-s.cam,blockY-1-enemyBottoms[ep],s.enemyDir>0);
  // The foreground pipe occludes the lower portion of the original sprite;
  // no manipulation of the original sprite pixels or LCD response.
  sprite(out,enemy,176,data.plantPoses[s.plantPose],PIPE+16-s.cam,PIPE_TOP+32-s.plantRise,false,PIPE_TOP);
  sprite(out,player,0,data.poses[s.pose],s.x-s.cam,s.y-1-bottoms[s.pose]);
  hud(out,s.tick);return out;
 }
 return {frame,states,period:PERIOD,bottoms,coinSlots,world,geometry:{pipeX:PIPE,pipeTop:PIPE_TOP,raisedX:PIPE+32,raisedY:RAISED,groundY:GROUND,blockY,rightBlockY:RAISED-BLOCK_RISE,treeX:192,treeTop:24,goalX:224,goalY:64,goalWidth:32,goalHeight:8}};
}
const demo = buildDemo(DATA, s => Uint8Array.from(atob(s), c=>c.charCodeAt(0)));
export const MARIO_PERIOD = demo.period;
export const marioLevels = demo.frame;
export const marioState = tick => ({...demo.states[((Math.floor(tick)%demo.period)+demo.period)%demo.period]});
export const marioLevelStrip = () => Uint8Array.from(DATA.levelStrip);
export const marioPoseBottoms = () => [...demo.bottoms];
export const marioCoinSlots = () => demo.coinSlots.map(s=>({...s}));
export const marioGeometry = () => ({...demo.geometry});

export const marioGoalStrip = () => Uint8Array.from(DATA.goalStrip);
