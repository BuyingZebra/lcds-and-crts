/* The screens' physics in JavaScript: the DMG-01 panel (shared by its
 * screens) and the P39 CRT, against their sources. Run: node --test tests/ */

import {describe,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {shadowKernel,entryOffsetMm,glare,fresnelReflectance,directionVector,bezelShiftMm,bezelPenumbraMm,bezelLight} from '../optics/room.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=name=>fs.readFileSync(root+name,'utf8');
const near=(a,b,eps=1e-9,msg)=>assert.ok(Math.abs(a-b)<=eps,(msg||'')+` ${a} vs ${b}`);

describe('DMG-01 panel (Retro Display Lab data), shared by its screens',async()=>{
 const D=JSON.parse(read('profiles/dmg-01-stn.json'));
 const M=await import('../panels/dmg-01/model.js');
 test('carries the source, licence and notice',()=>{
  assert.equal(D.attribution.license,'Apache-2.0');
  assert.match(D.attribution.url,/github\.com\/JohnnySun\/retro-display-lab/);
  assert.ok(fs.existsSync(root+'third_party/retro-display-lab/LICENSE'));
  assert.match(read('third_party/retro-display-lab/NOTICE'),/Copyright 2026 JohnnySun/);
 });
 test('the measured BGB palette and table sizes',()=>{
  assert.deepEqual(D.palette.srgb8.shades,[[117,152,51],[88,143,81],[59,117,96],[46,97,90]]);
  assert.equal(D.stn.drift_per_frame.length,D.contrast.conditions.length*4*D.stn.director_bins);
  assert.equal(D.stn.target_q.length,D.contrast.conditions.length*4);
  assert.equal(D.panel.refresh_hz,59.7275);
 });
 test('art maps to four drive levels like the DMG source',()=>{
  assert.equal(M.shadeFromRGB(1,1,1),0);assert.equal(M.shadeFromRGB(0,0,0),3);
  assert.equal(M.shadeFromRGB(142/255,142/255,142/255),1);assert.equal(M.shadeFromRGB(.3,.3,.3),2);
 });
 test('at the nominal contrast each shade settles on its palette position',()=>{
  [0,1,2,3].forEach(s=>near(M.opticalState(D,M.targetQ(D,s,1)),.25*(s+1),2e-3));
  // The equilibrium is a fixed point of the drift.
  [0,1,2,3].forEach(s=>assert.ok(Math.abs(M.driftPerFrame(D,s,M.targetQ(D,s,1),1))<1e-6));
 });
 test('colours: BGB\'s five measured colours exactly, at the unpowered rest and the four normal shades',()=>{
  const enc=v=>Math.round(255*(v<=.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055));
  D.palette.srgb8.shades.forEach((rgb,s)=>assert.deepEqual(M.colorAt(D,M.targetQ(D,s,1)).map(enc),rgb));
  assert.deepEqual(M.colorAt(D,0).map(enc),D.palette.srgb8.disabled);
 });
 test('colours: BGB\'s measured path at the solver\'s brightness, never a hue no photo shows',()=>{
  const B=D.stn.color_basis,pal=M.linearPalette(D),off=pal[0],black=pal[4];
  assert.ok(B.method.includes('luminance')&&B.ref.includes('BGB'));
  // Nothing is lighter than the LCD-disabled colour (BGB: "the lightest shade is the LCD disabled color").
  assert.ok(B.luminance_relative_to_white.unpowered>1);
  // Darker than black keeps black's hue (BGB: darker than the darkest normal shade): no navy.
  const c=M.colorAt(D,M.targetQ(D,3,1.08)),r=c.map((v,i)=>v/black[i]);
  assert.ok(r.every(v=>v<1),'darker');r.forEach(v=>near(v,r[0],1e-6,'same hue'));
  // Every colour in the table lies on the path between BGB's colours (each channel within their range or dimmed black).
  for(let i=0;i<D.stn.color_bins;i++){const k=D.stn.color.slice(3*i,3*i+3);
   k.forEach((v,ch)=>assert.ok(v<=Math.max(...pal.map(p=>p[ch]))+1e-9,'bin '+i));}
 });
 test('a low wheel is blank in the unpowered colour (BGB; Reddit, a real DMG: "the first two turns the screen is still completely white")',()=>{
  const enc=v=>Math.round(255*(v<=.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055)),off=D.palette.srgb8.disabled;
  for(const w of [.85,.88,.9])for(let s=0;s<4;s++){const c=M.colorAt(D,M.targetQ(D,s,w)).map(enc);
   c.forEach((v,i)=>assert.ok(Math.abs(v-off[i])<=10,'shade '+s+' at x'+w+': '+c+' vs '+off));}
 });
 test('two resting states below the normal drive: the lower free energy is stable, the other fades',()=>{
  const C=D.contrast.conditions,i85=C.indexOf(.85),i100=C.indexOf(1);
  // Turned down to x0.85, black keeps a part-switched rest (from the normal drive) that is temporary.
  assert.ok(D.stn.meta_q[i85*4+3]>.5,'part-switched black at x0.85 is temporary');
  assert.ok(D.stn.target_q[i85*4+3]<.2,'the relaxed rest is stable');
  // At the normal drive each shade has one resting state.
  for(let s=0;s<4;s++)assert.equal(D.stn.meta_q[i100*4+s],-1);
  // The fade: a constant rate 1/tau, scaled by the viscosity like the drift.
  const tau=D.stn.metastable.tau_s,hz=D.panel.refresh_hz;
  assert.ok(D.stn.metastable.basis.includes('assumed'));
  near(M.metastableChance(D,25,hz*tau),1-Math.exp(-M.temperatureScale(D,25)),1e-12);
  // A temporary point gives way when its draw is below the chance; a stable one never moves.
  const meta=M.metaQ(D,3,.85),rest=M.targetQ(D,3,.85);
  assert.equal(M.settleTemporary(D,meta,3,1,0,{contrast:.85,celsius:25}),rest);
  assert.equal(M.settleTemporary(D,meta,3,1,.99,{contrast:.85,celsius:25}),meta);
  assert.equal(M.settleTemporary(D,rest,3,1,0,{contrast:.85,celsius:25}),rest);
  assert.equal(M.settleTemporary(D,meta,3,1,0,{contrast:.85,celsius:25,power:false}),meta);
  // The draws are uniform: about half below one half.
  let n=0;for(let k=0;k<4000;k++)if(M.decayDraw(k%63,k>>6,k%16,k*7)<.5)n++;
  near(n/4000,.5,.03);
 });
 test('the crystal takes several frames to switch, slower when cold',()=>{
  const run=(from,to,celsius)=>{let st={q:M.targetQ(D,from),ionic:0,shade:from},n=0;
   while(Math.abs(M.opticalState(D,st.q)-.25*(to+1))>.1*.75&&n<600){st=M.stepFrame(D,st,to,{celsius});n++;}return n;};
  const warm=run(0,3,20),cold=run(0,3,10);
  assert.ok(warm>=2&&warm<=20,'darkening frames at 20 C: '+warm);
  assert.ok(cold>warm,'cold is slower: '+cold+' vs '+warm);
  assert.ok(run(3,0,20)>=2);
 });
 test('response matches the era\'s published STN figures: about 150 ms per change, 10–90%, at 25 °C',()=>{
  // Measured in the brightness shown (luminance of the colour), as the period datasheets measure light.
  const FR=1000/D.panel.refresh_hz,settle=s=>{let x={q:M.targetQ(D,s,1),ionic:s/3,shade:s};for(let i=0;i<2000;i++)x=M.stepFrame(D,x,s,{celsius:25});return x;};
  const Y=c=>.2126*c[0]+.7152*c[1]+.0722*c[2],times=[];
  for(let a=0;a<4;a++)for(let b=0;b<4;b++){if(a===b)continue;
   let x=settle(a);const y=settle(b),s0=Y(M.colorAt(D,M.shownCoordinate(D,x.q,x.ionic,a))),s1=Y(M.colorAt(D,M.shownCoordinate(D,y.q,y.ionic,b)));
   let t10=null,t90=null;for(let i=0;i<300&&t90===null;i++){x=M.stepFrame(D,x,b,{celsius:25});const f=(Y(M.colorAt(D,x.exposure))-s0)/(s1-s0);
    if(t10===null&&f>=.1)t10=i;if(f>=.9)t90=i;}
   times.push((t90-t10+1)*FR);}
  const mean=times.reduce((s,t)=>s+t,0)/times.length;
  near(mean,D.sources.response.target_ms,15,'mean 10–90% '+mean.toFixed(0)+' ms');
  times.forEach(t=>assert.ok(t>=100&&t<=210,'every change within the period range: '+t.toFixed(0)+' ms'));
  assert.ok(D.temperature.response_scale<1,'slowed from the source tables, labelled');
 });
 test('LCD off: the panel relaxes to the measured disabled colour, and back when switched on',()=>{
  let st={q:M.targetQ(D,3),ionic:0,shade:3};
  for(let i=0;i<60;i++)st=M.stepFrame(D,st,3,{celsius:25,power:false});
  assert.ok(st.unpowered>.99,'relaxed after a second: '+st.unpowered);
  assert.ok(Math.abs(st.exposure)<.002,'shows the unpowered rest: '+st.exposure);
  const enc=v=>Math.round(255*(v<=.0031308?12.92*v:1.055*Math.pow(v,1/2.4)-.055));
  assert.deepEqual(M.colorAt(D,0).map(enc),D.palette.srgb8.disabled);
  for(let i=0;i<120;i++)st=M.stepFrame(D,st,3,{celsius:25,power:true});
  assert.ok(st.unpowered<.01,'back on: '+st.unpowered);
  near(M.opticalState(D,st.exposure),1,.02,'black again');
  assert.ok(M.powerTauS(D,10)>M.powerTauS(D,30),'slower when cold');
 });
 test('reflector grain: the measured paper-like texture, fixed to the panel, faded where a pixel is wider than a grain',()=>{
  const G=D.reflector;
  // Brick Boy's measurement: grains 0.3-0.5 dot, amplitude ±3.9% (pitch 47 mm / 160 dots).
  const pitch=D.panel.active_mm[0]/D.panel.dots[0];
  assert.ok(G.grain_mm>=.3*pitch&&G.grain_mm<=.5*pitch);near(G.grain_amplitude,.039,1e-9);
  assert.ok(G.source.includes('Brick Boy')&&G.basis.includes('assumed'));
  let lo=1,hi=1,sum=0,n=0;
  for(let x=0;x<20;x+=.013)for(let y=0;y<2;y+=.017){const g=M.reflectorGrain(D,x,y,0);lo=Math.min(lo,g);hi=Math.max(hi,g);sum+=g;n++;}
  assert.ok(lo>=1-.039-1e-9&&hi<=1+.039+1e-9,'within ±3.9%');assert.ok(hi-lo>.03,'visible: '+(hi-lo));near(sum/n,1,.005,'averages to 1');
  // Fixed to the panel: the same point gives the same factor.
  assert.equal(M.reflectorGrain(D,3.21,7.65,0),M.reflectorGrain(D,3.21,7.65,0));
  // A pixel four grains wide shows a quarter of it.
  near(M.reflectorGrain(D,3.21,7.65,4*G.grain_mm)-1,(M.reflectorGrain(D,3.21,7.65,0)-1)/4,1e-12);
 });
 test('lens scratches (condition Used): the same lens every time, glints only where a scratch runs across the light-to-eye direction',async()=>{
  const S=await import('../optics/scratches.js'),R=await import('../optics/room.js');
  const spec=D.lens.scratches.used;
  assert.ok(D.lens.scratches.assumed&&D.lens.scratches.basis.includes('no DMG lens has been measured'));
  // Sizes within the sourced ranges: wiping marks a few µm, deeper pocket scratches tens of µm.
  assert.ok(spec.swirl.width_um[1]<=5&&spec.pocket.width_um[1]<=30);
  const a=S.generateScratches(spec,[48,92]),b=S.generateScratches(spec,[48,92]);
  assert.deepEqual(a,b,'same seed, same lens');assert.ok(a.length>40);
  // A pixel takes a groove by its width, at any pixel size: summed over pixels across it, the full width.
  const line={type:0,x0:0,y0:-5,x1:0,y1:5,width:.004,depth:.001};
  for(const pix of [.001,.077,.3]){let sum=0;for(let x=-1;x<=1;x+=pix){const cov=S.nearest(line,x,0).dist<1?Math.max(0,Math.min(x+pix/2,.002)-Math.max(x-pix/2,-.002))/pix:0;sum+=cov*pix;}near(sum,.004,1e-6,'pixel '+pix);}
  // Glints: light and eye mirrored about a vertical plane through x (h along x).
  const sig=R.glareSigma(15),norm=R.glareNorm(sig,30),v=[0,0,1],ang=30*Math.PI/180,l=[Math.sin(ang),0,Math.cos(ang)];
  const across={...line},along={type:0,x0:-5,y0:0,x1:5,y1:0,width:.004,depth:.001};
  const gA=S.scratchGlint(across,0,0,.002,v,l,sig,norm,1.49),gB=S.scratchGlint(along,0,0,.002,v,l,sig,norm,1.49);
  assert.ok(gA>.05,'a scratch across the half-way direction glints: '+gA);
  assert.ok(Math.abs(gB)<1e-4,'one along it does not (it only replaces a sliver of the flat lens): '+gB);
  // Grooves too shallow for the half-way tilt (15°) stay dark.
  assert.ok(S.scratchGlint({...across,depth:.0001},0,0,.002,v,l,sig,norm,1.49)<1e-6);
  // The grid finds the same scratches as a search of all of them.
  const pack=S.lensScratches(D,'used',[48,92]);
  for(let k=0;k<200;k++){const x=(k*7.31)%48,y=(k*13.7)%92,all=pack.list.reduce((g,sc)=>g+S.scratchGlint(sc,x-pack.origin[0],y-pack.origin[1],.08,v,l,sig,norm,1.49),0);
   near(S.scratchesGlint(pack,x,y,.08,v,l,sig,norm,1.49),pack.list.reduce((g,sc)=>g+S.scratchGlint(sc,x-pack.origin[0],y-pack.origin[1],.08,v,l,sig,norm,1.49,pack.rough),0),1e-12);}
  assert.ok(pack.maxPerCell<=S.MAX_PER_CELL);
  // Rough walls (rough_deg): a glint spreads over more angles and dims at its peak, keeping its energy.
  const r6=6*Math.PI/180,sm=S.scratchGlint(across,0,0,.002,v,l,sig,norm,1.49,0),ro=S.scratchGlint(across,0,0,.002,v,l,sig,norm,1.49,r6);
  assert.ok(ro<sm&&ro>.3*sm,'rough peak lower: '+ro+' vs '+sm);
  const tilt=30*Math.PI/180,l2=[Math.sin(ang)*Math.cos(tilt),Math.sin(ang)*Math.sin(tilt),Math.cos(ang)];
  assert.ok(S.scratchGlint(across,0,0,.002,v,l2,sig,norm,1.49,r6)>S.scratchGlint(across,0,0,.002,v,l2,sig,norm,1.49,0),'and wider');
  assert.equal(pack.rough,spec.rough_deg*Math.PI/180);
  // Dense micro-scratches, matched by eye to a photo of a used lens.
  assert.ok(spec.micro.per_cm2>=10&&a.filter(m=>m.type===0&&m.width<=.01&&Math.hypot(m.x1-m.x0,m.y1-m.y0)<=3.0001).length>200);
  // All four kinds: swirls and pocket scratches, careless scratches (wider, deeper), digs, one scuff.
  const kinds=a.reduce((k,m)=>(k[m.type]=(k[m.type]||0)+1,k),{});
  assert.ok(kinds[0]>0&&kinds[1]>0&&kinds[2]>0&&kinds[3]===1,JSON.stringify(kinds));
  const careless=a.filter(m=>m.type===1&&m.width>=.03);assert.equal(careless.length,spec.careless.count);
  // A dig sparkles whatever the light's direction, while its slopes reach the half-way tilt (15° here).
  const dig={type:2,cx:0,cy:0,r:.01,depth:.003};
  for(const az of [0,1,2,3])assert.ok(S.scratchGlint(dig,0,0,.002,v,[Math.sin(ang)*Math.cos(az),Math.sin(ang)*Math.sin(az),Math.cos(ang)],sig,norm,1.49)>.02,'dig at azimuth '+az);
  assert.ok(S.scratchGlint({...dig,depth:.0002},0,0,.002,v,l,sig,norm,1.49)<1e-6,'too shallow for the tilt');
  // A scuff glows inside its patch when its grooves run across the half-way direction, not outside it.
  const scuff={type:3,cx:0,cy:0,a:4,b:2,angle:Math.PI/2,spread:0,density:.25,width:.0015,depth:.0003,streak:.04,seed:3};
  assert.ok(S.scratchGlint(scuff,.1,.1,.08,v,l,sig,norm,1.49)>.005,'inside, lined up');
  assert.ok(S.scratchGlint({...scuff,angle:0},.1,.1,.08,v,l,sig,norm,1.49)<1e-4,'inside, crosswise');
  assert.equal(S.scratchGlint(scuff,3,0,.08,v,l,sig,norm,1.49),0,'outside (across its width)');
 });
 test('screen lens: three parallel surfaces mirror the light, about 11% straight on',()=>{
  near(M.lensReflectance(D,1),.109,.002);
  near(M.lensReflectance({...D,lens:null},1),.04,.001);
  assert.ok(M.lensReflectance(D,Math.cos(Math.PI/4))>M.lensReflectance(D,1));
 });
 test('holding a dark image leaves a faint sticking ghost',()=>{
  let st={q:M.targetQ(D,3),ionic:0,shade:3};
  for(let i=0;i<180*60;i++)st=M.stepFrame(D,st,3);
  for(let i=0;i<60;i++)st=M.stepFrame(D,st,0);
  const ghost=M.opticalState(D,st.exposure)-.25;
  assert.ok(ghost>0&&ghost<.25*.1,'ghost below a tenth of a shade: '+ghost);
 });
 test('the wheel is solved every 0.01 over the measured range, ×0.85 to ×1.08',()=>{
  const C=D.contrast.conditions;
  assert.equal(C[0],.85);assert.equal(C.at(-1),1.08);assert.equal(D.contrast.min,.85);assert.equal(D.contrast.max,1.08);
  C.slice(1).forEach((c,i)=>near(c-C[i],.01,1e-9));
 });
 test('the wheel fades the picture in gradually and darkens it without flattening the shades',()=>{
  const shades=c=>[0,1,2,3].map(s=>M.opticalState(D,M.targetQ(D,s,c)));
  const spread=c=>{const s=shades(c);return s[3]-s[0];};
  // Washed out at the low end: every shade lighter than nominal white, no picture.
  assert.ok(shades(.85).every(v=>v<.25)&&spread(.85)<.02,'washed out at 0.85: '+shades(.85));
  // A 1% turn keeps most of the picture (the old three-point tables blanked it).
  assert.ok(spread(.99)>.75*spread(1),'0.99 keeps the picture: '+spread(.99));
  // The picture grows steadily from 0.94 to the top.
  for(let c=.94;c<.985;c+=.01)assert.ok(spread(c+.01)>spread(c)-1e-9,'fades in at '+c.toFixed(2));
  // Near the top the picture keeps nearly all its contrast (the peak sits at x0.99 to x1.00).
  assert.ok(spread(.99)>.9*spread(1),'0.99 keeps nearly full contrast');
  // Turning up darkens white past nominal black, but the shades stay apart.
  const hi=shades(1.08);
  assert.ok(hi[0]>.75&&hi.every((v,i)=>!i||v>hi[i-1]+.1),'1.08 dark but distinct: '+hi);
  // Darker than nominal black (BGB: "darker than the darkest shade with normal contrast"), by luminance: the spectrum also turns bluer.
  const Y=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
  assert.ok(Y(M.colorAt(D,M.targetQ(D,3,1.08)))<Y(M.colorAt(D,M.targetQ(D,3,1))),'darker than nominal black');
 });
 test('after any wheel and picture history, ×1.00 brings every shade back within 2 s (no pixel stays stuck)',()=>{
  let seed=1;const rand=()=>(seed=(seed*16807)%2147483647)/2147483647;
  for(let trial=0;trial<60;trial++){
   let st={q:M.targetQ(D,0,1),ionic:0,shade:0},c=1;
   for(let f=0;f<900;f++){
    if(rand()<.05)c=.85+rand()*.23;
    st=M.stepFrame(D,st,rand()<.1?Math.floor(rand()*4):st.shade,{contrast:c,celsius:10+rand()*20});
   }
   for(let s=0;s<4;s++){
    let x={...st};for(let f=0;f<120;f++)x=M.stepFrame(D,x,s,{contrast:1,celsius:25});
    near(M.opticalState(D,x.q),.25*(s+1),.01,'trial '+trial+' shade '+s);
   }
  }
 });
 test('a fully relaxed pixel (left by a low wheel) switches within about a second at ×1.00 (scaled by the era response)',()=>{
  for(let s=0;s<4;s++){
   let x={q:0,ionic:0,shade:0},f=0;
   while(Math.abs(M.opticalState(D,x.q)-.25*(s+1))>.025&&f<600){x=M.stepFrame(D,x,s,{contrast:1,celsius:25});f++;}
   assert.ok(f<60/D.temperature.response_scale,'shade '+s+' took '+f+' frames');
  }
 });
 test('two passes through one state give its colour exactly',()=>{
  [0,.25,.5,.75,1,.4,.9].forEach(s=>{
   const t=M.passTransmission(D,s),c=M.colorAt(D,s);
   t.forEach((v,i)=>near(v*v,c[i],1e-12));
   M.reflectedColor(D,s,t).forEach((v,i)=>near(v,c[i],1e-12));
  });
 });
 test('reflector shadow: light that entered through a darker dot leaves darker',()=>{
  const w=M.targetQ(D,0,1),b=M.targetQ(D,3,1);
  const light=M.reflectedColor(D,w,M.passTransmission(D,w));
  const shaded=M.reflectedColor(D,w,M.passTransmission(D,b));
  // By luminance: the palette's darker shades are bluer, so the shadow shifts hue too.
  const Y=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
  assert.ok(Y(shaded)<Y(light));
  // Between the two flat colours: a shadow, not a second copy of the shape.
  assert.ok(Y(shaded)>Y(M.colorAt(D,b)));
 });
 test('reflector shadow follows the light: none overhead, toward the light, longer when lower',()=>{
  // The same refraction geometry as the TN screens (optics/room.js).
  const at=(angleDeg,azimuthDeg)=>shadowKernel(D,{angleDeg,azimuthDeg,sourceDeg:15}).mean;
  const o=at(0,315);near(Math.hypot(o.x,o.y),0,1e-12);
  const ul=at(45,315);assert.ok(ul.x<0&&ul.y<0,'light from the upper left enters up and left of where it leaves');
  const br=at(45,135);near(br.x,-ul.x,1e-12);near(br.y,-ul.y,1e-12);
  assert.ok(Math.hypot(...Object.values(at(60,315)))>Math.hypot(ul.x,ul.y));
 });
});

describe('Green phosphor CRT (IBM 5151, P39)',async()=>{
 const C=JSON.parse(read('profiles/crt-5151-p39.json'));
 const M=await import('../screens/crt/index.js');
 test('MDA timing gives the 5151\'s 18.432 kHz and 50 Hz with 350 lines',()=>{
  const T=C.timing;
  near(T.horizontal_hz,18432,1);near(T.refresh_hz,49.82,.01);
  assert.equal(T.lines_visible,350);assert.equal(T.lines_total,370);
  near(T.frame_s,T.lines_total*T.line_s,1e-9);
 });
 test('four TTL levels from video 2/3 and intensity 1/3',()=>{
  assert.deepEqual(C.drive.levels.map(v=>Math.round(v*3)),[0,1,2,3]);
  assert.equal(M.levelFromRGB(1,1,1),0);assert.equal(M.levelFromRGB(0,0,0),3);
 });
 test('P39 colour and afterglow match the sources',()=>{
  assert.deepEqual(C.phosphor.cie_xy,[.205,.715]);
  const t10=M.decayTime(C,.1);
  assert.ok(t10>=.1&&t10<=1,'JEDEC long class: 100 ms to 1 s, got '+t10);
  // The fitted response reproduces the measured 30 Hz ripple ratio (peak-to-peak / mean).
  const f=30,N=20000,dt=4/N;let re=0,im=0,mean=0;
  for(let i=0;i<N;i++){const t=i*dt,h=M.impulse(C,t);re+=h*Math.cos(2*Math.PI*f*t)*dt;im+=h*Math.sin(2*Math.PI*f*t)*dt;mean+=h*dt;}
  near(4*Math.hypot(re,im)/mean,C.phosphor.ripple_30hz,.01);
  // Slow build-up (the reason P39 could not drive a light pen).
  assert.ok(C.phosphor.derived.peak_after_s>.005);
 });
 test('a steady image shows its drive level at every point of the scan',()=>{
  for(const phase of [0,.1,.5,.9])near(M.steadyWindow(C,.6667,phase*C.timing.frame_s),.6667,1e-3);
 });
 test('scanlines: the spot is narrower than the line pitch',()=>{
  const ratio=C.spot.sigma_mm/C.raster.pitch_mm;
  assert.ok(ratio>.1&&ratio<.2,'sigma/pitch '+ratio);
  near(C.spot.sigma_mm,C.raster.height_mm/1300/2,1e-6);
 });
 test('halation and room light stay small and physical',()=>{
  assert.ok(C.faceplate.halation.total>0&&C.faceplate.halation.total<.05);
  near(C.faceplate.surface_reflectance,((1.52-1)/2.52)**2,1e-6);
  assert.ok(M.adaptedExposure(C)>0&&M.adaptedExposure(C)<1);
  assert.deepEqual(M.displayColor(0,0),[0,0,0]);
  assert.equal(M.displayColor(.5,0)[0],0,'P39 drives only the display green');
 });
});


describe('Room brightness (CRT surroundings)',async()=>{
 const {SCREENS,KINDS}=await import('../app/screens.js');
 const C=await import('../screens/crt/index.js');
 test('only screens that make their own light have it: every CRT, no reflective LCD',()=>{
  for(const s of SCREENS){
   const room=KINDS[s.kind].definition.roomLight(JSON.parse(read('profiles/'+(s.profile??s.id)+'.json')));
   assert.equal(Boolean(room),['crt','vector'].includes(s.kind),s.id);   // screens that make their own light
  }
 });
 test('the room scales only the reflection, from dark to office light, and the profile\'s own room is unchanged',()=>{
  const P=JSON.parse(read('profiles/crt-5151-p39.json'));
  assert.equal(C.roomScale(P,P.luminance.room_lux),1);
  assert.equal(C.roomScale(P,0),0);
  near(C.roomScale(P,500),500/P.luminance.room_lux,1e-12);
  const room=KINDS.crt.definition.roomLight(P);
  assert.ok(room.min===0&&room.max>=500&&room.initial===P.luminance.room_lux);
 });
});

describe('Spot blooming (Philips T16, Fig. 5)',async()=>{
 const C=await import('../screens/crt/index.js');
 const trace=JSON.parse(fs.readFileSync(new URL('../tools/philips-m31-line-width.json',import.meta.url),'utf8'));
 const profiles=['crt-5151-p39'].map(id=>JSON.parse(read('profiles/'+id+'.json')));
 const P39=profiles[0],B=P39.spot.bloom;
 test('the power law reproduces the traced line widths at the assumed 45 V within 3 %',()=>{
  const at=I=>{const c=trace.curves[I];let i=0;while(c.vkr_V[i+1]<45)i++;const f=(45-c.vkr_V[i])/(c.vkr_V[i+1]-c.vkr_V[i]);return c.line_width_mm[i]+f*(c.line_width_mm[i+1]-c.line_width_mm[i]);};
  const I=['50','75','100','200'],logs=I.map(i=>Math.log(at(i))-B.power*Math.log(Number(i)));
  const c=logs.reduce((a,b)=>a+b,0)/logs.length;           // the fitted law's constant
  for(const k of logs)assert.ok(Math.abs(k-c)<.03,'misfit '+(k-c));
  assert.ok(B.power>=B.power_range_30_60V[0]&&B.power<=B.power_range_30_60V[1]);
 });
 test('the same tube for every phosphor; brighter signals make wider spots, by the measured power',()=>{
  for(const P of profiles){
   assert.deepEqual(P.spot,P39.spot);
   near(C.spotSigmaMm(P,1)/C.spotSigmaMm(P,1/3),3**B.power,1e-9);
   assert.ok(C.spotSigmaMm(P,.1)===C.spotSigmaMm(P,B.min_drive_fraction),'held below the measured range');
  }
 });
 test('a less efficient phosphor needs more current, so its full-drive spot is wider than the W test spot',()=>{
  near(P39.phosphor.efficiency_vs_P4,.75,1e-9);
  for(const P of profiles){
   const ratio=C.spotSigmaMm(P,1)/P.spot.sigma_mm;
   near(ratio,(1/P.phosphor.efficiency_vs_P4)**B.power,1e-9);
   assert.ok(ratio>1&&ratio<1.2,P.profile+' '+ratio);
  }
 });
});

describe('CRT etched front: the room light\'s reflection (Nuijs & Horikx 1994)',async()=>{
 const C=await import('../screens/crt/index.js'),R=await import('../optics/room.js');
 const P=JSON.parse(read('profiles/crt-5151-p39.json')),E=P.faceplate.etch;
 test('Philips etched glass: gloss 69, specular 0.014; the lobe holds the rest of the gloss aperture\'s flux',()=>{
  assert.equal(E.gloss,69);assert.equal(E.specular_fraction,.014);
  const erf=x=>{const t=1/(1+.3275911*Math.abs(x)),y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-x*x);return Math.sign(x)*y;};
  const s=E.lobe_sigma_deg*Math.SQRT2,inside=erf(2.2/s)*erf(5.85/s);
  near(E.specular_fraction+(1-E.specular_fraction)*inside,.69,2e-3);
  assert.ok(E.lobe_sigma_deg>1.5&&E.lobe_sigma_deg<3,'a few degrees: '+E.lobe_sigma_deg);
 });
 test('the reflection follows the light: bright toward the mirror direction, gone far from it',()=>{
  const light={angleDeg:20,azimuthDeg:315,sourceDeg:15};
  const L=R.directionVector(20,315),mirrorEye=[-L[0],-L[1],L[2]];
  const at=C.faceGlare(P,mirrorEye,light),straight=C.faceGlare(P,[0,0,1],light),far=C.faceGlare(P,[0,0,1],{...light,angleDeg:60});
  assert.ok(at>straight&&straight>far*10,'mirror '+at+', straight '+straight+', 60 degrees away '+far);
  // the etch only softens a 15-degree lamp: its peak is about 90 % of polished glass
  const polished=R.glare(P,mirrorEye,light),ratio=at/polished;
  assert.ok(ratio>.85&&ratio<.95,'etched/polished peak '+ratio);
 });
});


describe('Curved face of the 5151 tube (Philips M31-336: 510 mm radius)',async()=>{
 const C=await import('../screens/crt/index.js'),R=await import('../optics/room.js');
 const P=JSON.parse(read('profiles/crt-5151-p39.json'));
 test('the data sheet radius; flat where no radius is published',()=>{
  assert.equal(P.faceplate.curvature_radius_mm,510);
  assert.deepEqual(R.sphereNormal(null,10,10),[0,0,1]);
 });
 test('the normal tilts outward by asin(r/R): 11 degrees at the top edge of the raster',()=>{
  const n=R.sphereNormal(510,0,100);near(Math.asin(n[1])*180/Math.PI,11.3,.05);near(Math.hypot(...n),1,1e-12);
 });
 test('on a curved face the lamp\'s reflection moves: it peaks where the tilted mirror points at the light',()=>{
  const light={angleDeg:20,azimuthDeg:0,sourceDeg:15},L=R.directionVector(20,0);
  // straight-on eye: on the flat face the reflection needs the eye at the mirror of L; the curved face finds it where n bisects v and L
  const v=[0,0,1],h=[L[0]+v[0],L[1]+v[1],L[2]+v[2]],k=Math.hypot(...h),n=h.map(x=>x/k);
  const y=n[1]*510,flatAt=C.faceGlare(P,v,light),curvedAt=C.faceGlare(P,v,light,R.sphereNormal(510,0,y));
  assert.ok(curvedAt>5*flatAt,'flat '+flatAt+', curved at '+y.toFixed(0)+' mm: '+curvedAt);
 });
});

describe('Vector input: any SVG as exact shapes in four drive levels',async()=>{
 const G=await import('../vector/geometry.js');
 const require_draw=await import('../vector/draw.js');
 const area=t=>{let a=0;for(let i=0;i<t.length;i+=6)a+=Math.abs((t[i+2]-t[i])*(t[i+5]-t[i+1])-(t[i+4]-t[i])*(t[i+3]-t[i+1]))/2;return a;};
 test('shapes kept on the GPU in their own units: moved by the matrix, the same triangles as built in panel dots',async()=>{
  const {shapeTriangles}=await import('../vector/draw.js');
  const shape={fill:{subpaths:G.parsePath('M0 0H10V10H0Z M3 3V7H7V3Z'),rule:'evenodd',value:2},
   stroke:{subpaths:G.parsePath('M0 0C5 -4 10 4 15 0'),width:1.5,cap:'round',join:'round',miterLimit:4,value:3}};
  // Rotation and even scaling (every scene uses these): stroke width scales with the shape.
  const a=.7,k=37,m=[k*Math.cos(a),k*Math.sin(a),-k*Math.sin(a),k*Math.cos(a),120.5,80.25],t=.2/k;
  const local=shapeTriangles(shape,t),move=l=>l.map((v,i)=>i%2?m[1]*l[i-1]+m[3]*v+m[5]:m[0]*v+m[2]*l[i+1]+m[4]);
  const toDots=polys=>polys.map(p=>({closed:p.closed,points:p.points.map(q=>G.apply(m,...q))}));
  const fan=G.fanTriangles(toDots(G.flatten(shape.fill.subpaths,t)));
  const stroke=G.strokeTriangles(toDots(G.flatten(shape.stroke.subpaths,t)),{...shape.stroke,width:shape.stroke.width*k},.2);
  assert.equal(local.stencil,true);
  const close=(x,y)=>{assert.equal(x.length,y.length);x.forEach((v,i)=>assert.ok(Math.abs(v-y[i])<1e-9,`${i}: ${v} vs ${y[i]}`));};
  close(move(local.fill),fan);
  close(move(local.stroke),stroke);
  // The cover is the outline's bounding box, so it holds every fan triangle.
  assert.deepEqual(local.cover,[0,0,10,0,10,10,0,0,10,10,0,10]);
  // A convex outline needs no stencil and no cover.
  const square=shapeTriangles({fill:{subpaths:G.parsePath('M0 0H1V1H0Z'),rule:'nonzero',value:1},stroke:null},.1);
  assert.equal(square.stencil,false);assert.equal(square.cover.length,0);assert.equal(area(square.fill),1);
 });
 test('the four drive greys are looked up exactly; every other colour is refused, never rounded',()=>{
  assert.deepEqual([255,170,85,0].map(v=>G.driveIndex(v,v,v)),[0,1,2,3]);
  for(const v of [254,171,169,86,84,1,128])assert.equal(G.driveIndex(v,v,v),null,String(v));
  assert.equal(G.driveIndex(170,170,171),null);
 });
 test('path data: every command, relative and absolute, packed arc flags, implicit line-tos',()=>{
  const s=G.parsePath('m10 10h5v5q2 2 4 0t4 0c1 1 2 2 3 0s2 2 3 0a2 2 0 011 1z M0 0 1 1 2 0');
  assert.equal(s.length,2);assert.equal(s[0].closed,true);assert.deepEqual(s[0].segs.at(-1).p,[30,16]);
  assert.deepEqual(s[1].segs.map(g=>g.p),[[1,1],[2,0]]);
  assert.throws(()=>G.parsePath('M0 0L1'),SyntaxError);
 });
 test('arcs and curves stay within the tolerance at any scale',()=>{
  for(const scale of [1,1e3,1e6]){
   const c=G.flatten(G.transformSubpaths(G.parsePath(G.shapePath('circle',{cx:'0',cy:'0',r:'10'})),[scale,0,0,scale,0,0]),.2);
   const worst=Math.max(...c[0].points.map(p=>Math.abs(Math.hypot(...p)-10*scale)));
   assert.ok(worst<=.2+10*scale*1e-6,'scale '+scale+': '+worst);
  }
 });
 test('exact fills: curved outlines tested at each dot against the curve itself, no straightening',()=>{
  // SVG arcs become cubics within 1e-7 of the radius (geometry.js arcToCubics); the winding at
  // each point then follows the true circle, at any scale, with no flattening tolerance.
  for(const scale of [1,1e3,1e6]){
   const c=G.curvePieces(G.transformSubpaths(G.parsePath(G.shapePath('circle',{cx:'0',cy:'0',r:'10'})),[scale,0,0,scale,0,0]));
   assert.equal(c.lines.length,0);
   // Each piece only rises or only falls: its controls lie between its ends in y.
   for(let i=0;i<c.cubics.length;i+=8){const lo=Math.min(c.cubics[i+1],c.cubics[i+3]),hi=Math.max(c.cubics[i+1],c.cubics[i+3]);
    assert.ok(c.cubics[i+5]>=lo&&c.cubics[i+5]<=hi&&c.cubics[i+7]>=lo&&c.cubics[i+7]<=hi);}
   let wrong=0;
   for(let a=0;a<360;a+=7.3)for(const r of [9.999,10.001,5,0,11]){
    const x=r*scale*Math.cos(a*Math.PI/180),y=r*scale*Math.sin(a*Math.PI/180);
    if((G.windingAt(c,x,y)!==0)!==(r<10))wrong++;
   }
   assert.equal(wrong,0,'scale '+scale);
  }
  // A hole: evenodd leaves it empty; same-direction outlines under nonzero fill it.
  const ring=G.curvePieces(G.parsePath('M24 30a12 12 0 1 0 0.001 0ZM24 36a6 6 0 1 0 0.001 0Z'));
  assert.equal(G.windingAt(ring,24,42)&1,0);assert.equal(Math.abs(G.windingAt(ring,24,33)),1);
  assert.equal(Math.abs(G.windingAt(ring,24,42)),2);assert.equal(G.windingAt(ring,0,0),0);
  // Only curved fills take the exact path; straight outlines stay triangles (already exact).
  const {shapeTriangles}=require_draw;
  assert.ok(shapeTriangles({fill:{subpaths:G.parsePath('M0 0a5 5 0 1 0 0.001 0Z'),rule:'nonzero',value:1},stroke:null},.1,true).pieces);
  assert.equal(shapeTriangles({fill:{subpaths:G.parsePath('M0 0H10V10H0ZM2 2H8V8H2Z'),rule:'evenodd',value:1},stroke:null},.1,true).pieces,null);
 });
 test('basic shapes: rounded rect area, convex fast path, self-crossing stars are not convex',()=>{
  const rr=G.flatten(G.parsePath(G.shapePath('rect',{x:'0',y:'0',width:'20',height:'10',rx:'2'})),1e-4);
  near(area(G.convexTriangles(rr)),200-(4-Math.PI)*4,1e-3);
  assert.equal(G.convexTriangles(G.flatten(G.parsePath('M0 -10L5.9 8.1L-9.5 -3.1H9.5L-5.9 8.1Z'),1)),null);
  assert.equal(G.convexTriangles(G.flatten(G.parsePath('M0 0H10V10H0ZM2 2H8V8H2Z'),1)),null,'a hole needs the stencil');
 });
 test('strokes: a straight line covers width x length; miter joins respect the miter limit',()=>{
  near(area(G.strokeTriangles(G.flatten(G.parsePath('M0 0H10'),.01),{width:2,cap:'butt'},.01)),20,1e-9);
  near(area(G.strokeTriangles(G.flatten(G.parsePath('M0 0H10'),.01),{width:2,cap:'square'},.01)),24,1e-9);
  const sharp=G.flatten(G.parsePath('M0 0L10 0L0 1'),.01);
  const withMiter=area(G.strokeTriangles(sharp,{width:1,join:'miter',miterLimit:100},.01));
  const limited=area(G.strokeTriangles(sharp,{width:1,join:'miter',miterLimit:4},.01));
  assert.ok(withMiter>limited,'a very sharp corner falls back to a bevel under the default limit');
 });
 test('the test cards use only the four drive greys, and the off-palette card breaks the rule on purpose',()=>{
  const greys=svg=>[...svg.matchAll(/(?:fill|stroke|stop-color)="(#[0-9a-f]{3,6})"/gi)].map(m=>m[1]);
  const ok=new Set(['#ffffff','#aaaaaa','#555555','#000000']);
  for(const file of ['content/test-card.svg','content/rubber-hose.svg','content/retro-robot.svg','content/crystal-clear.svg'])for(const g of greys(read(file)))assert.ok(ok.has(g.toLowerCase()),file+' '+g);
  assert.ok(greys(read('content/rubber-hose.svg')).length>20,'the character is read');
  assert.ok(greys(read('content/test-card-off-palette.svg')).includes('#777777'));
  assert.match(read('content/test-card-off-palette.svg'),/url\(#fade\)/);
 });
});

// ---- Animated content (content/animate.js): colours only, never geometry
import {animate} from '../content/animate.js';
describe('Animated content', () => {
 const shape = (id, value) => ({id, fill: {subpaths: [], rule: 'nonzero', value}, stroke: null});
 const card = {shapes: [shape('screen-cell-1', 2), shape('screen-cell-2', 0), shape('sparkle-1', 2), shape('body', 1)]};
 const items = card.shapes.map(s => ({shape: s, matrix: [1, 0, 0, 1, 0, 0]}));
 test('only the named parts change, and only their drive level', () => {
  for (let t = 0; t < 20000; t += 97) {
   const out = animate(card, items, t);
   out.forEach((o, i) => { assert.equal(o.shape, items[i].shape); assert.deepEqual(o.matrix, items[i].matrix); });
   assert.equal(out[3], items[3], 'unnamed shapes are left alone');
   for (const o of out.slice(0, 3)) assert.ok([0, 1, 2, 3].includes(o.value));
   assert.ok(out[2].value === 2 || out[2].value === 0, 'a star is its own level, or off');
  }
 });
 test('the monitor squares are random: all four levels appear; no part changes faster than the crystal settles', () => {
  const seen = new Set(); let last = null, lastChange = -Infinity, shortest = Infinity;
  for (let t = 0; t < 60000; t += 10) {
   const v = animate(card, items, t)[0].value; seen.add(v);
   if (last !== null && v !== last) { shortest = Math.min(shortest, t - lastChange); lastChange = t; }
   last = v;
  }
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3]);
  assert.ok(shortest >= 390, 'shortest hold ' + shortest + ' ms');
 });
 test('the same moment always looks the same', () => {
  assert.deepEqual(animate(card, items, 12345).map(o => o.value), animate(card, items, 12345).map(o => o.value));
 });
 test('cards without named parts are not animated', () => {
  const plain = {shapes: [shape('body', 1)]}, its = [{shape: plain.shapes[0], matrix: [1, 0, 0, 1, 0, 0]}];
  assert.equal(animate(plain, its, 5000), its);
 });
});
describe('Alternating bolts (content/animate.js)', () => {
 const shape = (id, value) => ({id, fill: {subpaths: [], rule: 'nonzero', value}, stroke: null});
 const card = {shapes: [shape('antenna-bolt-1', 1), shape('antenna-bolt-2', 2), shape('bulb-glass-1', 0)]};
 const items = card.shapes.map(s => ({shape: s, matrix: [1, 0, 0, 1, 0, 0]}));
 test('dark turns light while light turns dark, every second, and back; the bulb stays still', () => {
  const at = t => animate(card, items, t).map(o => o.value ?? o.shape.fill.value);
  assert.deepEqual(at(500), [1, 2, 0]);
  assert.deepEqual(at(1500), [2, 1, 0]);
  assert.deepEqual(at(2500), [1, 2, 0]);
  for (let t = 0; t < 20000; t += 37) { const [a, b, g] = at(t); assert.notEqual(a, b); assert.equal(g, 0); }
 });
});
