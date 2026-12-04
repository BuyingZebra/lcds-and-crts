/* Super Mario Land 2 educational attract loop.
 * Original 2BPP tiles, sprite mappings, and motion tables: https://github.com/froggestspirit/marioland2
 * Graphics © respective rights holders. Reconstructed strip and scripted input;
 * not a ROM capture or complete game. The HUD and camera/collision rules are simplified.
 * Native cell indices only; no optical effects or filtering here.
 */
const DATA = {"bg":"/wClAFIABAChAAgAQgAIAP8ApQBQAAQAIQAIAFIAAAABAJAAAgAAAEQAAAARAAAAJAAIAEEAAAAiAAAACAAAAAgICAgICBwcFBQUFBQUFBQ2NjYiNiI2IjYid0F3QXdB/x/gf4D/gP+S/7//7X/iPf/4B/4B/wH/Kf99/9/8T7wfH2B/gP+A/4L/h/+P/4b/+PgG/gH/Af8B/2H/8f9h/4b/hf6P/I/8hf6O/4/8jf6hf/E/ef+pf/k/8T+hf3H//wD9AvgHzzfuH+gfmH/QP/8Ar1Af4Mf4Nfob/A36C/zQP5h/6B/uH883+Af9Av8AC/wN+hv8NfrH+B/gr1D/AIb/j/+H/4L/gP+A/2B/Hx9h//H/Yf8B/wH/Af8G/vj4bJOT/37/aP8A/wD/AP///94hbbP+/0z/AP8A/wD///8fH2B/gP+A/5b/v/9tfyI9//8A/wD/BP8q/37/k/9sk///AP8A/wD/TP/+/22z3iH4+Ab+Af8B/yn/ff/e/mycPwA/AD8APwA/AD8APwA/AP8A/wD/AP8A/wD/AP8A/wD8APwA/AD8APwA/AD8APwAVaqqVVWqqlVVqqpVVaqqVf8AzwB3iLdIzzD/APwAuwCfAO8Ad4ivUN0g/gF6hb1CapWdYv8A5wC7QMs09wj/AH+A5wDfALtEm2THOP8A/wAAAwMMDxAfID9APENgnADgAPj4B/APxzgf4D9Af4B6gAD/f4A/wJ9gwzzgE/AI8AgAAADAwDDwCPgEeIQMcgAOeoA/QD9AHyAAHx0gPkA/QPAI4BDgEMAgAMAAgIBAgGA/QB4hDRIBDg4RHSA+QD9AYJDQCOAI8AjwCGCQgGCAYD9AniGNEuEOThGdID5AP0BnkNEI4wjyCPMIZZCHYI5A/wD/AP4A/AD4APAA4ADAAPAAgAAAAAAAAAAAAAAAAAAPAAEAAAAAAAAAAAAAAAAA/wD/AH8APwAfAA8ABwADAMAAgACAAIAAAAAAAAAAAAADAAEAAQABAAAAAAAAAAAAAAAAAAAAAACAAIAAgADAAAAAAAAAAAAAAQABAAEAAwDAAOAA8AD4APwA/gD/AP8AAAAAAAAAAAAAAAAAgADwAAAAAAAAAAAAAAAAAAEADwADAAcADwAfAD8AfwD/AP8AAAAAHQAiGUQTSCdQBzAPIAB+AIF/AP4A/gD+AH8A/QAAAAB4AISwAvgC+AYwToA8DyAfQBtAH0AfQDuAPIA5gP8A/wD/AP8A/wD/AH8Av0DwBPgCeAL4AtgC/AF0AfwBO4A7gDyBH0AeQBdAH0AOIL9AP8B/gP8A/wD/AP8A/wD8AfwBbAH4AvgCuAL4AvAEDyAHMANYEUwJRggmAB0AAP8A/QB+AP4A/gB8AACBAH6APABEHII8gjyCeIQA+AAAACwALAAsAlQCTAQ4BCgALIAsASwBLIQohSiEKABegSYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQADAAYACAAQACAADwB/APcA4wBRAAgABwACAPAA/gDvAMcAigAQAOAAQAAeAA4AlgDqAHAAEAAIAAQAIABAAEAAQACAAIAAgACAAAIAAAAAAAMABAAIABAAAABAAAAAAADAACAAEAAIAAAAFAAqABYAKgBVACsAVQCrAAMADwAZACAAQgBAAIEAggDAAPAAmAAEAEYACgCFAEsfHyA4R3dNSpKdv+Ol/LykgIBAQKCg01OvbOmo0FD4YAcHPjj+wP4A/AD4AOAAAAD///8A/wB/AD4AAAAAAAEAV18/PBMQIyBxQHNA/4D/h/yA/AD8APwA+AD+AP/4xz8fAD8AfwB/AP8A/wD/AP8AgwDDAOMA4wDzAPEA8ADwAPiPv5C/kHBfPygcFw8LBwfgAOAAgACDAMcA/wD/AP///wD/AP8A/wD/AP8A/wD/AP8O8RPgO8BxgIyGnstZ9zEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD/AP8A/wD/AP8A/wD/AP8A","mario":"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","enemy":"AAcHOAE+CB8PPj1OfYZ/gAA/AT4AEwgZDz49Tn2Gf4BAvz9QAD8HDw8/M094hwD8AAAABgY/Pn945mDYQOAAQEC/P1AA/2efO0cbJwAbAAAAeHj8fI58/jxOPn8OPwAOAP48f27/fb4A/y9/cI8A+AB/PP52/759AP/0/g7xAB8AAAAAMDB4SH5ue295T7H/gP+J/5H/ov5ific/FR0dHYCAAAAAAHh4rPwa9q76Rf99bzgvPycfEDw/Jz9EfHx8WPiM/Pzk+Bg8/OT8Ij4+Pn1vOC9/d094jPz//x4eHh5Y+Iz8/u7yHjE///94eHh4gP+Z/6nvys4KDhMfJT0dHQAAAAAAAAAABwcKDxMfLD8oP1N/dH/6j//nPzAcHwcHAAAAAAAAAAADAwQHCA8THx4fPzE/Lj8/Mz8QHwwPBweY+FT8rPz+ev6G+v4M/PDwKT9XfE97//f8j3h/MD8PDyk/Un90f/qP/+dfcIz/9/cAAAYGPzl/Qeae2LjgoEBAeHj8hI7y/oJOcn9BPzEODgYGDwkfER8RFxk7LXtNS33rnLTPg/9JdltkOCccGwcH3zEl+8H/gn7aJpRsGPjg4AAAcHD4iPiIvMRcZC4yV3k8PEJ+mee9w73DmedCfjw8AAA8PGZ+WmZaZmZ+PDwAAHJzyvvmv7Lfnu9CfzI/DQ0AAB0dPic+I39x/4z/gn9hwMBAwOzs3DRomIT8xHz2Tl98i/f84ywzEB8sPzMyAQHzTYb+JNzoGMg4fPSMjAAABwcPCQ8IBwQDAgEBcXH8jDAw0PCg4Na27lrEfOQ89Kz/g39wb3+s89DfDg8LDwwM9q7Dfabe6BjIODz0zEyAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=","map":"9PX29/Dx8vP/////9PX29///////////paanqPj5+vsQERMUERIUFRMUEBEUFRESFhkXGhcaGBsZFhoXGhcbGBARExQREhQVExQQERQVERIWGRcaFxoYGxkWGhcaFxsY/////xMUExQUFRQVGRkaGhoaGxsoNSo8Nik9Kyo+MDI/KzMxKjwqPj0rPysoKSorKiswMSorKis8PTIzNTY8PTwuPj8vPT4//////zw9Pj8vLj4/PD0+LDw9LT///////3D/dHFydXZzc3d3F/8X/xf/F///////////////////////////////////////////////////////////////////////////////////////////////////////AAECAwQFBgf+D/4P/g/+D///////////////////////////JCQlJf///////////////////////////////wr/Cv//Cv8KCv8cHf8KHh8JC///CwsK/wsL/woLC////////zk5OTk4OTg5OTo5OkhJSElGR0ZHQUJERf9A//9D////SktO/0xN/09Q/1JT/1FUVSBjImP/Yv9iX2D/YmH///9ZWlxdW/9e////Vlf//1j/X2BWV2H/WP9mZ2praGlsbf//bm8gISIj/P3+D////////////////3p6eno=","h":[254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,254,255,255,254,255,255,254,255,254,255,255,255,254,255,255,255,254,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,255,0,255,255,255,0,255,255,0,255,255,0,255,0,255,0,255,0,255,0,255,0,255,0,0,255,0,0,255,0,255,0,0,0,255,0,0,0,255,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,1,0,0,0,1,0,0,0,1,0,0,1,0,0,1,0,1,0,1,0,1,0,1,0,1,1,0,1,1,0,1,0,1,1,1,0,1,1,1,0,1,1,1,1,1,1,1,1,2,1,1,1,1,1,1,1,2,1,1,1,2,1,1,1,2,1,1,2,1,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1,2,1],"v":[3,3,2,2,3,2,2,2,1,2,1,1,2,1,1,1,1,0,1,0,1,0,0,1,0,255,0,255,0,255,254,255,254,254,254,253,254,253,253,253,253,253,253,253,254,253,253,253,253,255,255,254,255,254,253,254,253,253,253,253,253,253,253,253,253,253,253,253,253,253,253,253,253,253,253,253],"poses":[[[248,248,32,0],[248,0,33,0],[0,248,48,0],[0,0,49,0]],[[248,248,34,0],[248,0,35,0],[0,248,50,0],[0,0,51,0]],[[248,248,36,0],[248,0,37,0],[0,248,52,0],[0,0,53,0]],[[248,248,40,0],[248,0,41,0],[0,248,56,0],[0,0,57,0]]],"enemyPoses":[[[240,248,181,0],[240,0,182,0],[248,248,183,0],[248,0,184,0]],[[240,248,185,0],[240,0,186,0],[248,248,187,0],[248,0,188,0]]]};
function buildDemo(data,decode) {
 const [bg,player,enemy,map]=[data.bg,data.mario,data.enemy,data.map].map(decode);
 const W=160,H=144, PERIOD=1200,GROUND=112, WORLD=768;
 const signed=n=>n<128?n:n-256;
 const pixel=(bytes,t,x,y)=>((bytes[t*16+y*2]>>(7-x))&1)|(((bytes[t*16+y*2+1]>>(7-x))&1)<<1);
 // Original 16x16 metatile definitions; only the available $9200..$97ff tiles are used.
 const world=new Uint8Array(WORLD*136);
 function block(id,x,y){for(let dy=0;dy<16;dy++)for(let dx=0;dx<16;dx++){let t=map[id*4+(dy>>3)*2+(dx>>3)];if(t<32||t>=128)continue;let X=x+dx,Y=y+dy;if(X>=0&&X<WORLD&&Y>=0&&Y<136)world[Y*WORLD+X]=pixel(bg,t-32,dx&7,dy&7);}}
 // An authored flat grassland strip, assembled from original metatiles, not a ROM level.
 for(let x=0;x<WORLD;x+=16){block(0x27,x,GROUND);block(0x2b,x,GROUND+16);}
 for(let x=16;x<WORLD-48;x+=112){block(0x77,x,80);block(0x78,x+16,80);block(0x79,x+16,96);}
 const platforms=[{x:128,y:64,w:48},{x:288,y:64,w:32},{x:448,y:64,w:48},{x:608,y:64,w:32}];
 for(const p of platforms)for(let x=p.x;x<p.x+p.w;x+=16)block(0x23,x,p.y);
 // Exact integer displacement tables, scripted control input and simple platform tops.
 const states=[];let x=48,y=GROUND,vel=128,vi=0,dir=1,ground=true,walk=0,cam=0;
 const jumps=new Set([74,190,300,410,674,790,900,1010]);
 for(let tick=0;tick<PERIOD;tick++){
  let input=tick<450?1:tick>=600&&tick<1050?-1:0;
  if(input){dir=input;vel=Math.max(8,Math.min(243,vel+8*input));}
  else if(vel!==128)vel=vel>128?Math.max(128,vel-4):Math.min(128,vel+4);
  if(ground&&jumps.has(tick)){ground=false;vi=75;}
  let dx=signed(data.h[Math.min(255,vel+(tick&7))]);x=Math.max(48,Math.min(WORLD-48,x+dx));
  if(x===48&&input<0||x===WORLD-48&&input>0)vel=128;
  if(ground&&y!==GROUND&&!platforms.some(p=>y===p.y&&x+5>=p.x&&x-5<p.x+p.w)){ground=false;vi=24;}
  if(!ground){vi=Math.max(0,vi-1);if(vi===48)vi=24;let dy=signed(data.v[vi]),next=y+dy;
   if(dy>=0){let floor=GROUND;for(const p of platforms)if(x+5>=p.x&&x-5<p.x+p.w&&y<=p.y&&next>=p.y)floor=Math.min(floor,p.y);
    if(next>=floor){next=floor;ground=true;vi=0;}}
   y=next;
  }
  if(input||vel!==128)walk=(walk+(input?2:1))%12;
  if(x-cam>96)cam=x-96;else if(x-cam<56)cam=x-56;
  cam=Math.max(0,Math.min(WORLD-W,cam));
  states.push({x,y,dir,cam,pose:!ground?3:vel===128?0:1+((walk>>2)&1),tick});
 }
 // Native OAM 8x8 sprites. Color zero is transparent, OBP0=$D0 / OBP1=$38.
 function sprite(out,bytes,offset,pose,cx,cy,flip=false){
  for(const [dy,dx,id,attr] of pose){const t=id-offset;if(t<0||t*16+15>=bytes.length)continue;
   const sx=signed(dx),sy=signed(dy),palette=attr&16?0x38:0xd0;
   for(let yy=0;yy<8;yy++)for(let xx=0;xx<8;xx++){
    const raw=pixel(bytes,t,attr&32?7-xx:xx,attr&64?7-yy:yy);if(!raw)continue;
    const X=cx+(flip?-1-sx-xx:sx+xx),Y=cy+sy+yy;
    if(X>=0&&X<W&&Y>=0&&Y<136)out[Y*W+X]=(palette>>(2*raw))&3;
   }
  }
 }
 const glyphs={0:"111101101101111",1:"010110010010111",2:"111001111100111",3:"111001111001111",4:"101101111001001",5:"111100111001111",6:"111100111101111",7:"111001001001001",8:"111101111101111",9:"111101111001111",M:"101111111101101",C:"111100100100111",T:"111010010010010",X:"101101010101101"};
 function hud(out,tick){out.fill(0,136*W);out.fill(3,136*W,137*W);
  for(const [x,s] of [[4,"M X05"],[44,"C X"+String(Math.floor(tick/120)%10).padStart(2,"0")],[112,"T "+String(400-Math.floor(tick/60))]])for(let j=0;j<s.length;j++){let g=glyphs[s[j]];if(!g)continue;for(let yy=0;yy<5;yy++)for(let xx=0;xx<3;xx++)if(g[yy*3+xx]==="1")out[(138+yy)*W+x+j*5+xx]=3;}
 }
 function frame(tick){
  const s=states[((Math.floor(tick)%PERIOD)+PERIOD)%PERIOD],out=new Uint8Array(W*H);
  for(let y=0;y<136;y++)out.set(world.subarray(y*WORLD+s.cam,y*WORLD+s.cam+W),y*W);
  for(let i=0;i<5;i++){let ex=104+i*132+Math.floor((s.tick%100<50?s.tick%100:100-s.tick%100)/2);sprite(out,enemy,0xb0,data.enemyPoses[(s.tick>>3)&1],ex-s.cam,GROUND,false);}
  sprite(out,player,0,data.poses[s.pose],s.x-s.cam,s.y-8,s.dir<0);
  hud(out,s.tick);
  return out;
 }
 return {frame,states,period:PERIOD};
}
const demo = buildDemo(DATA, s => Uint8Array.from(atob(s), c=>c.charCodeAt(0)));
export const MARIO_PERIOD = demo.period;
export const marioLevels = demo.frame;
export const marioState = tick => ({...demo.states[((Math.floor(tick)%demo.period)+demo.period)%demo.period]});
