/* The DMG-01 panel on the GPU: the GLSL every DMG-01 screen shares, each
 * chunk the twin of a function in model.js.
 *
 *   COMMON    drift, target and temporary states, optical state, power (stepFrame)
 *   PALETTE   BGB's measured colours at the solver's brightness (colorAt)
 *   LENS      the screen lens's three reflecting surfaces (lensReflectance)
 *   GRAIN     the reflector's fixed grain (reflectorGrain)
 *   UPDATE_FS whole DMG frames of drift and sticking, one texel per point
 *             (the cell screen: one texel per cell)
 *
 * UPDATE_FS state texel: r = director q, g = ionic charge, b = drive level,
 * a = coordinate shown (its colour: PALETTE). */


// ---------------------------------------------------------------------------
// Tables (driftPerFrame, targetQ, opticalState), shared by every DMG-01 screen
// ---------------------------------------------------------------------------

export const COMMON = `
// Power: with the LCD switched off there is no drive at all; the crystal relaxes
// toward its unpowered rest, which shows optical state 0 (the measured disabled
// colour), and back when it is switched on. u = how far the panel has relaxed,
// after j DMG frames of this update: off, 1 - (1 - u0) k^j; on, u0 k^j.
uniform float uU0,uUk;uniform bool uOff;
float unpowered(float j){if(!uOff&&uU0<=0.0)return 0.0;return uOff?1.0-(1.0-uU0)*pow(uUk,j):uU0*pow(uUk,j);}
uniform sampler2D uDrift,uOptical,uTargetQ;
uniform float uAnchorQ[4],uCorr[4];
uniform int uLo,uHi,uBins;uniform float uCondF;
float rowDrift(int c,int s,float q){
 float x=clamp(q,0.0,1.0)*float(uBins-1);int i=min(uBins-2,int(floor(x)));
 return mix(texelFetch(uDrift,ivec2(i,c*4+s),0).r,texelFetch(uDrift,ivec2(i+1,c*4+s),0).r,x-float(i));
}
float drift(int s,float q){return mix(rowDrift(uLo,s,q),rowDrift(uHi,s,q),uCondF);}
// The temporary resting state at the nearest solved wheel position, or -1 (model.js metaQ).
uniform sampler2D uMetaQ;uniform float uMetaP;uniform uint uFrame;
float metaQ(int s){return texelFetch(uMetaQ,ivec2(s,uCondF<0.5?uLo:uHi),0).r;}
// Same integer hash as model.js decayDraw: a uniform number per point and DMG frame.
float decayDraw(uint x,uint y,uint k,uint f){
 uint h=(x*0x8da6b343u)^(y*0xd8163841u)^(k*0xcb1ab31fu)^(f*0x165667b1u);
 h=(h^(h>>16u))*0x7feb352du;h=(h^(h>>15u))*0x846ca68bu;h^=h>>16u;
 return float(h>>8u)/16777216.0;
}
// Ion sticking as a move along the normal shades (model.js branchSlope, shownCoordinate).
float branchSlope(float q){int k=q<=uAnchorQ[1]?0:(q<=uAnchorQ[2]?1:2);return (uAnchorQ[k+1]-uAnchorQ[k])/0.25;}
// Target director per wheel position: texture (4 shades wide, one row per position).
float targetQ(int s){return mix(texelFetch(uTargetQ,ivec2(s,uLo),0).r,texelFetch(uTargetQ,ivec2(s,uHi),0).r,uCondF);}
// After this update's DMG frames, a point resting nearer its temporary state than its
// stable one gives way to the stable one with chance uMetaP (model.js settleTemporary;
// uMetaP is 0 when no frame passed).
float settle(float q,int s,float draw){
 float m=metaQ(s),t=targetQ(s);
 return (!uOff&&m>=0.0&&abs(q-m)<abs(q-t)&&draw<uMetaP)?t:q;
}
float corr(float q){
 float x=clamp(q,0.0,1.0);
 if(x<=uAnchorQ[0])return uCorr[0]*x/max(uAnchorQ[0],1e-6);
 for(int k=0;k<3;k++)if(x<=uAnchorQ[k+1])return mix(uCorr[k],uCorr[k+1],(x-uAnchorQ[k])/max(uAnchorQ[k+1]-uAnchorQ[k],1e-6));
 return uCorr[3]*(1.0-x)/max(1.0-uAnchorQ[3],1e-6);
}
float optical(float q){
 float x=clamp(q,0.0,1.0)*float(uBins-1);int i=min(uBins-2,int(floor(x)));
 return clamp(mix(texelFetch(uOptical,ivec2(i,0),0).r,texelFetch(uOptical,ivec2(i+1,0),0).r,x-float(i))+corr(q),-4.0,4.0);
}
// The nominal branch is defined only between the nominal shades (model.js canonicalQ).
float canonical(float q,float st){
 if(st<0.25||st>1.0)return q;
 int k=min(int(floor((st-0.25)*4.0)),2);
 float lo=uAnchorQ[k],hi=uAnchorQ[k+1];
 for(int i=0;i<10;i++){float m=0.5*(lo+hi);if(optical(m)<st)lo=m;else hi=m;}
 return 0.5*(lo+hi);
}`;


// ---------------------------------------------------------------------------
// UPDATE: up to 8 whole DMG frames per display frame
// ---------------------------------------------------------------------------

export const UPDATE_FS = `#version 300 es
precision highp float;
uniform sampler2D uContent,uState;
uniform int uSteps,uInit;uniform bool uIndexInput;uniform float uTscale,uCharge,uRelease,uSticking;
${COMMON}
out vec4 o;
float ionicStep(float ionic,float drive,float f){
 float r=drive>ionic?uCharge:uRelease;return ionic+(drive-ionic)*(1.0-pow(1.0-r,f));
}
float shown(float q,float ionic,float drive,float j){return mix(clamp(q+max(ionic-drive,0.0)*uSticking*branchSlope(q),0.0,1.0),0.0,unpowered(j));}
void main(){
 ivec2 p=ivec2(gl_FragCoord.xy);
 vec3 c=texelFetch(uContent,p,0).rgb;
 // Vector input states each dot's drive level exactly (r = level / 3): a lookup.
 // A picture is read by brightness, the source's rule for art not drawn in four levels.
 int s=uIndexInput?int(c.r*3.0+0.5):int(floor(clamp(1.0-dot(c,vec3(0.2126,0.7152,0.0722)),0.0,1.0)*3.0+0.5));
 vec4 st=texelFetch(uState,p,0);
 // 1: settle to the current image (new textures); 2: blank panel (reset).
 if(uInit==1){float q=uOff?0.0:targetQ(s);o=vec4(q,0.0,float(s),shown(q,0.0,0.0,0.0));return;}
 if(uInit==2){float q=targetQ(0);st=vec4(q,0.0,0.0,q);}
 float q=st.r,ionic=st.g,drive=float(s)/3.0,ionDrive=uOff?0.0:drive;
 if(int(st.b+0.5)!=s&&!uOff)q=canonical(q,optical(q));
 float sum=0.0;
 for(int i=0;i<8;i++){
  if(i>=uSteps)break;
  float d=drift(s,q),qm=clamp(q+d*0.5*uTscale,0.0,1.0),qe=clamp(q+d*uTscale,0.0,1.0);
  if(uOff){qm=q*sqrt(uUk);qe=q*uUk;}   // no drive: relaxing toward rest
  float im=ionicStep(ionic,ionDrive,0.5),ie=ionicStep(ionic,ionDrive,1.0),j=float(i);
  sum+=(shown(q,ionic,drive,j)+4.0*shown(qm,im,drive,j+0.5)+shown(qe,ie,drive,j+1.0))/6.0;
  q=qe;ionic=ie;
 }
 q=settle(q,s,decayDraw(uint(p.x),uint(p.y),0u,uFrame));
 o=vec4(q,ionic,float(s),uSteps>0?sum/float(uSteps):st.a);
}`;


// ---------------------------------------------------------------------------
// Colour of a shown coordinate: BGB's measured colours at the solver's brightness
// for that crystal state, in linear light (model.js colorAt).
// ---------------------------------------------------------------------------

// The screen lens: a clear plastic plate (index uLensN) in front of the LCD, with
// an air gap. The room light mirrors off its front, its back and the LCD's front
// surface; all three are parallel, so for a distant light they mirror the same
// direction and add up (incoherently, with the light bouncing between them).
// JS twin: model.js lensReflectance.
// The reflector's fixed grain (model.js reflectorGrain): value noise on a lattice of
// uGrainMm, hashed like decayDraw, times uGrainAmp, faded where a pixel (uPixelMm) is
// wider than the grain. uGrainAmp 0 switches it off.
export const GRAIN = `
uniform float uGrainMm,uGrainAmp;
float grainHash(int a,int b){
 uint h=(uint(a)*0x8da6b343u)^(uint(b)*0xd8163841u)^(7u*0xcb1ab31fu)^(0x5eedu*0x165667b1u);
 h=(h^(h>>16u))*0x7feb352du;h=(h^(h>>15u))*0x846ca68bu;h^=h>>16u;
 return float(h>>8u)/16777216.0*2.0-1.0;
}
float grain(vec2 mm,float pixelMm){
 if(uGrainAmp<=0.0)return 1.0;
 vec2 g=mm/uGrainMm,c=floor(g),f=g-c;f=f*f*(3.0-2.0*f);
 int i=int(c.x),j=int(c.y);
 float n=mix(mix(grainHash(i,j),grainHash(i+1,j),f.x),mix(grainHash(i,j+1),grainHash(i+1,j+1),f.x),f.y);
 return 1.0+uGrainAmp*min(1.0,uGrainMm/max(pixelMm,1e-9))*n;
}`;

export const LENS = `
float fresnelN(float ci,float n){
 float st=sqrt(max(0.0,1.0-ci*ci))/n,ct=sqrt(max(0.0,1.0-st*st));
 float rs=(ci-n*ct)/(ci+n*ct),rp=(n*ci-ct)/(n*ci+ct);
 return 0.5*(rs*rs+rp*rp);
}
float lensReflectance(float ci){
 if(uLensN<=1.0)return fresnel(ci);
 float r=fresnelN(ci,uLensN),Rl=2.0*r/(1.0+r),Tl=(1.0-r)/(1.0+r),Rc=fresnel(ci);
 return Rl+Tl*Tl*Rc/(1.0-Rl*Rc);
}`;

export const PALETTE = `
uniform sampler2D uColor;uniform int uColorBins;
vec3 color(float c){
 float x=clamp(c,0.0,1.0)*float(uColorBins-1);int i=min(uColorBins-2,int(floor(x)));
 return mix(texelFetch(uColor,ivec2(i,0),0).rgb,texelFetch(uColor,ivec2(i+1,0),0).rgb,x-float(i));
}
vec3 pass1(float c){return sqrt(color(c));}`;
