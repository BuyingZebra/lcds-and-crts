#!/usr/bin/env node
/* Builds profiles/dmg-01-stn.json from a Retro Display Lab checkout.
 *
 *   node tools/dmg01_profile.mjs /path/to/retro-display-lab
 *
 * Retro Display Lab (https://github.com/JohnnySun/retro-display-lab) is
 * Apache-2.0, copyright 2026 JohnnySun. Its DMG-01 model supplies every number
 * this profile carries: the measured five-state palette, the generated STN
 * director-drift and optical tables, the contrast-wheel conditions, the ionic
 * retention defaults, the reflector-shadow strength and offset, and the panel
 * geometry. Nothing here is fitted or tuned; values are copied and labelled.
 * See ../third_party/retro-display-lab/NOTICE. */
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=process.argv[2];
if(!root){console.error('usage: node tools/dmg01_profile.mjs /path/to/retro-display-lab');process.exit(2);}
const model=join(root,'models','nintendo-dmg-01');
const read=p=>readFileSync(join(model,p),'utf8');
const sha=p=>createHash('sha256').update(readFileSync(join(model,p))).digest('hex');

// --- Generated STN surrogate (tools/build-dmg01-stn-physics.mjs output) ---
const inc=read('shaders/dmg01-stn-surrogate.inc');
const scalar=name=>{const m=inc.match(new RegExp('const (?:float|int) '+name+' = ([-0-9.e]+);'));if(!m)throw new Error('missing '+name);return Number(m[1]);};
const array=(name,length)=>{
 const m=inc.match(new RegExp('const float '+name+'\\[(\\d+)\\] = float\\[\\]\\(([^)]*)\\);'));
 if(!m)throw new Error('missing '+name);
 const values=m[2].split(',').map(Number);
 if(values.length!==Number(m[1])||values.length!==length||values.some(v=>!Number.isFinite(v)))throw new Error('bad '+name);
 return values;
};
const bins=scalar('DMG_PHYSICAL_DRIFT_BINS'),opticalBins=scalar('DMG_PHYSICAL_OPTICAL_BINS');

// --- Display shader: palette and reflector shadow defaults ---
const display=read('shaders/dmg01-display-v1.slang');
const rgb=name=>{const m=display.match(new RegExp('const vec3 '+name+'\\s*= vec3\\(([^)]*)\\) / 255\\.0;'));if(!m)throw new Error('missing '+name);return m[1].split(',').map(v=>Math.round(Number(v)));};
const param=(src,name)=>{const m=src.match(new RegExp('#pragma parameter '+name+' "[^"]*" ([-0-9.e]+) ([-0-9.e]+) ([-0-9.e]+)'));if(!m)throw new Error('missing parameter '+name);return {value:Number(m[1]),min:Number(m[2]),max:Number(m[3])};};

// --- Response shader: contrast wheel, temperature, retention defaults ---
const response=read('shaders/dmg01-response-v1.slang');
const sticking=response.match(/max\(([0-9.]+) \* params\.IonicMobility - ([0-9.]+), 0\.0\)/);
if(!sticking)throw new Error('missing sticking-voltage fit');
const drive=JSON.parse(read('data/dmg-drive-v1.json'));
const physics=JSON.parse(read('generated/ws2-stn-physics-v1.json'));
const contrastConditions=physics.runtimeContrastConditions.map(c=>c.contrastScale);

const profile={
 profile:'dmg-01-stn',model:'dmg01-stn',
 name:'Reflective STN, Nintendo DMG-01 (Retro Display Lab reconstruction)',
 attribution:{
  project:'Retro Display Lab',url:'https://github.com/JohnnySun/retro-display-lab',
  license:'Apache-2.0',copyright:'Copyright 2026 JohnnySun',notice:'third_party/retro-display-lab/NOTICE',
  files:Object.fromEntries(['shaders/dmg01-stn-surrogate.inc','shaders/dmg01-display-v1.slang','shaders/dmg01-response-v1.slang',
   'data/dmg-drive-v1.json','generated/ws2-stn-physics-v1.json'].map(f=>['models/nintendo-dmg-01/'+f,sha(f)])),
  changes:'Values copied into one JSON profile; no value changed. Used without the pixel aperture, the passive-matrix crosstalk and the row-latch scan-out, which belong to the 160x144 dot grid.'
 },
 panel:{
  active_mm:[47,43],dots:[drive.panel.visibleColumns,drive.panel.visibleRows],
  refresh_hz:scalar('DMG_PHYSICAL_REFRESH_HZ'),duty:'1/'+drive.panel.visibleRows,
  ref:'Nintendo Game Boy technical data (DMG-DIMENSIONS-01); DMG drive record dmg-drive-v1.json'
 },
 // The cell layout, for the original-panel view (screens/dmg-01-cells/). See README (DMG-01, Cell screen).
 cells:{"fill": 0.875, "gap_state": 0, "derived": true, "pitch_note": "pitch from the active area over the dots: 47/160 = 0.294 mm, 43/144 = 0.299 mm (derived from Nintendo's figures)", "fill_note": "square aperture 0.875 of the pitch on each axis (0.766 of a cell's area), gap about 37 um: Retro Display Lab's 70/80 reading of BGB's explicitly idealised close-up drawing (DMG-APERTURE-01, reconstruction-v1.json aperture.pixelFill, 'physicalMeasurement': false). No scaled photograph of a real DMG panel has been found", "gap_note": "the gaps between cells carry no drive, so they rest unpowered and show the LCD-disabled colour whether the LCD is on or off (BGB); here they take director coordinate 0, the unpowered rest", "ref": "Retro Display Lab reference/aperture-geometry.mjs (apertureCoverage1d) and shaders/dmg01-display-v1.slang (aperture, background = optical_color(0))"},
 palette:{
  srgb8:{disabled:rgb('DMG_DISABLED'),shades:[rgb('DMG_SHADE_0'),rgb('DMG_SHADE_1'),rgb('DMG_SHADE_2'),rgb('DMG_SHADE_3')]},
  optical_states:[0,.25,.5,.75,1],
  interpolation:'linear light, piecewise between the five states',
  ref:'BGB, The reality of DMG colors (DMG-COLOR-01): central-patch samples'
 },
 drive:{
  levels:4,
  mapping:'shade = floor(3 (1 - luma) + 0.5), luma = Rec.709 weights on the encoded sRGB value (Retro Display Lab gameboy_drive_index)',
  selected_energy_fractions:drive.multiplexModel.fourShadeSelectedEnergyFractions,
  nonselect_rms_V:drive.multiplexModel.nominalNonselectRmsVolts,
  note:drive.multiplexModel.fourShadeEncodingStatus
 },
 contrast:{...param(response,'DriveContrast'),conditions:contrastConditions,
  note:drive.boardTopology.contrastControl},
 stn:{
  director_bins:bins,optical_bins:opticalBins,
  target_q:array('DMG_PHYSICAL_TARGET_Q',contrastConditions.length*4),
  drift_per_frame:array('DMG_PHYSICAL_DRIFT',contrastConditions.length*4*bins),
  optical:array('DMG_PHYSICAL_OPTICAL',opticalBins),
  optical_anchor_q:array('DMG_PHYSICAL_OPTICAL_ANCHOR_Q',4),
  optical_correction:array('DMG_PHYSICAL_OPTICAL_CORRECTION',4),
  layout:'drift_per_frame[(condition*4 + shade)*bins + bin], bin over director coordinate q in [0, 1]',
  method:physics.solver.directorDynamics+'; '+physics.solver.opticalReduction,
  t90_s:{darkening:physics.validation.motionTopology.darkeningT90Seconds,clearing:physics.validation.motionTopology.clearingT90Seconds},
  claim:physics.claimBoundary
 },
 temperature:{
  activation_K:scalar('DMG_VISCOSITY_ACTIVATION_K'),reference_C:20,
  range_C:[param(response,'PanelTemperatureCelsius').min,param(response,'PanelTemperatureCelsius').max],
  // Not from the source: slows the crystal to the era's published STN response
  // (see sources.response). The source's tables alone give about 91 ms per change.
  response_scale:0.52,
  law:'drift per frame scaled by response_scale × exp(activation_K (1/293.15 - 1/T))'
 },
 retention:{
  ionic_mobility:param(response,'IonicMobility').value,
  sticking_optical_gain:param(response,'StickingOpticalGain').value,
  charge_per_frame:param(response,'IonicChargeResponse').value,
  release_per_frame:param(response,'IonicReleaseResponse').value,
  sticking_volts_fit:[Number(sticking[1]),-Number(sticking[2])],
  ref:'Nakazono et al. (Merck Japan, 1994) sticking-voltage regression; the optical gain is an explicit bridge (Retro Display Lab)'
 },
 shadow:{
  strength:param(display,'ShadowStrength').value,
  offset_dots:[param(display,'ShadowOffsetX').value,param(display,'ShadowOffsetY').value],
  ref:'Retro Display Lab reflector shadow (DMG-APERTURE-01), reference-image matched'
 },
 // The bezel shadow needs the front stack. Nothing published gives the DMG's,
 // so the TN panel's measured 1.1 mm glass is used and labelled as assumed.
 sources:{geometry:{glass_mm:1.1,n_glass:1.5,rear_polarizer_mm:.18,n_polarizer:1.5,assumed:true,
  note:"DMG glass thickness not published; 1.1 mm is the thickest of the common small-STN options (0.4/0.55/0.7/1.1 mm), the same front stack as the TN profiles (assumed)"},
  response:{"scale": 0.52, "target_ms": 150, "measured": "mean 10–90% response in shown brightness over the 12 shade changes at 25 °C: 149 ms (100–201 ms per change), with the 257-bin tables of tools/dmg01_wheel.mjs; the tables alone give 70 ms (50–100 ms); until v0.31 the 65-bin tables needed 0.64", "basis": "no DMG measurement exists; matched to the era's published STN figures, not to a DMG panel", "refs": ["Sharp, 1997 press release: conventional STN 300 ms (10–90% rise plus fall), i.e. about 150 ms per change", "Hitachi, 1996 (Nikkei): conventional STN 300 ms rise plus fall, 10–90%", "Sharp LM32019T STN module datasheet: rise 190 ms, fall 210 ms", "Period small STN modules: 100–200 ms (Japanese DMG-recreation notes, unmeasured)"]}},
 oblique:{front_index:1.5},
 // The screen lens: not in the source. See README (DMG-01, Screen lens).
 lens:{"n": 1.49, "thickness_mm": 1.0, "gap_mm": 1.0, "assumed": true, "note": "Clear \"high-impact plastic\" window in the front shell (Game Boy Modding, No Starch), its frame printed on the underside (assumed). Index of acrylic (PMMA, n 1.49, assumed; polycarbonate would be 1.585 and mirror slightly more). 1.0 mm is an upper estimate: replacement lenses are sold at 1.0 mm (Hand Held Legend) and owners report they sit higher than the stock lens. The 1.0 mm air gap to the LCD is not published (assumed). The measured palette is taken as seen through the lens, so the lens does not dim it again.", "effect": "glare from three parallel surfaces (lens front, lens back, LCD front); the printed frame's shadow falls across the air gap", "scratches": {"used": {"seed": 19890421, "swirl": {"per_cm2": 1.5, "width_um": [2, 5], "depth_um": [0.5, 1.5], "radius_mm": [8, 30], "length_mm": [3, 12]}, "pocket": {"per_cm2": 0.4, "width_um": [8, 30], "depth_um": [1, 4], "length_mm": [2, 18]}, "careless": {"count": 3, "width_um": [30, 80], "depth_um": [3, 8], "length_mm": [10, 35], "radius_mm": [40, 150]}, "digs": {"per_cm2": 3, "radius_um": [5, 20], "depth_um": [1, 4]}, "scuff": {"count": 1, "half_length_mm": [3, 5], "half_width_mm": [1.2, 2.2], "width_um": 1.5, "depth_um": 0.3, "density": 0.25, "spread_deg": 10, "streak_mm": 0.04}, "micro": {"per_cm2": 25, "length_mm": [0.3, 3], "width_um": [3, 10], "depth_um": [0.5, 2]}, "rough_deg": 6}, "assumed": true, "basis": "Wear varies by unit; no DMG lens has been measured. Four kinds of mark: cleaning swirls and pocket scratches (light marring 'only a few microns' wide and deep; polycarbonate micro-scratches about 4.7 um wide and 3-4 um deep), careless-use scratches (fracture-type scratches run from under 25 um to over 1 mm wide; here 30-80 um), surface imperfections ('digs', the optics trade's term for small pits beside 'scratches'; sizes assumed) and one light scuff (a patch of dense micro-grooves; all its values assumed). Counts, lengths and curvatures are assumed. Groove cross-sections are circular segments and digs spherical caps of the width and depth (assumed). Micro-scratches (25 per cm², 0.3-3 mm long, 3-10 um wide) and the walls' roughness (6 degrees) are matched by eye to an owner-supplied photo of a used Game Boy Pocket lens under a small bright light (assumed for the DMG: a similar plastic lens and wear).", "refs": ["An Overview of the Scratch Resistance of Automotive Coatings (Coatings 2012, 2(4), 221; https://www.mdpi.com/2079-6412/2/4/221)", "AZoM, Mar Resistance of Polycarbonate (https://www.azom.com/article.aspx?ArticleID=15370)", "Nanovea, Micro Scratch Depth & Area by Non-Contact Profilometry (https://nanovea.com/micro-scratch-depth-measurement-using-3d-profilometry/)", "MIL-PRF-13830B (optical components: the scratch-dig surface quality terms)"], "effect": "glints where a scratch runs crosswise to the half-way direction between the light and the eye (arcs around the lamp's reflection); the scratches sit on the lens front, gap + thickness above the image, so they shift against it when the view tilts"}, "print": {"strip_mm": [0.3, 0.4], "corner_mm": 3, "ink_reflectance": 0.04, "design": "The frames are the owner's design (a choice, to leave room for the screen), after the DMG-01's lens: black print with 3 mm corners, and on the main screen a bottom-right corner three times as large (9 mm; the real lens has one large corner there, 13.8 mm). On the main screen 10 mm borders left and right and 5 mm top and bottom (half, as on the real lens: about 13.7 and 7 mm), with the power light and a printed POWER label in the left border; on the Info tab's cell screen 4 mm all round and no light (it has no power switch). The real lens is wider, with one large corner (photo, below). Black ink (the colour models; grey DMGs print grey-slate), diffuse reflectance 0.04 (typical black ink, assumed), seen through the lens front (Fresnel). No other text and no stripes, by design.", "strip_basis": "The window is a little larger than the dots: 47.6 x 43.8 mm (+/-0.5 mm, a second-hand measurement, research/dmg-01-notes/panel_construction.md) around the 47 x 43 mm active area leaves an undriven strip of LCD, 0.3 mm at the sides and 0.4 mm top and bottom, resting in the LCD-disabled colour. The photo shows a wider strip on the left, perhaps a replacement or off-centre panel; not modelled.", "photo": {"size_mm": [75, 57], "window_mm": [47.6, 43.8], "window_at_mm": [13.7, 7.2], "round_corner_mm": 13.8, "note": "The real lens, measured from an owner-supplied photo of a grey DMG (2026-11-28), scaled from the window; a glass replacement lens is listed at 75 x 57 mm. Reference only."}, "assumed": true, "frames": {"screen": {"borders_mm": [10, 5, 10, 5], "power_light": true, "bottom_right_corner_mm": 9}, "info": {"borders_mm": [4, 4, 4, 4], "power_light": false}}}},
 // The power light beside the screen: not in the source. See README (DMG-01, Lens print and power light).
 power_led:{"diameter_mm": 3, "circuit": {"battery_V": 6.0, "resistor_ohm": 1000, "zener_V": 3.6, "led": {"part": "Kingbright L-934LID (3 mm high-efficiency red, GaAsP on GaP, diffused, made for low currents)", "forward_V": 2.0, "at_mA": 20, "ideality": 2.0, "dominant_nm": 625, "intensity_mcd_at_2mA": 3}, "fade": {"capacitor_uF": 470, "feed_ohm": 100}}, "assumed": true, "basis": "The DMG's own light (traced by Gekkio, DMG-LCD-06): switched battery rail -> R1 1 kOhm -> D1 3.6 V zener -> red LED -> ground. The zener makes it a battery gauge: it glows only above about 5.4 V. On a real DMG the rail's capacitors are drained by the whole console in about 1.4 ms, so the light snaps off. Here, at the owner's request, the light fades: a design choice built from real parts, not the DMG's circuit. A 470 uF capacitor holds the light's own branch, fed from the rail through 100 Ohm (both standard values): switched on it reaches the light's threshold in about 0.1 s and swells to full over about 0.1 s more, switched off it drains only through the light, over about a second. LED: Kingbright L-934LID, 2.0 V at 20 mA, 3 mcd at 2 mA, 625 nm (datasheet); its voltage at lower currents follows the diode law with ideality 2 (assumed, typical of GaAsP), which gives the dim tail at the end of the fade. Light output taken as proportional to current (assumed; about right at these low currents). Battery 6.0 V (four alkaline AAs, nominal); zener ideal (assumed). Centred in the frame's left border, 14.5 mm below the window's top as on the real lens (owner's photo); 3 mm across. Seen through a round hole in the print: a domed LED whose top sits about 1 mm below the print (assumed), so the hole's rim shades it and the lamp makes a highlight on the dome. Labelled POWER under the light, as in the owner's concept art (the real DMG prints BATTERY there).", "ref": "https://github.com/Gekkio/gb-schematics (DMG-LCD-06); Kingbright L-934LID datasheet (3 mm low-current LEDs)", "below_window_top_mm": 14.5, "label": "POWER", "depth_mm": 1.0},
 // The reflector's grain: not in the source. See README (DMG-01, Reflector grain).
 reflector:{"grain_mm": 0.118, "grain_amplitude": 0.039, "source": "Brick Boy emulator developer (fugudaro/kathoc), measured from close-up images of LCD modules: grains 0.3-0.5 dot, non-directional, amplitude total ±3.9% (Time Extension, Aug 2026, https://www.timeextension.com/news/2026/08/the-most-gorgeous-game-boy-emulation-ive-ever-seen-brick-boy-goes-the-extra-mile-to-copy-the-consoles-nostalgic-display); which unit and photos not stated", "basis": "grain 0.4 dot (0.118 mm at the 0.294 mm pitch from Nintendo's 47 mm / 160 dots); ±3.9% read as the peak of the variation (assumed reading); value noise, a multiplicative reflectance where the light bounces, halfway between entry and exit", "effect": "a fixed paper-like texture, strongest in light areas (multiplicative), averaged out where a screen pixel is wider than the grain"},
 limitations:JSON.parse(read('model.json')).limitations
};
const here=dirname(fileURLToPath(import.meta.url));
writeFileSync(join(here,'..','profiles','dmg-01-stn.json'),JSON.stringify(profile));
console.log('wrote profiles/dmg-01-stn.json',{contrastConditions,bins,temperature:profile.temperature.range_C,shadow:profile.shadow});
