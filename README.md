# LCDs and CRTs

Physically based simulations of real LCDs and CRTs in the browser, built from datasheets, measurements and published research.

Each screen is rebuilt from how the real one formed its image: the drive voltage, the liquid crystal or phosphor, the glass, the reflector, the room light. Colours and behaviour come from data and physics, not from filters or effects. Every number is labelled as measured, derived or assumed, here, in the profile and on the app's Info tab. An estimate is never presented as a measurement.

**Open it:** https://buyingzebra.github.io/lcds-and-crts/ (installable; works offline after the first visit).

## Screens

| Screen | What it is |
|---|---|
| **DMG-01 LCD screen** | The Nintendo DMG-01's reflective STN panel: four shades, slow crystal, reflector shadow, lens and glare. Content arrives as vector shapes in the panel's four drive levels, so edges stay clean at any size. |
| **P39 Phosphor CRT screen** | The IBM 5151 monochrome monitor's long-persistence green phosphor (P39) with a real 350-line raster. |

The DMG-01 LCD screen's Info tab also runs **the original panel**: the same DMG-01 physics on the real 160 × 144 cells with the gaps between them, shown under the default settings and with no controls.

### Principles

- **Accuracy over invention.** Where a choice is between what looks logical and what is accurate to the hardware of its time, the hardware wins, decided by evidence (data, physics, photos and videos of real units).
- **Content is designed beforehand** in the screen's own values. The screen takes it as given: no interpretation, rounding or redrawing. Anything outside the screen's values is refused with a message.
- **Only the device's real controls** change the picture (the DMG-01's contrast wheel and power switch; the 5151's brightness and contrast knobs). The room (lamp brightness, shadow direction, depth and softness, room light, temperature) is under *Surroundings*.
- **Clean at any zoom**, including pinch zoom.

## Content

Both screens show the same vector **test card** (`content/test-card.svg`, made by `tools/vector_test_cards.py`), drawn for the DMG-01's real 47 × 43 mm active area: curves, arcs, rings 0.1–0.8 mm wide, hairlines down to 0.05 mm, both fill rules, a hole, overlaps, 1.2 mm text, and a Siemens star turning once every 12 s so moving edges show each screen's response. Every paint is one of the four drive greys (255, 170, 85, 0). `test-card-off-palette.svg` is the same card with a fifth grey and a gradient: the DMG-01 LCD screen must refuse it, and does.

- The DMG-01 LCD screen draws the shapes directly on the GPU (`vector/`).
- The P39 screen takes a picture, as its TTL video did: the card is painted in its four greys on a canvas (`content/scenes.js paintScene`) and read back as the monitor's four signal levels.
- The cell screen runs a scripted Super Mario Land 2 attract loop (v0.58.3) using original 2BPP graphics, sprite mappings and movement tables from [froggestspirit/marioland2](https://github.com/froggestspirit/marioland2). The level strip now uses the original introductory-level metatile map (v0.58.4); the HUD and scripted camera/collision logic are simplified; each simulated LCD refresh receives a native 160 × 144 drive frame. The Pokémon reference remains in `content/pokemon-battle.js`.

## DMG-01 LCD screen

`panels/dmg-01/` (the panel: data and physics shared by both DMG-01 screens), `screens/dmg-01-lcd/` (the vector screen), `profiles/dmg-01-stn.json`.

The physics comes from [Retro Display Lab](https://github.com/JohnnySun/retro-display-lab) (Apache-2.0, copyright 2026 JohnnySun; see `third_party/retro-display-lab/NOTICE`). `tools/dmg01_profile.mjs` copies the values from a checkout without changing them and records each source file's SHA-256; `tools/dmg01_wheel.mjs` then re-solves the contrast wheel finely with the source's own solver (about 9 minutes).

**How the image forms.** Each point of the panel carries a liquid-crystal director coordinate. Once per DMG frame (59.7275 Hz) it drifts toward the state its drive level holds, by Retro Display Lab's tables from a Frank–Oseen/Ericksen–Leslie reduction of a 1/144-duty passive matrix. Room light crosses the crystal twice (in, off the reflector behind the rear glass, and out), so under angled light a shape shades the area beside it: the reflector shadow, from refraction through the rear glass, not an effect added on top. The eye sees the light averaged across each frame, so moving edges smear and fade.

**Measured and derived**
- **Colours.** BGB's DMG reality samples, photographed under colour-accurate light and corrected with a ColorChecker to true colour and brightness: #759833, #588f51, #3b7560, #2e615a, and #948a04 with the LCD disabled ([BGB](https://bgb.bircd.org/reality/)). The solver decides each crystal state and its brightness; the colour is BGB's measured path at that brightness (lighter than white toward the LCD-disabled colour, darker than black as black dimmed). A colour fit using the solver's own hue was tried in v0.32.0 and withdrawn: it invented lime and navy that no photo of a real DMG shows.
- **Response.** About 150 ms per change in shown brightness at 25 °C, matched to the era's published STN figures (Sharp 1997 and Hitachi 1996: 300 ms rise plus fall; Sharp LM32019T: 190/210 ms). No DMG panel has been timed with instruments; the source's tables alone give about 70–91 ms.
- **Contrast wheel** ×0.85 to ×1.08 drive, solved every 0.01. The range is a rough reading (−11 V and −14 V at the wheel's ends on a faulty unit, −13 V for good contrast on another; the board's negative supply is a nominal −18 V). Turned down, the picture fades to the LCD-disabled colour, as BGB describes the real wheel; turned up, every shade darkens while they stay distinct.
- **Two resting states.** Below ×1.00 some shades can rest relaxed or part-switched; the solver's free energy picks the stable one, and the other fades.
- **Temperature** 10–30 °C (the source's range), Arrhenius viscosity, 3800 K.
- **Sticking.** Under a dark drive, ions charge (about 2 minutes) and release slowly (about 40 minutes), leaving a faint image.
- **Not added, by the source's own physics:** passive-matrix crosstalk (about 0.01 shade on a healthy panel, invisible).

**Assumed, and labelled in the app**
- Temporary resting states fade with τ = 0.3 s (the middle of 0.1–1 s published for metastable twisted textures, US 6,867,836).
- Rear glass 1.1 mm with a 0.18 mm polarizer (the DMG's are unpublished; 1.1 mm is the thickest common small-STN glass). It sets the shadow's size: about 0.3 mm at the default 19° light.
- Screen lens 1.0 mm acrylic (n 1.49), 1.0 mm above the LCD, frame printed underneath. Glare from three surfaces: about 11 % straight on.
- Reflector grain: value noise on a 0.118 mm lattice, ±3.9 % read as the peak, from the Brick Boy developer's photo measurements ([Time Extension, 2026](https://www.timeextension.com/news/2026/08/the-most-gorgeous-game-boy-emulation-ive-ever-seen-brick-boy-goes-the-extra-mile-to-copy-the-consoles-nostalgic-display)).
- Lens condition *Used*: seeded cleaning swirls, pocket and careless-use scratches, digs, micro-scratches and a scuff, sized from published measurements of scratched clear plastics; counts and lengths assumed (matched to a photo of a used Game Boy Pocket lens).
- LCD power: relaxation to the unpowered colour with time constants from the source's clearing and darkening times.

**Art-directed shadows on even lighting (an artistic choice, v0.52.0).** The room light's controls are set for the shadows they cast: *Shadow direction* (where they fall; the lamp sits opposite), *Frame inset* (v0.55.0: how far the image sits below the black frame, 0.5–6 mm, default the 1.0 mm lens gap, assumed; it lengthens the frame's shadow and darkens the room light near the frame, and leaves the pixels' shadows alone; it replaced *Shadow depth*, which tilted the lamp: the lamp now stays at 19°, so each shape's shadow keeps the one length, about 0.28 mm, that the fixed rear glass gives it) and *Shadow softness* (the lamp's size, 0.5–30° since v0.55.0: wider is the room light's job; since v0.54.0 the lamp is a disc of light, as a sun light's Angle in Cycles; each direction across it casts its own sharp shadow through the glass and past the frame, up to 64 directions, as many as the shadows' spread in pixels needs, and their average is the soft shadow: a solid core with a fade on the side away from the light. It replaced a Gaussian blur, which spread the shadow toward the light as well). The lights are laid out as in a 3D program (v0.53.0): the lamp (a sun or distant light) has *Lamp brightness* and the three shadow controls, and the *Room light* (its bounces off walls and ceiling: a world or skydome light) has a brightness only, because it has no shape; so *Shadow softness* is the only softness control. Lamp 65 % plus room light 35 % shows the measured colours. The room light never goes below 10 % (assumed: no real room is black, so no shadow is either; no measured minimum was found). Both appear on the reflective screens only; the CRT makes its own light. The lighting stays even: a real slanted lamp would also dim the screen by the cosine law (95 % at the default 19°, 26 % at 75°); here it does not (`lighting.even`, `optics/room.js slantLight`). Everything else stays physical: every shadow, the reflector's and the frame's, comes from the one lamp ray through the real glass, so they fall the same way, only ever darken, and soften as they lengthen. With `even` off the cosine law returns.

**The frame (presentation, v0.57.0).** Both DMG-01 screens sit in a frame shaped after the DMG-01's printed lens (`optics/lens.js` for its millimetres, `app/lens-mount.js` to place it). The page is there to show off the screen, so the frame is part of the page, not part of the simulation: it is a plain container in the page's dark (`--dark`, the colour of the Info button, the selected buttons and switches), with no edge, highlight or drop shadow (v0.62.1; before, it took the cards' edge, bevel and drop shadow). The screen's lighting, glare and lens scratches belong to the screen only and never touch the frame. One physical link stays: the frame's height above the LCD (*Frame inset*) casts the frame's shadow on the screen, which the screen's renderer draws. The frame is plain page markup: it no longer takes a WebGL canvas of its own. v0.57.0 removed the power light, its POWER label and its circuit, along with the frame's GPU drawing (glare, scratches, studio-lit bevel). The *Power* switch still switches the LCD's drive off and on.

| | Value | Status |
|---|---|---|
| Shape | 3 mm corners; main screen 10 mm borders left and right, 5 mm top and bottom, and a 9 mm bottom-right corner; Info tab the same shape, slimmer so the panel stays large: 7 mm left and right, 4 mm top and bottom, the same 9 mm corner (v0.58.1) | Design choice, after the real lens |
| Look | A flat container filled with `--dark` (the Info button's colour); no edge, highlight or drop shadow (v0.62.1) | Presentation |
| Real lens (reference) | 75 × 57 mm with a 47.6 × 43.8 mm window, 13.7 mm from the left, 7.2 mm from the top, one 13.8 mm corner | Measured from an owner's photo of a real DMG; a glass replacement lens is listed at 75 × 57 mm |
| Undriven strip | One cell of LCD with no electrodes on every side of the dots: 0.294 mm at the sides, 0.299 mm top and bottom (one cell pitch, 47/160 and 43/144 mm; `lens.print.strip_cells` 1, `stripMm` in `optics/lens.js`), a window of 47.59 × 43.60 mm, resting in the LCD-disabled colour; the same on both screens (owner, v0.62.3) | Cell pitch from Nintendo's 47 × 43 mm and 160 × 144 dots (documented). One cell is the owner's choice: the only window measurement (second-hand, 47.6 × 43.8 mm ±0.5 mm) is too rough to give the strip, and one cell fits it (width within 0.01 mm, height within 0.2 mm). Colour: a powered DMG whose lens melted away ([Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Game_boy_damaged_in_the_gulf_war.JPG)) shows the strip yellow (red/green 1.02) beside green white pixels (0.80), as BGB's LCD-off and white colours (1.07, 0.77) |

The screen's glare and scratches use one eye, one light and one set of scratches across the whole lens; only the window shows them now.

**Vector input.** Any SVG in, behaviour and colour out. Every paint must be one of the greys 255, 170, 85 or 0 at full opacity; each is looked up to its drive level, never rounded. Anything else (another grey, a colour, a gradient, partial opacity, text not converted to outlines, `<use>`, clipping, masks, dashes) is refused with the reasons shown. Shapes are drawn on the GPU at up to 4 × 4 points per screen pixel (at most 2 × 2 on phones and tablets, from v0.60.0); every point keeps its own 16-bit crystal state, so a moving edge leaves each point its own history. One ion charge per pixel. Curved fills are exact at every point (v0.61.0): each point near a curve counts the true curve's crossings (Vello's strips along edges, Slug's bands), not a straightened copy; stroke curves are still straightened to within a fifth of a point.

## The original panel (Info tab)

`screens/dmg-01-cells/` and `app/cells.js`. The same DMG-01 panel model (`panels/dmg-01/`), under the same lens and frame as the DMG-01 LCD screen, laid out as the real panel was:

| | Value | Status |
|---|---|---|
| Cells | 160 × 144 on 47 × 43 mm | Manufacturer (Nintendo) |
| Pitch | 0.294 × 0.299 mm | Derived from the above |
| Aperture | 0.875 of the pitch on each axis, gap about 37 µm | Derived from BGB's idealised close-up drawing, via Retro Display Lab; no scaled photo of a real panel found |
| Gaps | Carry no drive, so they show the LCD-disabled colour, on or off | BGB |
| Cell colour | The measured colours are averages over a cell and its gaps; a cell's own colour is the average with the gaps' share taken out | Derived. With gaps this wide the darkest shades' red cannot balance (it would go below zero), so it is held at zero and those areas average slightly lighter than measured: a sign the 0.875 fill may be too small |

It has no controls. It runs under `app/defaults.js`, never under a visitor's settings: moving a control on the DMG-01 LCD screen changes nothing here, while an improved default reaches both screens.

**Not yet researched:** row-by-row scan timing (the whole panel switches each frame at once) and how sharp the cell edges look through the glass and lens.

## P39 Phosphor CRT screen

`screens/crt/` with `profiles/crt-5151-p39.json`, built by `tools/crt_p39.py` (NumPy and SciPy, about 3 minutes).

**How the image forms.** The beam sweeps 370 lines per frame at the MDA's 18.432 kHz, 49.82 Hz, with 350 visible (IBM BIOS 6845 parameters, 16.257 MHz dot clock). Along each line the signal is continuous: no pixels. Video carries 2/3 of the luminance and intensity 1/3, giving four levels. Each line lands with a Gaussian spot, integrated over each display pixel. Each point answers the beam with P39's impulse response, stepped exactly as the beam passes; the eye sees the light averaged over one refresh. Light trapped in the faceplate lands 18 mm and more away as a faint halo. Room light reflects off the phosphor behind the tinted glass and off the etched, curved front.

| Quantity | Value | Source |
|---|---|---|
| Monitor | 11.5 in, 90°, P39, 50 Hz, 350 lines, TTL video + intensity, etched face | Wikipedia (IBM 5151); IBM RT PC manual |
| P39 | Zn₂SiO₄:Mn,As, 525 nm, x 0.205 y 0.715, persistence "long" | Philips T16 data book 1987; Jüstel, *CRT Phosphors* |
| Mn²⁺ decay | exponential, 10 % at 20 ms (P1, same centre and host) | Jankowiak |
| Trap release | bimolecular recombination | Robbins et al. (IBM), J. Electrochem. Soc. 1985 |
| Flicker | ripple ratio 0.370 at 30 Hz | US 4,315,190, table 1 |
| Spot | σ = 77 µm (1300 lines over 201 mm) | Philips M31-336/338/350 |
| Faceplate | ~50 % transmission, n = 1.52 | Philips T16 1987 |
| Etched front | gloss 69, specular 0.014, rms roughness 75 nm | Nuijs & Horikx, *Applied Optics* 33 (1994) 4058 |
| Face curvature | 510 mm radius | Philips M31 data sheet |
| Spot growth | line width ∝ current^0.288 at 45 V cut-off | Philips T16 Fig. 5, traced into `tools/philips-m31-line-width.json` |

**Derived.** The afterglow, g(t) = 1/t₀ / (1 + t/t₀)², with t₀ = 26.9 ms solved from the measured ripple: 10 % at 106 ms, inside JEDEC's "long" class as an independent check. No published P39 decay curve was found; a measured one would replace this model.

**Assumed:** the 5151's tube behaves like the Philips 31 cm 90° tube; faceplate 10 mm; phosphor reflectance 0.5; full-drive luminance 68.5 cd/m²; room 300 lux; spherical face; eye 600 mm away.

**Not modelled:** corner softening, picture bulge, retrace lines, burn-in.

**Controls:** Brightness (a uniform beam, which makes the raster visible) and Contrast (video gain).

## Defaults

`app/defaults.js` is the one place every setting starts from: the room (light 19° from straight on, from 315° so shadows fall down-right, a 15° lamp, lamp 65 % plus room light 35 %, even lighting, 25 °C, reflector shadow on, lens in the box, LCD on) and each device's knob positions. *Reset settings* returns to it. A test checks that every default lies within its control's range and that the cell screen follows these values.

## Code layout

```
index.html, sw.js, manifest.webmanifest   the page and its offline worker
styles/                                  the page's styles, one file per part, in cascade order (tokens.css first: every colour, size, space and effect by name; wide.css last)
tools/palette.mjs                        the page's colours from formulas (OKLCH), with the contrast each text needs; --write updates tokens.css
app/        the app: screens on offer, defaults, controls, Info tab, cell view, lens mount, diagnostics
panels/     each physical panel's data and physics, shared by its screens (dmg-01/)
screens/    each screen's renderer: dmg-01-lcd/, dmg-01-cells/, crt/ (+ contract.js)
optics/     the room: light direction, glare, bezel shadow, lens scratches, the lens print's shape, colour stripes
vector/     SVG in, exact geometry, GPU drawing
gpu/        WebGL2 plumbing and shared GLSL
content/    the test cards and how they are placed
profiles/   each screen's numbers (JSON), built by tools/
tools/      the profile builders (Node and Python)
research/   DMG-01 research notes and report, every value with its source and reliability
tests/      node tests (physics, content, app) and browser checks (GPU = model)
third_party/retro-display-lab/   licence and notice for the DMG-01 data
```

Each screen's JavaScript model is the reference; its GPU shaders are checked against it in a real browser.

**Speed (v0.59.0): work only where the picture can change, with identical pixels.** Each frame used to run every pass over the whole screen, though on the Crystal Clear card only the monitor squares and bolts change. Now:
- *Shapes* are drawn again only inside the boxes of the items that changed (`vector/draw.js` `draw(..., rects)`), and not at all when the scene is the same.
- *Crystal update by tiles* of 8 × 8 pixels (`screens/dmg-01-lcd/shaders.js` `TILE`). After each update every pixel reports whether its output equalled its input, bit for bit, and a small pass (`TILES_FS`) gives each tile a code: **run** the whole update; **ion only**, where every point is driven at one level, nothing but the ion charge changed and the charge is below that level, so it cannot reach the shown light; or **still**, where every value is a fixed point. Tiles are drawn as squares that fold to nothing when not needed (`TILE_VERT`), so skipped pixels are never computed. Any change of setting, a new panel or new content runs every tile again; tiles under changed shapes run again at once; every 600 updates the ion-only tiles run whole once, to find those now still.
- *Light fields* (entry, room-light blur, lamp penumbra) are computed again only in tiles whose shown light changed, grown by how far each pass reaches (the blur's taps, the lamp's entry shifts). Two more light-field targets keep the blur's input and half-way result, so nothing is recomputed from overwritten data.
- *Picture*: not drawn again when the state, the light and every setting it reads are unchanged (the canvas keeps showing it). Out of sight (scrolled away, with half a window's margin) the panel keeps running, and only the light and the picture wait.
On the Crystal Clear card about three quarters of the panel is still from the first frames and a quarter changes only its ion charge; tiles along shape edges keep running while their pixel's one ion charge settles (minutes), as it shifts the light points' shade very slightly. Software GPU, phone density (702 × 1341 px, 3 × 3 points): 1020 → 259 ms per frame of GPU work; 2× density: 517 → 209 ms. `node tests/frame-hashes.mjs` checks every shown frame against an earlier version (see Tests).

## Tests and releases

- `node --test tests/*.test.mjs`: physics, content, defaults, service worker asset list and version. Runs on every push.
- `python tests/test_browser.py` (Playwright, Chrome): every GPU pass against its model, the renderer contract, the cell screen, and an app smoke test. Runs on request in GitHub Actions (or with `[browser]` in a commit message).
- `node tests/frame-hashes.mjs` (Playwright, Node): runs a git revision (default HEAD; `--base origin/main`) and the working tree with the same fake animation clock through a scripted run (light, softness, room light, frame inset, contrast, temperature, power, lens condition, shadow switch, pause, moving content, 60 Hz, 120 Hz and late frames, out of sight and back), and compares a SHA-256 of the shown picture after every frame. `--script long` covers minutes of panel time. Use it for every speed change: it must print IDENTICAL.
- A release bumps the version in `sw.js`, `index.html` and `app/main.js` together (a test checks they match) and lists every shipped file in `sw.js`.

The Info tab's **Copy report** button produces a plain-text diagnostic report (device, graphics card, settings, frame timings) for bug reports.

## History

This project continues the *Vector LCD* experiment in [nl_offline](https://github.com/BuyingZebra/nl_offline) (up to v0.36.0), which also holds earlier screens and their research: a reflective TN panel, the Game Boy Color, P3 amber and Commodore 1084S CRTs and the Vectrex.

## Credits and licence

DMG-01 physics and data: [Retro Display Lab](https://github.com/JohnnySun/retro-display-lab) by JohnnySun, Apache-2.0 (`third_party/retro-display-lab/`). DMG-01 colours: [BGB, "The reality of DMG colors"](https://bgb.bircd.org/reality/). Fonts: DejaVu Sans Mono and Inter (licences in `fonts/`), Mogra (`third_party/mogra/`, SIL Open Font License). Game graphics in `content/mario-attract.js` and `content/pokemon-battle.js` belong to their rights holders (Nintendo, Game Freak); no rights in them are claimed.

Everything else: copyright BuyingZebra, all rights reserved. No permission is given to copy, modify or redistribute it; see `LICENSE`.


v0.58.5: corrected intro ground contact to native row 120 (row 31 of the level), restored the documented Super Mario standing mapping, and reconstructed walk/jump poses using original sprite mapping records. The script includes stationary holds for inspection. HUD remains simplified.


v0.58.6: contained fixed-camera scene with two terrain steps, five blocks, three rotating coins, and a Koopa patrol above Mario. No jumping; native horizontal motion only. Blocks, coins and enemy reconstructed from supplied gameplay screenshots, not verified ROM extractions. Optical renderer unchanged.


v0.58.7: replaces all hand-drawn graphics with original shared graphics banks from [patricksmill/marioland2](https://github.com/patricksmill/marioland2), exact player pointer-table mappings, Koopa mapping records and HUD template. Fixed scene layout preserved. Mario uses grounded walking caps, friction, native displacement and four-frame pose cadence. Koopa patrol is scripted using edge-walker cadence; background coins are static original metatiles, not invented rotation. No optical changes.


v0.58.8: original BG coin variants $48/$49 now placed on grid-aligned, shade-matched 16×16 background cells. No masking, altered pixels or sprite substitution. The source guard checks all 256 background pixels for each coin. HUD countdown uses the ROM's 48-refresh interval (sTimerTickCounter=$30). Enemy patrol endpoints remain scripted; exact Koopa behavior/palette-state timing has not been cross-checked against a running ROM. Physical renderer unchanged.


v0.58.9: extended the original intro map crop to 24 columns (384 native pixels), preserving the left showcase and adding original pipe cap/shaft and raised ground metatiles to the right. Native horizontal directional camera follow adapted from the documented free-scroll path in sml2-rs camera.rs ($0B90/$0BE5, $54A7); custom bounds and scripted input. All scenery and sprites scroll together, HUD is fixed. Original coin variants remain grid-aligned. No LCD changes.


v0.58.10: continuous ground interior and original inside-corner tiles; raised ground abuts pipe. Original alternate intro scenery (columns 57–67) recomposed on right. Both block rows 48 px above local floor, centered native coin metatiles. Original Piranha Plant sprite pair ($42B0/$42C9), 32-tick rise and retraction, 24-tick rest, 4-tick pose toggle, proximity gate from $584E0. Custom scene clipping at pipe lip. LCD unchanged.


v0.58.11: relocate an intact original six-metatile-row small tree between the blocks and pipe, replacing the full bush group. Correct Piranha Plant timing: the ROM $5802B dispatcher updates nonzero actor state on alternating refreshes; the $812E counter $FFF0 advances every other refresh and $5B51A toggles its sprite on every fourth counter step. Native 32-update rise/retract and 24-update rest are retained, now 64/64/48 display refreshes. Waiting-state proximity remains per-refresh. No LCD physics changes.


v0.58.12: original hanging GOAL sign and chain metatiles $58/$59/$5A/$5B from intro level 01 columns 251–252, rows 23–27. Preserve original height (sign visible y64–71), relocate to world x224–255 between the small tree and pipe. Use an alternate original right scenery crop (columns 50–60) with clear shade-0 sky for the intact sign tiles. Static decoration, no goal interaction. Camera, movement and physical renderer unchanged.


v0.58.13: speed only, no visible change. On screens faster than the panel's 59.73 Hz (most 90–144 Hz phones and laptops), the DMG-01 LCD screen skips redrawing the shapes and the light fields on display frames where no DMG frame is due, since nothing they feed changes then. Every frame checked pixel for pixel against v0.58.12 at 120 Hz, including light and shadow changes mid-run; about a third less GPU work per frame at 120 Hz, unchanged at 60 Hz. Added .gitignore; removed a committed Python cache file.


v0.62.4: every screen takes its height from the same scale as its width, in device pixels (`gpu/webgl.js` `fit`). Rounding width and height separately in page pixels could leave up to a page pixel of extra panel at the bottom, which widened the undriven strip there (on an iPhone 15 Pro Max 8 device pixels at the bottom against 4 on the other sides). Now every side is within a device pixel.

v0.63.0: one set of page rules (fonts, sizes, colours, spacing, corners). All reading text (hints, notes, captions, the Info list) is 14 px with one line spacing (1.45); labels use 1.4. Info figures are drawn one figure unit to one page pixel, so their text is the page's 11.7 px labels and 9.7 px notes on every screen (it was 6 to 14 px on a phone). The Info head uses the same title style as the screen cards. Card edges are one shade, inner boxes and buttons a lighter one. The frame's ordinary corners use the page's 14 px card corner; the lens's big corner stays to scale. On phones the version sits under the tag line instead of wrapping onto its own row. Page styling only: no change to the screens' physics or pixels.

v0.63.1: the Reset settings and Copy report buttons take the Info button's treatment: the page's dark with light text, a raised shadow and the same hover colour.

v0.62.3: the undriven strip is exactly one cell on every side, from Nintendo's documented cell size: 0.294 mm at the sides, 0.299 mm top and bottom (was 0.3 mm all round). Invisible difference (0.006 mm); the strip now follows the documented figures, not a typed-in number. The Info tab's frame entry now describes the plain frame (it still described the v0.57 card style).

v0.62.2: the undriven strip round the dots is 0.3 mm on every side (it was 0.3 mm at the sides, 0.4 mm top and bottom, from a window measurement too rough to tell the two apart); the window is 47.6 × 43.6 mm.

v0.62.1: the screen's frame is a plain container in the Info button's dark: its light edge, top highlight and drop shadow on the page are gone. The frame's shadow on the LCD itself (the lens print sitting above the crystal, *Frame inset*) is physics and stays.

v0.62.0: one set of style rules, from formulas. Every colour, text size, letter spacing, corner and space in the page now comes from `styles/tokens.css`, and a test fails if any stylesheet uses another value. Colours: paper in even lightness steps (OKLCH L from 0.98 down by 0.03, one warm hue 82°, colourfulness C = 0.019 − 0.04 (L − 0.75), fitted to the old greys), ink, and the red and orange accents (`tools/palette.mjs`). Every text colour reaches 4.5:1 contrast (WCAG 2), checked by a test: grey notes and links are a little darker (notes were 3.9–4.5:1, links 3.8:1). Text sizes: 14 px × 1.2ⁿ (8.1, 9.7, 11.7, 14, 20.2, 29 px; was 11 sizes). Letter spacing: 3 steps (was 8). Space: a 4 px grid (was 12 values). Corners: 4 sizes and a pill (was 10); a shape inside another takes the outer corner minus the gap. One keyboard focus ring for every control. Every slider labels its two ends. On narrow phones the version wraps to its own line instead of being cut off. The Info text on curves now matches v0.61.0. No change to the screens.

v0.61.1: structure only, no visible change: the page's styles moved out of `index.html` into `styles/` (tokens, base, header, segmented, card, screen, controls, info, wide), loaded in the same order. Checked identical in screenshots on phone and laptop (only the live screen and frame counter differ).

v0.61.0: curved fills exact. Until now curves were straightened to within a fifth of a crystal point before filling; now every point within a thin strip along a curve tests the true curve (a ray's crossings, the outline cut into pieces that only rise or fall, bisection to float precision; bands per shape so a point tests only nearby pieces). Elsewhere the stencil fill is unchanged, and straight outlines give the same pixels as before. Owner-approved visible change: on the Crystal Clear card 2.4% of pixels change, 0.004% by more than 8 of 255 codes (largest 17), all on curved edges; per-frame cost unchanged within noise, a full redraw (load, resize, zoom) about 3× slower on a software GPU (80 → 250 ms), not yet measured on real phones. Check: tests/gpu-checks.mjs vectorExact, every point of 177 curved fills equals geometry.js windingAt.

v0.60.0: phones and tablets (touch as the main pointer) draw at most 2 × 2 points per pixel instead of 3 × 3 or 4 × 4. Owner-approved visible change: about 2.3× less crystal work; compared with 3 × 3, 13% of pixels change, 0.16% by more than 8 of 255 codes (largest 17), all along shape edges. Laptops and desktops unchanged (checked frame-identical). The report shows `pointsCap`.

v0.59.0: speed only, no visible change: less GPU work, so less heat. The DMG-01 LCD screen now works only where the picture can change: shapes redrawn only where an item changed; the crystal update, room-light blur and lamp shadow run by 8 × 8-pixel tiles, only on tiles whose state is not yet bit-for-bit settled or whose light changed; the picture is not redrawn when nothing it reads changed; out of sight the light and picture wait while the panel runs on. About 4× less GPU work per frame at phone density on a software GPU (1020 → 259 ms), 2.5× at 2×. Checked frame by frame against v0.58.13: identical on 365 frames of the default script and 1340 frames of a long run (tests/frame-hashes.mjs, new). The diagnostic report now shows how many tiles run, update ions only, or rest. Proven identical on a software GPU only.


v0.64.0: Screen density test menu (Simulation group), for measuring heat by hand; Full, the default, is unchanged (140 frames checked identical to v0.63.1). 381: the DMG-01 LCD panel is drawn 381 pixels wide on every device and enlarged or reduced to fit (the owner's alternative; ?lcd=fixed opens with it). 24″ soft and 24″ sharp: the panel is drawn at 91.79 pixels per inch, a 24-inch 1080p monitor's density, on any device, enlarged smoothly or as square pixels; it needs a one-time bank-card calibration (ISO/IEC 7810 ID-1, 85.60 × 53.98 mm), kept on that device until its display changes. No automatic fallback. Emulated iPhone on a software GPU, GPU work per frame: Full 155 ms, 381 61 ms, 24″ 11–13 ms. Copy report shows the mode, the calibration and the pixels per inch shown. The renderer may now draw below one pixel per page pixel when a mode asks for it.
