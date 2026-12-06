/* The app: packaging, the screens on offer, the defaults, and the original
 * DMG-01 panel's cell layout. Run: node --test tests/ */

import {describe,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const read=name=>fs.readFileSync(root+name,'utf8');
const near=(a,b,eps=1e-9,msg)=>assert.ok(Math.abs(a-b)<=eps,(msg||'')+` ${a} vs ${b}`);
const profileOf=screen=>JSON.parse(read('profiles/'+(screen.profile??screen.id)+'.json'));

describe('Packaging',()=>{
 test('one app version: page, app and offline worker',()=>{
  const v=read('index.html').match(/name="lcds-and-crts-version" content="([^"]+)"/)[1];
  assert.match(v,/^\d+\.\d+\.\d+$/);
  assert.equal(read('app/main.js').match(/APP_VERSION\s*=\s*'([^']+)'/)[1],v);
  assert.equal(read('sw.js').match(/const VERSION\s*=\s*'([^']+)'/)[1],v);
 });
 test('every precached file exists, and every shipped file is precached',()=>{
  const assets=[...read('sw.js').matchAll(/^ '(\.\/[^']*)',?$/gm)].map(m=>m[1]);
  assert.ok(assets.includes('./'));
  for(const asset of assets.filter(a=>a!=='./'))assert.ok(fs.existsSync(root+asset.slice(2)),asset+' missing');
  const walk=dir=>fs.readdirSync(root+dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+e.name+'/'):['./'+dir+e.name]);
  const shipped=fs.readdirSync(root,{withFileTypes:true}).filter(e=>e.isFile()&&/\.(html|webmanifest|svg|png)$/.test(e.name)).map(e=>'./'+e.name)
   .concat(...['app/','gpu/','optics/','vector/','screens/','panels/','content/','profiles/'].map(walk),['./third_party/retro-display-lab/NOTICE'],
    walk('fonts/').filter(f=>f.endsWith('.woff')));
  for(const file of shipped)assert.ok(assets.includes(file),file+' is not precached');
 });
 test('text uses only the bundled fonts, each with its licence',()=>{
  // The page and every stylesheet (styles/, where the fonts are declared).
  const html=[read('index.html'),...fs.readdirSync(root+'styles').map(f=>read('styles/'+f))].join('\n');
  assert.match(html,/--mono:"Page Mono",monospace;/);
  assert.doesNotMatch(html,/system-ui|ui-monospace|Menlo|Consolas/);
  for(const f of ['DejaVuSansMono.woff','DejaVuSansMono-Bold.woff','Inter-Regular.woff'])assert.ok(fs.existsSync(root+'fonts/'+f),f);
  assert.match(read('fonts/Inter-LICENSE.txt'),/SIL Open Font License, Version 1\.1/);
  assert.match(read('fonts/DejaVu-LICENSE.txt'),/Bitstream/);
 });
 test('manifest is installable on its own scope with 192 and 512 icons',()=>{
  const m=JSON.parse(read('manifest.webmanifest'));
  assert.equal(m.name,'LCDs and CRTs');
  assert.equal(m.start_url,'./');assert.equal(m.scope,'./');assert.equal(m.display,'standalone');
  for(const size of ['192x192','512x512']){
   const icon=m.icons.find(i=>i.sizes===size&&i.type==='image/png');
   assert.ok(icon,size);assert.ok(fs.existsSync(root+icon.src.slice(2)));
  }
 });
 test('the Retro Display Lab licence and notice ship with its data',()=>{
  assert.ok(fs.existsSync(root+'third_party/retro-display-lab/LICENSE'));
  assert.match(read('third_party/retro-display-lab/NOTICE'),/Copyright 2026 JohnnySun/);
 });
 test('stands alone: nothing reaches outside the project',()=>{
  const walk=dir=>fs.readdirSync(root+dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(dir+e.name+'/'):[dir+e.name]);
  for(const file of ['index.html','sw.js',...['app/','screens/','panels/','content/','gpu/','optics/','vector/'].flatMap(walk)].filter(f=>/\.(js|html)$/.test(f)))
   assert.doesNotMatch(read(file),/\.\.\/\.\.\/\.\.\/|tetris\/|vector-lcd\//,file);
 });
});

describe('Page style: one set of rules (styles/tokens.css)',async()=>{
 const P=await import('../tools/palette.mjs');
 const tokens=read('styles/tokens.css');
 const sheets=fs.readdirSync(root+'styles').filter(f=>f!=='tokens.css').map(f=>[f,read('styles/'+f).replace(/\/\*[\s\S]*?\*\//g,'')]);
 /** Every declaration of a property in the stylesheets (not tokens.css): [file, value]. */
 const values=prop=>sheets.flatMap(([f,css])=>[...css.matchAll(new RegExp('(?:^|[;{\\s])'+prop+':([^;}]+)','g'))].map(m=>[f,m[1].trim()]));
 test('the palette in tokens.css is the one tools/palette.mjs computes from its formulas',()=>{
  const block=tokens.match(/\/\* palette:start[\s\S]*?palette:end \*\//)?.[0];
  assert.equal(block,P.paletteBlock().trimStart(),'run: node tools/palette.mjs --write');
  // Paper: even lightness steps of 0.03, one hue.
  for(let n=1;n<P.PAPER_STEPS;n++)near(P.PALETTE['paper-'+(n-1)][0]-P.PALETTE['paper-'+n][0],.03,1e-9);
 });
 test('every text colour reaches its contrast (WCAG 2: 4.5:1 for text, 3:1 for the focus ring)',()=>{
  for(const [fg,bg,min] of P.CONTRASTS){const r=P.contrast(P.HEX[fg],P.HEX[bg]);assert.ok(r>=min,`${fg} on ${bg}: ${r.toFixed(2)} < ${min}`);}
 });
 test('colours only by name: no colour values outside tokens.css',()=>{
  for(const [f,css] of sheets)assert.doesNotMatch(css,/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|oklch\(/i,f);
 });
 test('text sizes only from the type scale, letter spacing only from its three steps',()=>{
  for(const [f,v] of [...values('font-size'),...values('font')])assert.match(v,/^(var\(--size-[a-z]+\)|inherit)(\/[\d.]+)?( var\(--(mono|sans)\))?$/,`${f}: ${v}`);
  for(const [f,v] of values('letter-spacing'))assert.match(v,/^(var\(--track-(tight|caps|wide)\)|0)$/,`${f}: ${v}`);
  // Line spacing: one for sentences, one for labels (v0.63.0); titles 1, frames 0.
  for(const [f,v] of values('line-height'))assert.match(v,/^(var\(--leading(-text)?\)|0|1)$/,`${f}: line-height:${v}`);
  // Every sentence at the body size (v0.63.0): notes, hints, captions and the Info list.
  for(const sel of ['.note{','.fig figcaption{','dd{','.row .hint,.switch-row .hint{'])
   assert.match(sheets.map(([,c])=>c).join('').split(sel)[1]??'',/^[^}]*font-size:var\(--size-body\)/,sel);
  // The scale: each step 1.2 times the last, from 14 px.
  assert.match(tokens,/--text-base:14px;--text-ratio:1\.2;/);
 });
 test('corners only from the corner scale (or round, or none)',()=>{
  for(const [f,v] of values('border-radius'))assert.match(v,/^(var\(--radius-(xs|m|l|xl|pill)\)|calc\(var\(--radius-[a-z]+\) - var\(--space-[a-z0-9]+\)\)|50%|0|inherit)$/,`${f}: ${v}`);
 });
 test('spacing only on the 4 px grid',()=>{
  const ok=/^((var\(--space-(half|[0-9])\)|calc\(-1 \* var\(--space-(half|[0-9])\)\)|0|auto|env\([a-z-]+\))\s*)+$/;
  for(const prop of ['padding','padding-top','padding-bottom','padding-left','padding-right','margin','margin-top','margin-bottom','margin-left','margin-right','gap'])
   for(const [f,v] of values(prop)){
    // One exception: a slider's knob is centred on its track, (track - knob) / 2.
    if(/^calc\(\(\d+px - \d+px\) \/ 2\)$/.test(v))continue;
    assert.match(v,ok,`${f}: ${prop}:${v}`);
   }
 });
});

describe('Screens on offer',async()=>{
 const {SCREENS,KINDS,FAMILIES}=await import('../app/screens.js');
 const fakeRenderer={bezelLipMm:1,lighting:{angleDeg:19,azimuthDeg:307,sourceDeg:15},temperature:25,condition:'box',
  info:()=>({retention:true,pointsPerPixel:4,dotPitchUm:25})};

 test('two screens: the DMG-01 LCD screen and the P39 Phosphor CRT screen',()=>{
  assert.deepEqual(SCREENS.map(s=>[s.id,s.label]),[['dmg-01-lcd','DMG-01 LCD screen'],['p39-crt','P39 Phosphor CRT screen']]);
  assert.deepEqual(Object.keys(KINDS).sort(),['crt','dmg']);
  assert.deepEqual(SCREENS.map(s=>s.family),['lcd','crt']);
 });
 test('every kind has one public entry with a version, a renderer, a profile check and a definition',()=>{
  for(const [name,kind] of Object.entries(KINDS)){
   assert.match(kind.VERSION,/^\d+\.\d+\.\d+$/,name);
   for(const fn of ['createRenderer','checkProfile'])assert.equal(typeof kind[fn],'function',name+'.'+fn);
   for(const key of ['prepare','device','roomLight','roomNote','temperatureRange','temperatureNote','lightNote','driveNote','facts'])
    assert.ok(key in kind.definition,name+' definition lacks '+key);
  }
 });
 test('every screen names a known kind and family, and its profile passes that kind\'s check',()=>{
  for(const screen of SCREENS){
   assert.ok(KINDS[screen.kind]&&FAMILIES[screen.family],screen.id);
   assert.equal(screen.sub.length,2,screen.id+' sub lines');
   assert.equal(KINDS[screen.kind].checkProfile(profileOf(screen)).profile,screen.profile??screen.id);
  }
 });
 test('only real device controls: the wheel on the DMG-01, two knobs on the 5151',()=>{
  const keys=id=>{const s=SCREENS.find(x=>x.id===id);return KINDS[s.kind].definition.device(profileOf(s)).map(c=>c.key);};
  assert.deepEqual(keys('dmg-01-lcd'),['contrast']);
  assert.deepEqual(keys('p39-crt'),['brightness','contrast']);
 });
 test('the DMG-01 LCD screen takes vector shapes and has the original panel on its Info tab',()=>{
  assert.equal(KINDS.dmg.definition.scene,true);
  assert.equal(KINDS.dmg.definition.cells,true);
  assert.ok(!KINDS.crt.definition.cells);
 });
 test('every Info list is label/value text',()=>{
  for(const screen of SCREENS){
   const def=KINDS[screen.kind].definition,P=profileOf(screen);
   for(const row of def.facts(P,fakeRenderer)){
    assert.equal(row.length,2);
    for(const cell of row)assert.ok(typeof cell==='string'&&cell.length&&!/undefined|NaN/.test(cell),screen.id+': '+row);
   }
   assert.ok(def.driveNote(P).length);
   for(const c of def.device(P))assert.ok(c.hint&&c.hint.length<=70,screen.id+' '+c.key+': one short line');
   for(const n of [def.lightNote,def.temperatureNote,def.roomNote].filter(Boolean))assert.ok(n.length<=70,'short note: '+n);
  }
 });
});

describe('Defaults',async()=>{
 const {DEFAULTS,defaultKnobs}=await import('../app/defaults.js');
 const {SCREENS,KINDS}=await import('../app/screens.js');
 const {applyDefaults,CELL_KNOBS_FROM}=await import('../app/cells.js');

 test('frozen: a visitor\'s settings cannot change them',()=>{
  assert.equal(DEFAULTS.content,'character','the Crystal Clear card first');
  assert.doesNotMatch(read('index.html'),/data-content=/,'no content picker: the test card is archived');
  assert.ok(Object.isFrozen(DEFAULTS)&&Object.isFrozen(DEFAULTS.room.lighting)&&Object.isFrozen(DEFAULTS.knobs['dmg-01-lcd']));
 });
 test('the owner\'s room: a 15° lamp 19° from the top left, 35% diffuse bounces, 25 °C, lens in the box',()=>{
  assert.deepEqual({...DEFAULTS.room.lighting},{angleDeg:19,azimuthDeg:315,sourceDeg:15,diffuse:.35,exposure:1,even:true});
  // Lamp 65% plus room light 35%: the measured colours; the room light keeps above its 10% floor (no black shadows).
  // Frame inset starts at the profile's lens gap (assumed 1.0 mm): the frame where it was.
  assert.equal(DEFAULTS.room.insetMm,profileOf(SCREENS.find(s=>s.id==='dmg-01-lcd')).lens.gap_mm);
  const l=DEFAULTS.room.lighting;assert.ok(Math.abs(l.exposure*(1-l.diffuse)-.65)<1e-12&&l.exposure*l.diffuse>=.1);
  assert.equal(DEFAULTS.room.celsius,25);assert.equal(DEFAULTS.room.used,false);
  assert.equal(DEFAULTS.room.shadow,true);assert.equal(DEFAULTS.room.power,true);
 });
 test('every screen has its knobs listed, each inside its control\'s range',()=>{
  for(const screen of SCREENS){
   const controls=KINDS[screen.kind].definition.device(profileOf(screen));
   assert.deepEqual(Object.keys(DEFAULTS.knobs[screen.id]).sort(),controls.map(c=>c.key).sort(),screen.id);
   const knobs=defaultKnobs(screen,controls);
   for(const c of controls)assert.ok(knobs[c.key]>=c.min&&knobs[c.key]<=c.max,screen.id+' '+c.key+' '+knobs[c.key]);
  }
 });
 test('the cell screen takes exactly the defaults: the room, and the DMG-01 LCD screen\'s knobs',()=>{
  const P=JSON.parse(read('profiles/dmg-01-stn.json')),seen={};
  const spy=new Proxy({},{get:(_,name)=>v=>{seen[name]=v;}});
  applyDefaults(spy,P);
  assert.equal(CELL_KNOBS_FROM,'dmg-01-lcd');
  assert.deepEqual({...seen.setLighting},{...DEFAULTS.room.lighting});
  assert.equal(seen.setTemperature,DEFAULTS.room.celsius);
  assert.equal(seen.setShadow,DEFAULTS.room.shadow);
  assert.equal(seen.setPower,DEFAULTS.room.power);
  assert.equal(seen.setCondition,DEFAULTS.room.used?'used':'box');
  assert.equal(seen.setContrast,DEFAULTS.knobs['dmg-01-lcd'].contrast);
 });
 test('the cell screen reads only the defaults, never the control panel\'s settings',()=>{
  const cells=read('app/cells.js'),info=read('app/info.js');
  assert.doesNotMatch(cells,/controls\.js|currentSettings|settings\./);
  assert.doesNotMatch(info,/controls\.js|currentSettings/);
 });
});

describe('The original DMG-01 panel: cells and gaps',async()=>{
 const P=JSON.parse(read('profiles/dmg-01-stn.json'));
 const C=await import('../screens/dmg-01-cells/index.js');
 const M=await import('../panels/dmg-01/model.js');
 const g=C.cellGeometry(P);

 test('160 × 144 cells on 47 × 43 mm: 0.294 × 0.299 mm apart',()=>{
  assert.deepEqual([g.cols,g.rows],[160,144]);
  near(g.pitchMm[0],.29375,1e-12);near(g.pitchMm[1],43/144,1e-12);
 });
 test('the aperture is Retro Display Lab\'s 0.875 of the pitch, labelled as derived from an idealised drawing',()=>{
  assert.equal(P.cells.fill,.875);assert.equal(P.cells.derived,true);
  assert.match(P.cells.fill_note,/idealised/);
  near(C.apertureArea(P),.765625,1e-12,'Retro Display Lab: 0.765625 aperture area');
 });
 test('aperture coverage: whole inside, none in a gap, and the right share across a footprint',()=>{
  near(C.apertureCoverage(.5,.1,.875),1);
  near(C.apertureCoverage(0,.05,.875),0);
  // A footprint of one whole pitch covers exactly the fill, wherever it sits.
  for(const x of [0,.13,.5,.77])near(C.apertureCoverage(x,1,.875),.875,1e-12);
 });
 test('a cell\'s own colour, with the gaps, averages to the measured colour wherever that is possible',()=>{
  for(const c of [0,.3,.6,.8,.9]){
   const avg=C.flatAverage(P,c),meas=M.colorAt(P,c),dot=C.dotColor(P,c);
   for(let i=0;i<3;i++)if(dot[i]>0)near(avg[i],meas[i],1e-12,'c '+c+' channel '+i);
  }
  // The unpowered rest is the gap colour itself.
  assert.deepEqual(C.dotColor(P,0).map(v=>+v.toFixed(12)),M.colorAt(P,0).map(v=>+v.toFixed(12)));
 });
 test('at fill 0.875 the darkest shades\' red cannot balance: held at zero, so they average a little lighter',()=>{
  const black=C.dotColor(P,1);
  assert.equal(black[0],0);
  assert.ok(C.flatAverage(P,1)[0]>M.colorAt(P,1)[0]);
 });
 test('a black square in the middle, on for a second, then off for a second',()=>{
  const on=C.blinkingSquare(g,0),off=C.blinkingSquare(g,1500),again=C.blinkingSquare(g,2100);
  assert.equal(on.length,160*144);
  assert.equal(on.filter(v=>v===3).length,48*48);
  assert.equal(on.filter(v=>v!==0&&v!==3).length,0);
  assert.equal(off.filter(Boolean).length,0);
  assert.deepEqual(again,on);
  assert.equal(on[72*160+80],3,'centre on');assert.equal(on[0],0,'corner unlit');
 });
});
