/* GLSL shared by every screen's shaders.
 *
 * Each chunk is the GPU twin of a JavaScript function in optics/room.js, and
 * expects the uniforms named beside it to be declared by the shader using it. */


// ---------------------------------------------------------------------------
// Fullscreen triangle: one draw covers the whole target, no vertex buffer.
// ---------------------------------------------------------------------------

export const FULLSCREEN_VERT = `#version 300 es
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));gl_Position=vec4(p*2.0-1.0,0.0,1.0);}`;


// ---------------------------------------------------------------------------
// Bezel shadow edge: a Gaussian-blurred step (room.js bezelLight).
// Needs: uniform float uBezelSigma.
// ---------------------------------------------------------------------------

export const BEZEL_STEP = `
float erf1(float x){float t=1.0/(1.0+0.3275911*abs(x));
 float y=1.0-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*exp(-x*x);return sign(x)*y;}
float step1(float d){return 0.5*(1.0+erf1(d/(uBezelSigma*1.41421356)));}`;

// Diffuse bounces seen through the frame's window (room.js windowView): the share of a
// cosine-weighted sky a point at q (mm) sees through a panel-sized opening at height h.
export const WINDOW_VIEW = `
float ffCorner(float a,float b,float h){
 if(a<=0.0||b<=0.0)return 0.0;
 float A=a/h,B=b/h,sa=sqrt(1.0+A*A),sb=sqrt(1.0+B*B);
 return (A/sa*atan(B/sa)+B/sb*atan(A/sb))*0.159154943;}
float windowView(vec2 q,vec2 panel,float h){
 vec2 hi=panel-q;
 return ffCorner(q.x,q.y,h)+ffCorner(hi.x,q.y,h)+ffCorner(q.x,hi.y,h)+ffCorner(hi.x,hi.y,h);}`;


// ---------------------------------------------------------------------------
// Unpolarized Fresnel reflectance of the front surface (room.js fresnelReflectance).
// Needs: uniform float uFront (refractive index).
// ---------------------------------------------------------------------------

export const FRESNEL = `
float fresnel(float ci){
 float st=sqrt(max(0.0,1.0-ci*ci))/uFront,ct=sqrt(max(0.0,1.0-st*st));
 float rs=(ci-uFront*ct)/(ci+uFront*ct),rp=(uFront*ci-ct)/(uFront*ci+ct);
 return 0.5*(rs*rs+rp*rp);
}`;


// ---------------------------------------------------------------------------
// Linear light to the display's sRGB encoding.
// ---------------------------------------------------------------------------

export const TO_SRGB = `
vec3 toSRGB(vec3 c){c=clamp(c,0.0,1.0);return mix(c*12.92,1.055*pow(c,vec3(1.0/2.4))-0.055,step(vec3(0.0031308),c));}`;


// ---------------------------------------------------------------------------
// One-dimensional Gaussian blur along any direction (two passes = elliptical).
// A whole fragment shader: uSrc, uDir (unit, in texels), uSize, uSigma (texels).
// ---------------------------------------------------------------------------

export const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;uniform vec2 uDir,uSize;uniform float uSigma;
out vec4 o;
void main(){
 vec2 p=gl_FragCoord.xy;
 if(uSigma<0.3){o=texture(uSrc,p/uSize);return;}
 int r=min(48,int(ceil(uSigma*3.0)));
 vec4 sum=vec4(0.0);float w=0.0,c=-0.5/(uSigma*uSigma);
 // Only the taps within three sigma are visited (the loop bound is per draw).
 for(int i=-r;i<=r;i++){
  float k=exp(c*float(i*i));
  sum+=k*texture(uSrc,(p+uDir*float(i))/uSize);w+=k;
 }
 o=sum/w;
}`;


// The lamp's soft shadow (optics/room.js lampSamples): the light entering the crystal from
// each direction on the lamp's disc, each crossing the frame's window on its own line, averaged.
// uSrc holds the first pass with no frame (rgb); xy of uS is a direction's entry shift (px),
// zw where its ray crossed the frame's plane from there (mm); uW its weight.
export const MAX_LAMP_SAMPLES = 64;
export const PENUMBRA_FS = `#version 300 es
precision highp float;
uniform sampler2D uSrc;uniform vec2 uSize,uPanelMm;uniform float uPxPerMm,uHeightPx;uniform int uN;
uniform vec4 uS[${MAX_LAMP_SAMPLES}];uniform float uW[${MAX_LAMP_SAMPLES}];
out vec4 o;
// Inside the window along one axis, its edge drawn across one pixel.
float inside(float d){return clamp(d*uPxPerMm+0.5,0.0,1.0);}
void main(){
 vec2 p=gl_FragCoord.xy;vec3 sum=vec3(0.0);
 for(int i=0;i<${MAX_LAMP_SAMPLES};i++){
  if(i>=uN)break;
  vec2 e=p+uS[i].xy;
  vec2 q=vec2(e.x,uHeightPx-e.y)/uPxPerMm+uS[i].zw;
  float lit=inside(q.x)*inside(uPanelMm.x-q.x)*inside(q.y)*inside(uPanelMm.y-q.y);
  sum+=uW[i]*lit*texture(uSrc,e/uSize).rgb;
 }
 o=vec4(sum,1.0);
}`;
