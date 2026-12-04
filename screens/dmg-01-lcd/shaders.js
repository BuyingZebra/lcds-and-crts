/* DMG-01 LCD screen on the GPU: vector input, every point keeps its own crystal.
 *
 * Each screen pixel is read at n x n points inside it (the shapes are drawn
 * there, vector/draw.js). Every point keeps its own crystal state, as a dot of
 * the panel does, so a moving edge leaves each point its own history: nothing
 * is averaged. The states are stored as 16-bit fractions of the director range
 * (steps of 1.5e-5), two to a 32-bit word. One ion charge per pixel.
 *
 *   UPDATE   points -> levels; whole DMG frames of drift and sticking per point
 *            (model.js stepFrame, per point), then the fade of temporary resting
 *            states (settleTemporary, per point); the pixel's mean first-pass
 *            transmission and, for inspection, its mean measured colour
 *   ENTRY    first pass of the light through the pixel, shaded by the frame
 *   BLUR     spread of entry points from a light of finite size (shared)
 *   DISPLAY  second pass, or with the shadow off the mean measured colour; plus glare
 *
 * Targets: Q0, Q1 (RGBA32UI) the states of points 0-7 and 8-15; MEAN (RGBA16F)
 * mean first-pass transmission; META (RGBA32UI) the level at each point (2 bits
 * per point), the ion charge (float bits), the mean measured colour and the mean
 * shown optical state (halves). */

import {BEZEL_STEP, WINDOW_VIEW, FRESNEL, TO_SRGB, BLUR_FS} from '../../gpu/glsl.js';
import {COMMON, PALETTE, LENS, GRAIN} from '../../panels/dmg-01/glsl.js';
import {SCRATCH_GLSL} from '../../optics/scratches.js';

export {BLUR_FS};

/** Points per screen pixel, each way, at most: 16 points of 2 bits fill one 32-bit word. */
export const MAX_POINTS = 4;

/** Work is skipped by tiles of TILE x TILE pixels (v0.59.0). A tile's code says what its
 * pixels need on the next update: RUN the whole update; ION only the ion charge (the
 * pixels are proven to show the same light whatever the charge, while it stays below
 * the drive); STILL nothing (every value of the state is a fixed point). A tile is
 * classed from what its pixels did on an update with the same settings and content. */
export const TILE = 8;
export const RUN = 0, ION = 1, STILL = 2;



// ---------------------------------------------------------------------------
// UPDATE
// ---------------------------------------------------------------------------

export const UPDATE_FS = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uContent;uniform highp usampler2D uQ0,uQ1,uMeta;
uniform int uSteps,uInit,uN;uniform float uTscale,uCharge,uRelease,uSticking,uPointsPerMm,uHeightMm;
// uMode 0: the whole update; 1: the ion charge alone (ION tiles; META alone is drawn then).
uniform int uMode;
// The driven area (mm from the top left: x0, y0, x1, y1); outside it the LCD has no electrodes.
uniform vec4 uActive;
${COMMON}
${PALETTE}
layout(location=0) out uvec4 oQ0;
layout(location=1) out uvec4 oQ1;
layout(location=2) out vec4 oMean;
layout(location=3) out uvec4 oMeta;
float ionicStep(float ionic,float drive,float f){
 float r=drive>ionic?uCharge:uRelease;return ionic+(drive-ionic)*(1.0-pow(1.0-r,f));
}
float shown(float q,float ionic,float drive,float j){return mix(clamp(q+max(ionic-drive,0.0)*uSticking*branchSlope(q),0.0,1.0),0.0,unpowered(j));}
int levelAt(uint word,int k){return int((word>>uint(2*k))&3u);}
uint wordOf(uvec4 a,uvec4 b,int k){int w=k>>1;return w<4?a[w]:b[w-4];}
float qAt(uvec4 a,uvec4 b,int k){return float((wordOf(a,b,k)>>uint(16*(k&1)))&65535u)/65535.0;}
uint pack16(float q){return uint(clamp(q,0.0,1.0)*65535.0+0.5);}
bool driven(ivec2 pt){
 vec2 mm=vec2((float(pt.x)+0.5)/uPointsPerMm,uHeightMm-(float(pt.y)+0.5)/uPointsPerMm);
 return mm.x>=uActive.x&&mm.y>=uActive.y&&mm.x<uActive.z&&mm.y<uActive.w;
}
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy);
 int N=uN*uN;
 uvec4 meta=texelFetch(uMeta,p,0);
 // The drive level at each point of this pixel, as the shapes left it (r = level / 3).
 // An ION tile's content has not changed since it was classed: its levels are the stored ones.
 uint next=uMode==1?meta.r:0u;
 if(uMode==0)for(int j=0;j<${MAX_POINTS};j++)for(int i=0;i<${MAX_POINTS};i++){
  if(i>=uN||j>=uN)continue;
  // Undriven LCD (the strip between the driven area and the lens window) reads level 0.
  int level=driven(p*uN+ivec2(i,j))?int(texelFetch(uContent,p*uN+ivec2(i,j),0).r*3.0+0.5):0;
  next|=uint(level)<<uint(2*(j*uN+i));
 }
 uint prev=meta.r;float ion=uintBitsToFloat(meta.g);
 if(uInit==2){prev=0u;ion=0.0;}
 // The pixel's average drive charges the ions (one charge per pixel).
 float drive=0.0;
 for(int k=0;k<${MAX_POINTS * MAX_POINTS};k++){if(k>=N)break;drive+=float(levelAt(next,k));}
 drive/=3.0*float(N);
 float ionDrive=uOff?0.0:drive;
 // The pixel's ion charge after this update's DMG frames (one code for both modes).
 float ionOut=ion;
 for(int i=0;i<8;i++){if(i>=uSteps)break;ionOut=ionicStep(ionOut,ionDrive,1.0);}
 if(uMode==1){oMeta=uvec4(meta.r,floatBitsToUint(ionOut),meta.b,meta.a);return;}
 uvec4 a=texelFetch(uQ0,p,0),b=texelFetch(uQ1,p,0);

 uvec4 outA=uvec4(0u),outB=uvec4(0u);vec3 trans=vec3(0.0),flatc=vec3(0.0);
 // Points with the same level and state give the same result: compute each once.
 int lastLevel=-1;uint lastBits=0xFFFFFFFFu;bool lastChanged=false;
 uint resBits=0u;vec3 resT=vec3(0.0),resC=vec3(0.0);float resL=0.0,lightSum=0.0;
 // For the tile's class: whether any point could still give way from a temporary state
 // (whatever its draw), and whether every point is driven at one level.
 bool temporary=false,uniformLevel=true;int firstLevel=levelAt(next,0);
 for(int k=0;k<${MAX_POINTS * MAX_POINTS};k++){
  if(k>=N)break;
  int s=levelAt(next,k),was=levelAt(prev,k);
  // A point with no electrode rests unpowered (coordinate 0), whatever the drive.
  if(!driven(p*uN+ivec2(k%uN,k/uN))){
   trans+=pass1(0.0);flatc+=color(0.0);uniformLevel=false;
   continue;
  }
  if(s!=firstLevel)uniformLevel=false;
  uint bits=(wordOf(a,b,k)>>uint(16*(k&1)))&65535u;
  bool changed=s!=was;
  if(uInit==1){bits=pack16(uOff?0.0:targetQ(s));changed=false;}
  else if(uInit==2){bits=pack16(targetQ(0));changed=s!=0;}
  if(s!=lastLevel||bits!=lastBits||changed!=lastChanged){
   lastLevel=s;lastBits=bits;lastChanged=changed;
   float q=float(bits)/65535.0,level=float(s)/3.0,ionic=ion,acc=0.0;
   // A point whose drive changed is first projected onto the nominal optical
   // branch, as a dot is when its drive changes (stepFrame).
   if(changed&&!uOff)q=canonical(q,optical(q));
   for(int i=0;i<8;i++){
    if(i>=uSteps)break;
    float d=drift(s,q),qm=clamp(q+d*0.5*uTscale,0.0,1.0),qe=clamp(q+d*uTscale,0.0,1.0);
    if(uOff){qm=q*sqrt(uUk);qe=q*uUk;}   // no drive: relaxing toward rest
    float im=ionicStep(ionic,ionDrive,0.5),ie=ionicStep(ionic,ionDrive,1.0),j=float(i);
    acc+=(shown(q,ionic,level,j)+4.0*shown(qm,im,level,j+0.5)+shown(qe,ie,level,j+1.0))/6.0;
    q=qe;ionic=ie;
   }
   float light=uSteps>0?acc/float(uSteps):shown(q,ion,level,0.0);
   resBits=pack16(q);resT=pass1(light);resC=color(light);resL=light;
  }
  // Each point on its own: one resting in a temporary state may give way (settle).
  uint bitsOut=resBits;
  if(uSteps>0){float qq=float(resBits)/65535.0,qs=settle(qq,s,decayDraw(uint(p.x),uint(p.y),uint(k),uFrame));if(qs!=qq)bitsOut=pack16(qs);
   float m=metaQ(s);if(!uOff&&m>=0.0&&abs(qq-m)<abs(qq-targetQ(s)))temporary=true;}
  int w=k>>1;uint v=bitsOut<<uint(16*(k&1));
  if(w<4)outA[w]|=v;else outB[w-4]|=v;
  trans+=resT;flatc+=resC;lightSum+=resL;
 }
 trans/=float(N);flatc/=float(N);
 uvec4 metaOut=uvec4(next,floatBitsToUint(ionOut),packHalf2x16(flatc.rg),packHalf2x16(vec2(flatc.b,lightSum/float(N))));
 // What this pixel needs next time, if nothing else changes (TILES_FS adds the check of the
 // stored light, oMean.rgb, against the previous): STILL if every stored value came out as it
 // went in; ION if all but the ion charge did, every point is driven at one level, and the
 // charge is below that level (it then never reaches the light: shown() adds only charge
 // above the drive, and the charge approaches the drive from below without passing it).
 bool sameButIon=uInit==0&&!temporary&&next==prev&&outA==a&&(N<=8||outB==b)&&metaOut.b==meta.b&&metaOut.a==meta.a;
 uint flag=!sameButIon?${RUN}u:metaOut.g==meta.g?${STILL}u:(uniformLevel&&!uOff&&ion<=drive&&ionOut<=drive)?${ION}u:${RUN}u;
 oQ0=outA;oQ1=outB;oMean=vec4(trans,float(flag));
 oMeta=metaOut;
}`;


// ---------------------------------------------------------------------------
// ENTRY: first pass, the pixel's mean transmission, times the light the frame lets
// through: the lamp's (shifted toward the lamp, soft-edged by its size) or, with
// uDiffuse, the diffuse bounces' (the sky seen through the window). Alpha keeps the
// frame's light alone, for the shadow-off view.
// ---------------------------------------------------------------------------

export const ENTRY_FS = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uMean;
uniform vec2 uPanelMm,uBezelShift;uniform float uBezelSigma,uPxPerMm,uHeightPx,uViewH;uniform bool uDiffuse,uBare;
out vec4 o;
${BEZEL_STEP}
${WINDOW_VIEW}
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy);
 vec3 t=texelFetch(uMean,p,0).rgb;
 vec2 mm=vec2(gl_FragCoord.x,uHeightPx-gl_FragCoord.y)/uPxPerMm,q=mm+uBezelShift;
 float lit=uDiffuse?windowView(mm,uPanelMm,uViewH):step1(q.x)*step1(uPanelMm.x-q.x)*step1(q.y)*step1(uPanelMm.y-q.y);
 // uBare: the lamp's light before the frame (the lamp's disc shades each direction itself).
 o=vec4(uBare?t:t*lit,lit);
}`;


// ---------------------------------------------------------------------------
// DISPLAY
// ---------------------------------------------------------------------------

export const DISPLAY_FS = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uMean,uField,uDiffuseField;uniform highp usampler2D uMeta;
uniform bool uShadow;uniform vec2 uSize,uMean2,uView2;
uniform float uLamp,uDiff,uPxPerMm,uExposure,uGlareSigma,uGlareNorm,uFront,uLensN,uLensHeight;uniform vec3 uEye,uLight;
out vec4 o;
${FRESNEL}
${LENS}
${GRAIN}
${SCRATCH_GLSL}
${TO_SRGB}
void main(){
 vec2 p=gl_FragCoord.xy;ivec2 ip=ivec2(p);
 vec3 r;
 if(uShadow){
  // Light leaving this pixel entered around it: the lamp's at the mean offset (the
  // shadow), the diffuse bounces' evenly all round (no direction, a broad soft shadow).
  r=texelFetch(uMean,ip,0).rgb*(uLamp*texture(uField,(p+uMean2)/uSize).rgb+uDiff*texture(uDiffuseField,(p+uView2)/uSize).rgb);
 } else {
  // Inspection: light leaves where it entered, so each point shows its measured colour.
  uvec4 m=texelFetch(uMeta,ip,0);
  r=vec3(unpackHalf2x16(m.b),unpackHalf2x16(m.a).x)*(uLamp*texelFetch(uField,ip,0).a+uDiff*texelFetch(uDiffuseField,ip,0).a);
 }
 // The reflector's grain, where the light bounced: halfway between entry and exit.
 // (With the shadow off, light leaves where it entered: the bounce is under the pixel.)
 vec2 bounce=uShadow?0.5*uMean2:vec2(0.0);
 r*=grain(vec2(p.x+bounce.x,uSize.y-p.y-bounce.y)/uPxPerMm,1.0/uPxPerMm);
 vec3 pos=vec3(p.x/uPxPerMm,(uSize.y-p.y)/uPxPerMm,0.0);
 vec3 v=normalize(uEye-pos),m=vec3(-v.x,-v.y,v.z);
 float d=acos(clamp(dot(m,uLight),-1.0,1.0));
 float g=lensReflectance(v.z)*exp(-d*d/(2.0*uGlareSigma*uGlareSigma))*uGlareNorm;
 // Scratches on the lens front (the condition 'Used'): seen where the eye's ray crosses the lens.
 if(uLensN>1.0)g+=scratchesGlint(pos.xy+uLensHeight*v.xy/max(v.z,1e-3),1.0/uPxPerMm,v,uLight,uGlareSigma,uGlareNorm,uLensN);
 o=vec4(toSRGB((r+vec3(g))*uExposure),1.0);
}`;



// ---------------------------------------------------------------------------
// TILES: each tile's code for the next update, and whether its light changed
// (one fragment per tile). A tile that ran is STILL or ION only if all its pixels
// said so and none of their stored light (MEAN rgb) changed; a tile that did not run
// keeps its code. g = 1 where the stored light changed: the light fields follow it.
// ---------------------------------------------------------------------------

export const TILES_FS = `#version 300 es
precision highp float;precision highp int;
uniform highp usampler2D uTiles;uniform sampler2D uMeanNew,uMeanOld;uniform int uRunMax;uniform ivec2 uSize;
out uvec4 o;
void main(){
 ivec2 t=ivec2(gl_FragCoord.xy);
 uint code=texelFetch(uTiles,t,0).r;
 if(int(code)>uRunMax){o=uvec4(code,0u,0u,0u);return;}
 uint least=${STILL}u;bool changed=false;
 for(int j=0;j<${TILE};j++)for(int i=0;i<${TILE};i++){
  ivec2 q=t*${TILE}+ivec2(i,j);
  if(q.x>=uSize.x||q.y>=uSize.y)continue;
  vec4 n=texelFetch(uMeanNew,q,0);
  if(any(notEqual(n.rgb,texelFetch(uMeanOld,q,0).rgb)))changed=true;
  least=min(least,uint(n.a+0.5));
 }
 o=uvec4(changed?${RUN}u:least,changed?1u:0u,0u,0u);
}`;

/** The largest value within uR tiles along uDir: how far a change can reach through a pass. */
export const DILATE_FS = `#version 300 es
precision highp float;precision highp int;
uniform highp usampler2D uSrc;uniform int uChan,uR;uniform ivec2 uDir,uTiles;
out uvec4 o;
void main(){
 ivec2 t=ivec2(gl_FragCoord.xy);uint m=0u;
 for(int i=-64;i<=64;i++){if(i<-uR||i>uR)continue;m=max(m,texelFetch(uSrc,clamp(t+uDir*i,ivec2(0),uTiles-1),0)[uChan]);}
 o=uvec4(m,0u,0u,0u);
}`;

/** Tiles drawn as squares, one instance each: a tile whose value (channel uTileChan of uTileCodes)
 * lies outside uTileLo..uTileHi is folded to nothing, so none of its pixels is computed. A square's
 * edges fall between pixels, so a tile that is drawn computes exactly the pixels a whole-
 * target draw would there, with the same fragment shader: the same values. */
export const TILE_VERT = `#version 300 es
uniform highp usampler2D uTileCodes;uniform int uTileChan;uniform uint uTileLo,uTileHi;uniform ivec2 uTileGrid,uTileTarget;
void main(){
 ivec2 t=ivec2(gl_InstanceID%uTileGrid.x,gl_InstanceID/uTileGrid.x);
 uint c=texelFetch(uTileCodes,t,0)[uTileChan];
 int v=gl_VertexID;ivec2 corner=ivec2(v==1||v==4||v==5?1:0,v==2||v==3||v==5?1:0);
 vec2 px=vec2(min((t+corner)*${TILE},uTileTarget));
 gl_Position=c<uTileLo||c>uTileHi?vec4(2.0,2.0,0.0,1.0):vec4(px/vec2(uTileTarget)*2.0-1.0,0.0,1.0);
}`;
