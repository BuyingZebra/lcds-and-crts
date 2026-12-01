/* The original DMG-01 panel on the GPU: 160 × 144 cells with gaps between them.
 *
 * The crystal is the DMG-01 panel's, unchanged (panels/dmg-01/glsl.js): one
 * state texel per cell, stepped in whole DMG frames by the shared UPDATE_FS.
 * What is new here is the layout: where the cells are and what lies between.
 *
 *   ENTRY    first pass of the room light at each point of a light field finer
 *            than the screen: a cell's own colour inside its aperture, the
 *            unpowered rest (coordinate 0, the measured disabled colour) in the
 *            gaps; shaded by the printed frame
 *   BLUR     spread of entry points from a light of finite size (shared)
 *   DISPLAY  second pass at CELL_SAMPLES × CELL_SAMPLES points in each screen
 *            pixel, each meeting the light that entered at its own offset (the
 *            reflector shadow), averaged; plus grain, glare and lens scratches
 *
 * The aperture is Retro Display Lab's (reference/aperture-geometry.mjs,
 * apertureCoverage1d): a centred square of uFill of the pitch on each axis.
 * The measured colours are averages over cells and gaps, as the eye sees a
 * flat area; a cell's own colour is that average with the gaps' unpowered
 * colour taken out (model.js dotColor), so a flat area here averages to the
 * same colour as on the DMG-01 LCD screen. */

import {BEZEL_STEP, WINDOW_VIEW, FRESNEL, TO_SRGB, BLUR_FS} from '../../gpu/glsl.js';
import {PALETTE, LENS, GRAIN} from '../../panels/dmg-01/glsl.js';
import {SCRATCH_GLSL} from '../../optics/scratches.js';

export {BLUR_FS};
export {UPDATE_FS} from '../../panels/dmg-01/glsl.js';

/** Points per screen pixel, each way, at which the cells are sampled. */
export const CELL_SAMPLES = 4;


// ---------------------------------------------------------------------------
// The cell layout, shared by both passes (model: cells.js apertureCoverage)
// ---------------------------------------------------------------------------

const CELLS = `
uniform sampler2D uState;
uniform ivec2 uCells;uniform vec2 uPitchMm,uGridAt;uniform float uFill,uGapShare;
// A cell's own colour (model.js dotColor): the measured colour is the average over
// a cell and its share of the gaps, so the gaps' unpowered colour is taken out.
vec3 dotColor(float c){return max((color(c)-uGapShare*color(0.0))/(1.0-uGapShare),vec3(0.0));}
// Share of [x - foot/2, x + foot/2] (in cell pitches) inside an aperture: this
// cell's or a neighbour's, as Retro Display Lab's apertureCoverage1d.
float cover1(float x,float foot){
 foot=max(foot,1e-4);
 float c=x-floor(x),lo=0.5-0.5*uFill,hi=0.5+0.5*uFill,a=c-0.5*foot,b=c+0.5*foot,s=0.0;
 for(int k=-1;k<=1;k++){float f=float(k);s+=max(min(b,hi+f)-max(a,lo+f),0.0);}
 return clamp(s/foot,0.0,1.0);
}
// One pass of light through the panel at a point (canvas mm from the top left), over
// a footprint (mm): the cell's state where its aperture is, the unpowered rest in the
// gaps and in the undriven strip outside the grid (which starts at uGridAt).
vec3 transAt(vec2 mm,vec2 footMm){
 vec2 c=(mm-uGridAt)/uPitchMm;
 ivec2 cell=clamp(ivec2(floor(c)),ivec2(0),uCells-1);
 vec2 n=vec2(uCells);
 float inGrid=step(0.0,c.x)*step(0.0,c.y)*step(c.x,n.x)*step(c.y,n.y);
 float cov=inGrid*cover1(c.x,footMm.x/uPitchMm.x)*cover1(c.y,footMm.y/uPitchMm.y);
 return mix(pass1(0.0),sqrt(dotColor(texelFetch(uState,cell,0).a)),cov);
}`;


// ---------------------------------------------------------------------------
// ENTRY: the first pass on the light field (alpha keeps the frame's light alone)
// ---------------------------------------------------------------------------

export const ENTRY_FS = `#version 300 es
precision highp float;precision highp int;
uniform vec2 uPanelMm,uBezelShift;uniform float uBezelSigma,uFieldPerMm,uFieldH,uViewH;uniform bool uDiffuse,uBare;
out vec4 o;
${PALETTE}
${CELLS}
${BEZEL_STEP}
${WINDOW_VIEW}
void main(){
 vec2 mm=vec2(gl_FragCoord.x,uFieldH-gl_FragCoord.y)/uFieldPerMm;
 // The lamp's light reaching the crystal here crossed the frame's plane at q: the frame
 // blocks it outside the window. The diffuse bounces: the sky seen through the window.
 vec2 q=mm+uBezelShift;
 float lit=uDiffuse?windowView(mm,uPanelMm,uViewH):step1(q.x)*step1(uPanelMm.x-q.x)*step1(q.y)*step1(uPanelMm.y-q.y);
 // uBare: the lamp's light before the frame (the lamp's disc shades each direction itself).
 vec3 t=transAt(mm,vec2(1.0/uFieldPerMm));
 o=vec4(uBare?t:t*lit,lit);
}`;


// ---------------------------------------------------------------------------
// DISPLAY: the second pass, sampled inside each screen pixel
// ---------------------------------------------------------------------------

export const DISPLAY_FS = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uField,uDiffuseField;
uniform bool uShadow;uniform vec2 uSize,uPanelMm,uMeanMm,uViewMm;
uniform float uLamp,uDiff,uPxPerMm,uExposure,uGlareSigma,uGlareNorm,uFront,uLensN,uLensHeight;uniform vec3 uEye,uLight;
out vec4 o;
${PALETTE}
${CELLS}
${FRESNEL}
${LENS}
${GRAIN}
${SCRATCH_GLSL}
${TO_SRGB}
vec4 field(vec2 mm){return texture(uField,vec2(mm.x/uPanelMm.x,1.0-mm.y/uPanelMm.y));}
vec4 diffuseField(vec2 mm){return texture(uDiffuseField,vec2(mm.x/uPanelMm.x,1.0-mm.y/uPanelMm.y));}
void main(){
 vec2 p=gl_FragCoord.xy;
 float pixelMm=1.0/uPxPerMm,sub=pixelMm/float(${CELL_SAMPLES});
 vec2 corner=vec2(p.x-0.5,uSize.y-p.y-0.5)*pixelMm;
 vec3 r=vec3(0.0);
 for(int j=0;j<${CELL_SAMPLES};j++)for(int i=0;i<${CELL_SAMPLES};i++){
  vec2 mm=corner+(vec2(i,j)+0.5)*sub;
  vec3 exitT=transAt(mm,vec2(sub));
  // The lamp's light leaving here entered at the mean offset (the reflector shadow), the
  // diffuse bounces' evenly all round; with the shadow off (inspection) it leaves where it entered.
  r+=uShadow?exitT*(uLamp*field(mm+uMeanMm).rgb+uDiff*diffuseField(mm+uViewMm).rgb)
   :exitT*exitT*(uLamp*field(mm).a+uDiff*diffuseField(mm).a);
 }
 r/=float(${CELL_SAMPLES * CELL_SAMPLES});
 vec2 centre=vec2(p.x,uSize.y-p.y)*pixelMm;
 // The reflector's grain, where the light bounced: halfway between entry and exit.
 r*=grain(centre+(uShadow?0.5*uMeanMm:vec2(0.0)),pixelMm);
 // Front-surface glare: the room light mirrored toward this point's eye ray.
 vec3 pos=vec3(centre,0.0);
 vec3 v=normalize(uEye-pos),m=vec3(-v.x,-v.y,v.z);
 float d=acos(clamp(dot(m,uLight),-1.0,1.0));
 float g=lensReflectance(v.z)*exp(-d*d/(2.0*uGlareSigma*uGlareSigma))*uGlareNorm;
 // Scratches on the lens front (condition 'used'): seen where the eye's ray crosses the lens.
 if(uLensN>1.0)g+=scratchesGlint(pos.xy+uLensHeight*v.xy/max(v.z,1e-3),pixelMm,v,uLight,uGlareSigma,uGlareNorm,uLensN);
 o=vec4(toSRGB((r+vec3(g))*uExposure),1.0);
}`;
