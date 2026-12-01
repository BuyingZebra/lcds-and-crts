/* The DMG-01 panel, as the app presents it: what every DMG-01 screen shares.
 * No logic: the device's one picture control, the notes, and where every
 * number about the panel comes from. Each screen adds how its picture is
 * laid out (screens/dmg-01-lcd/definition.js). */

import {shadowKernel} from '../../optics/room.js';
import {lensReflectance, powerTauS} from './model.js';
import {figures} from './figures.js';

/** The panel's part of a ScreenDefinition (app/screens.js). */
export const panel = Object.freeze({
 prepare() {},

 /** Figures for the Info tab, drawn from the profile and the model (figures.js). */
 figures,


 // ---- On the device --------------------------------------------------------

 device: P => [{
  key: 'contrast', label: 'Contrast wheel', min: P.contrast.min, max: P.contrast.max, step: .01, initial: P.contrast.value,
  format: v => '×' + v.toFixed(2) + ' drive',
  apply: (renderer, v) => renderer.setContrast(v)
 }],
 deviceNote: () => 'The DMG-01\'s only picture control: its contrast wheel sets the LCD drive voltage.',


 // ---- Surroundings ---------------------------------------------------------

 /** A reflective panel shows only the room's own light: a brighter or dimmer
  * room changes nothing your adapting eye sees, so there is no room control. */
 roomLight: () => null,
 roomNote: '',

 temperatureRange: P => P.temperature.range_C,
 temperatureNote: 'Cold crystal is slower and smears more; warm crystal is faster. Valid 10–30 °C, the range of the source model.',
 /** An inspection switch for the reflector shadow (not a property of the device or the room). */
 shadowSwitch: true,
 /** The Frame inset setting: the frame's height above the LCD (renderer.setInset). */
 frameInset: P => ({min: .5, max: 6, initial: P.lens?.gap_mm ?? 1}),
 conditionSwitch: true,           // the lens: in the box, or used (scratches)
 powerSwitch: true,               // the power switch: the LCD loses its drive and the power light goes out
 lightNote: 'Light at an angle crosses the crystal at one point on the way in and another on the way out, so each shape casts a shadow away from the light. '
  + 'The frame casts a shadow across the gap under the lens the same way. Two lights, as in a 3D program: the lamp casts the shadows '
  + 'from a fixed angle, so each shape\'s shadow keeps the one length the glass gives it; set its direction and size here, and the frame\'s shadow with Frame inset '
  + '(how far the image sits below the frame). Every shadow still comes from the lamp through the real glass, '
  + 'and the room light fills them from everywhere at once, so no shadow is ever black. '
  + 'The lighting stays even: a real slanted lamp would also dim the screen (an artistic choice, not physics).',


 // ---- Info tab -----------------------------------------------------------------

 driveNote: () => 'Four shades on one STN panel. Moving edges smear and fade as the crystal catches up, like the original screen. '
  + 'The contrast wheel changes the drive voltage.',

 facts(P, renderer) {
  const R = P.retention, A = P.attribution, G = P.sources.geometry, i = renderer.info();
  const hex = rgb => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('');
  const k = shadowKernel(P, renderer.lighting), offset = Math.hypot(k.mean.x, k.mean.y);
  return [
   ['Model', P.name],
   ['Data', 'Retro Display Lab (' + A.license + ', ' + A.copyright + '); every value used as published except the response speed (below)'],
   ['Palette (measured)', 'BGB DMG reality samples (colour-accurate light, ColorChecker-corrected to true colour and brightness, whole pixels with their gaps): '
    + P.palette.srgb8.shades.map(hex).join(', ') + '; LCD disabled ' + hex(P.palette.srgb8.disabled)],
   ['Colours', 'the solver decides each dot\'s crystal state and how bright it is; the colour is BGB\'s measured path at that brightness: '
    + 'lighter than white tends to the LCD-disabled colour and stops there, darker than black is black dimmed (BGB\'s description of the real wheel). '
    + 'The solver\'s own hue is not used: fitted to BGB\'s five colours it invents lime and navy that no photo of a real DMG shows'],
   ['Drive', '1/' + P.panel.dots[1] + ' duty passive matrix, ' + P.panel.refresh_hz + ' Hz frames; rms reconstruction (' + P.drive.nonselect_rms_V + ' V nonselect, nominal)'],
   ['Response (matched to the era)', 'STN director drift per frame from a Frank–Oseen/Ericksen–Leslie reduction, slowed ×'
    + (1 / P.temperature.response_scale).toFixed(2) + ' to about ' + P.sources.response.target_ms + ' ms per change (10–90%, 25 °C), '
    + 'the published STN figures of the time (Sharp and Hitachi: 300 ms rise plus fall; Sharp LM32019T: 190/210 ms). '
    + 'No DMG panel has been measured; the source alone gives about 91 ms'],
   ['Contrast wheel', '×' + P.contrast.min.toFixed(2) + ' to ×' + P.contrast.max.toFixed(2) + ' drive, from a rough reading at the ends of a real '
    + 'DMG wheel (−11 V and −14 V on a faulty unit with a needle meter, against −13 V for good contrast on another): the best available. Solved every 0.01 with the source\'s own solver '
    + '(tools/dmg01_wheel.mjs; the source tabulates 0.88, 1.00 and 1.08): the picture fades in from ×0.92 to ×1.00, and turning it up darkens '
    + 'every shade while they stay distinct; turned down, every shade settles to the unpowered colour, as BGB describes'],
   ['Two resting states (fade assumed)', 'below the normal drive some shades can rest relaxed or part-switched; the solver\'s free energy says which is stable. '
    + 'Turn the wheel down and dark areas first rest part-switched (lighter, yellower: a ghost), then give way point by point as the stable state spreads '
    + 'from defects, in about ' + Math.round(P.stn.metastable.tau_s * 1000) + ' ms (assumed: the middle of the 0.1–1 s published for metastable twisted textures). '
    + 'The solver alone, one column of crystal, would keep the ghost forever; BGB and videos of real DMGs show none lasting'],
   ['Temperature', P.temperature.range_C.join('–') + ' °C; viscosity activation ' + P.temperature.activation_K + ' K'],
   ['Sticking', 'ions charge under dark drive (~' + Math.round(1 / (R.charge_per_frame * P.panel.refresh_hz)) + ' s) and release slowly (~'
    + Math.round(1 / (R.release_per_frame * P.panel.refresh_hz) / 60) + ' min), leaving a faint image'
    + (i.retention ? '' : ' (off: needs 32-bit float targets)')],
   ['Reflector shadow', 'light crosses the crystal twice, entering ' + (offset * 1000).toFixed(0) + ' µm from where it leaves at this light angle '
    + '(refraction through ' + G.glass_mm + ' mm glass and a ' + G.rear_polarizer_mm + ' mm polarizer, assumed). The lamp is a disc of light (as a sun light\'s angle in Cycles): each direction across it casts its own sharp shadow through the glass and past the frame, '
    + 'and their average is the soft shadow, a solid core with a fade on the side away from the light' + (renderer.info().lampSamples ? ' (' + renderer.info().lampSamples + ' directions at this size)' : '') + '; '
    + 'each pass carries the square root of the measured colour'],
   ['LCD power (relaxation assumed)', 'switched off, the panel has no drive and relaxes to its unpowered rest, the measured disabled colour ('
    + hex(P.palette.srgb8.disabled) + '), with a time constant of about ' + Math.round(powerTauS(P, renderer.temperature, false) * 1000) + ' ms at this temperature; switched on, it returns in about '
    + Math.round(powerTauS(P, renderer.temperature, true) * 1000) + ' ms. Both are the source\'s clearing and darkening times at the era\'s response speed; '
    + 'no relaxation of an unpowered DMG has been published'],
   ['Not used', 'row/column crosstalk (about 0.01 shade on a healthy panel in the source\'s own model: invisible); '
    + 'the source\'s shadow strength and offset, which it fitted to an idealized drawing'],
   ['Reflector grain (measured from photos)', 'a fixed paper-like texture in the reflector: grains about ' + Math.round(P.reflector.grain_mm * 1000) + ' µm (0.3–0.5 dot), ±'
    + (P.reflector.grain_amplitude * 100).toFixed(1) + '% (Brick Boy\'s developer, from close-up photos of LCD modules; ± read as the peak, assumed). '
    + 'It shows in light areas only, and fades where a screen pixel is wider than a grain'],
   ['Lens condition', renderer.condition === 'used'
    ? 'Used: cleaning swirls (2–5 µm wide), pocket scratches (8–30 µm), three careless scratches (30–80 µm), dense micro-scratches (matched to a photo of a used lens), surface imperfections (tiny dimples) and one light scuff, '
     + 'on the lens front. Sizes from published measurements of scratched clear plastics; numbers, lengths and the scuff assumed (no DMG lens has been measured; wear differs on every unit). '
     + 'A scratch glints where it runs across the line between the lamp and your eye (rough walls widen it); a dimple sparkles from any direction; the scuff glows when its direction lines up. '
     + 'A hard light (Shadow softness) makes them glint brightly; a shaded lamp hides most'
    : 'In the box: the lens as it left the factory. Switch to Used (Surroundings) for typical wear: scratches that catch the lamp'],
   ['Screen lens (assumed)', P.lens.thickness_mm + ' mm (an upper estimate) "high-impact plastic" (n = ' + P.lens.n + ', acrylic assumed) ' + P.lens.gap_mm + ' mm above the LCD, its frame printed on the underside. '
    + 'The room light mirrors off the lens front, the lens back and the LCD (n = ' + P.oblique.front_index + '): ' + Math.round(100 * lensReflectance(P, Math.cos(renderer.lighting.angleDeg * Math.PI / 180)) * 10) / 10
    + '% at this light angle, against ' + Math.round(100 * lensReflectance({...P, lens: null}, Math.cos(renderer.lighting.angleDeg * Math.PI / 180)) * 10) / 10 + '% for the bare LCD'],
   ['Printed frame', 'shades the edges facing the light across the ' + (+renderer.bezelLipMm).toFixed(1) + ' mm gap (Frame inset; the lens gap, 1.0 mm by default, is assumed: the DMG\'s is unpublished); front glass ' + G.glass_mm + ' mm, the thickest common small-STN glass (0.4–1.1 mm; DMG value not published)'],
   ['Room light (physics, two values assumed, one artistic choice)', 'a lamp plus its diffuse bounces off the room, from every direction at once. '
    + 'The lamp casts the shadows; its direction, tilt and size are set for the shadows they cast (art-directed), and it lights the screen evenly at '
    + Math.round(100 * (renderer.lighting.exposure ?? 1) * (1 - (renderer.lighting.diffuse ?? 0))) + '%, the room light at '
    + Math.round(100 * (renderer.lighting.exposure ?? 1) * (renderer.lighting.diffuse ?? 0)) + '% (never below 10%, assumed: no real room is black)'
    + (renderer.lighting.even ? ' (artistic: a real lamp dims with its tilt by the cosine law, ' + Math.round(100 * Math.cos(renderer.lighting.angleDeg * Math.PI / 180)) + '% at this tilt)' : ', dimmed with its tilt (cosine law)')
    + '. The bounces light the inside of every shadow, and the frame hides part of their sky near its edge '
    + '(exact form factor through the window: half at the edge, a quarter in a corner). Assumed: the bounces\' share (default 35%, a room lit by one lamp is typically 30–50%), '
    + 'and that the measured colours were lit straight on. Approximated: the bounces\' spread through the glass as a Gaussian, and the glass under the frame as an equivalent height of air'],
   ...(P.lens.print ? [['Lens print (a design choice, after the real lens)', 'black print fitted around the panel, '
    + P.lens.print.corner_mm + ' mm corners: on the main screen ' + P.lens.print.frames.screen.borders_mm[0] + ' mm borders left and right and '
    + P.lens.print.frames.screen.borders_mm[1] + ' mm top and bottom, a ' + (P.lens.print.frames.screen.bottom_right_corner_mm ?? P.lens.print.corner_mm)
    + ' mm bottom-right corner (the real lens has one large corner there), and the power light; here four equal corners and ' + P.lens.print.frames.info.borders_mm[0] + ' mm all round. '
    + 'The real lens is wider (' + P.lens.print.photo.size_mm.join(' × ') + ' mm with a ' + P.lens.print.photo.window_mm.join(' × ')
    + ' mm window, measured from a photo). The window is a little larger than the dots, so a thin strip of LCD '
    + 'with no electrodes (' + P.lens.print.strip_mm.join(' × ') + ' mm) shows around them in the LCD-disabled colour, darker where the frame shades it']] : []),
   ...(P.power_led ? [['Power light (the DMG\'s circuit, with a fade added from real parts)', 'battery rail → ' + P.power_led.circuit.resistor_ohm / 1000 + ' kΩ → '
    + P.power_led.circuit.zener_V + ' V zener → red LED, traced by Gekkio (DMG-LCD-06): it glows only above about '
    + (P.power_led.circuit.zener_V + P.power_led.circuit.led.forward_V * .9).toFixed(1) + ' V, so on a real DMG it dims as the batteries run down. '
    + 'A real DMG\'s light snaps off: the console drains the rail\'s capacitors in about 1.4 ms. Here a ' + P.power_led.circuit.fade.capacitor_uF + ' µF capacitor fed through '
    + P.power_led.circuit.fade.feed_ohm + ' Ω holds the light\'s branch, so it swells on in about 0.2 s and fades out over about a second (a design choice built from real parts, not the DMG\'s circuit). '
    + 'LED: ' + P.power_led.circuit.led.part + ', ' + P.power_led.circuit.led.forward_V + ' V at ' + P.power_led.circuit.led.at_mA + ' mA, '
    + P.power_led.circuit.led.dominant_nm + ' nm (datasheet); its voltage at low current follows the diode law (ideality ' + P.power_led.circuit.led.ideality + ', assumed), giving the dim tail. '
    + 'It sits ' + P.power_led.depth_mm + ' mm below the print in its hole (assumed)']] : []),
   ['Limits', P.limitations[0]]
  ];
 }
});
