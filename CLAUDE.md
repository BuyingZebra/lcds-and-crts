# LCDs and CRTs: notes for Claude

GitHub Pages site (`BuyingZebra/lcds-and-crts`, served from `main`): https://buyingzebra.github.io/lcds-and-crts/

Physically based simulations of real screens, moving toward a professional product. `README.md` is the detailed reference: every screen's physics, sources, assumptions and the file layout. Read the relevant section before changing a screen.

## Screens (labels exactly as the owner set them)

- **DMG-01 LCD screen**: the DMG-01 panel fed vector shapes (`screens/dmg-01-lcd/`). Current focus.
- **P39 Phosphor CRT screen**: the IBM 5151 with P39 (`screens/crt/`, profile `crt-5151-p39`). Gets the same attention once the DMG-01 work is done.
- **The original panel** on the DMG-01 Info tab (`screens/dmg-01-cells/`, `app/cells.js`): the same panel physics on the real 160 × 144 cells, to show visitors the authentic cell screen and our understanding. Not a side-by-side comparison. No controls; it runs under `app/defaults.js` only. Content: a blinking square until the owner hand-draws authentic art for the cells.

## Structure the owner chose

- **Shared:** each panel's data and physics (`panels/dmg-01/`: drive voltages, colours, response, temperature, wheel, resting states, sticking, power) and the room/optics (`optics/`, `gpu/glsl.js`). Behaviour, colours and voltage must stay consistent between the DMG-01 screens.
- **Separate:** renderers. No screen imports another screen; a screen imports only its panel and the shared layers.
- **Defaults:** `app/defaults.js` is the one source. The vector screen's controls start from it and Reset returns to it; a visitor's changes stay in their session and never reach the cell screen. An improved default reaches both screens on the next release.
- **Frame (v0.40):** both DMG-01 screens sit under a printed lens (`optics/lens.js`, `app/lens-mount.js`) fitted around each panel, with **no case** around it. The vector screen keeps its **original 48 × 92 mm panel and test card** (owner's choice); the cell screen has the real 47 × 43 mm dots. Frame styles in `profile.lens.print.frames`: **screen** 7 mm left/right, 4 mm top/bottom, power light + printed **POWER** label (owner's concept art); **info** 4 mm all round, no light. **Four equal 3 mm corners** (owner: same size on every corner; not matched to the page's boxes). Black print, no stripes or trademarks; the real lens (75 × 57 mm, photo) is kept as reference. The frame canvas lies over the screen's canvas (clear in the window) and uses **premultiplied alpha** (straight alpha gave a light line at soft edges in Safari). A dark outline behind the screen's canvas hides the sub-pixel gap at the window edge. An undriven strip of LCD (0.3/0.4 mm) surrounds the dots inside the window; the dark band along an edge under a hard lamp is the frame's shadow (physics).
- **Lighting (v0.52.0):** art-directed shadows on even lighting, the owner's choice. Controls laid out as in a 3D program (v0.53.0, owner: match 3D programs, one softness control): the lamp has Lamp brightness, Shadow direction, Shadow softness (0.5–30°, v0.55.0); its angle is fixed at 19° (owner, v0.55.0: the pixels' shadow length must never change; it comes from the fixed rear glass); Frame inset (0.5–6 mm, the frame's height above the LCD, default the assumed 1.0 mm lens gap) sets the frame's shadow, the owner's artistic control; the Room light (world/skydome) has brightness only, 10–100% (never black). Lamp and room light are reflective screens only. The lamp no longer dims with tilt (`lighting.even`); shadows stay physical (one lamp ray through the real glass). Labelled as artistic in the Info tab and README. Soft shadows (v0.54.0): the lamp is sampled as a disc like Cycles (`optics/room.js lampSamples`, `gpu/glsl.js PENUMBRA_FS`, both DMG-01 screens): solid core plus fade; the old Gaussian blur is used only for the room light's spread. On a reflective LCD every shape also shows a lighter rim on its side facing the light (light that entered beside it crosses it once): physics, and it softens with the lamp too.
- **Presentation layer (v0.56.0):** the lens print is presentation, not physics: fixed exposure (Lamp brightness and Room light change only the screen), a 0.35 mm studio-lit bevel round the window and outer edge (`optics/lens.js`), the power light's depth in its hole follows Frame inset. The screen is the physically based subject; the LED a little.
- **Power light:** follows the Power switch through Gekkio's traced circuit (rail → 1 kΩ → 3.6 V zener → LED). Physics says it goes out in about 1.4 ms (the console drains the capacitors), so it snaps off. The owner asked for a capacitor fade; told them the circuit gives none and offered an artistic, labelled fade as an option (undecided).
- **Content:** the vector test card on both screens. No Tetris (or other game content) until a clean implementation is engineered. No third-party game art or trademarks (Retro Display Lab's Tetris screenshots are not licensed for use).
- **Cell-only behaviour** (aperture, gaps, scan timing) is researched from Retro Display Lab (`reference/aperture-geometry.mjs`, `scanout-timing.mjs`, `ionic-retention.mjs`, `docs/research/dmg-01.md`), with assumed values labelled where nothing is published.

## Working with the owner

- Explain things plainly, without jargon. Analogies help.
- They have no display hardware to measure. Research (datasheets, restoration forums, Japanese and Chinese repair blogs, period press) stands in for measurement.
- **Accuracy over invention.** When a choice is "logical or accurate to the hardware of its time", pick accuracy, decided by evidence (data, physics, photos and videos of real units), not by what earlier notes kept. Label every assumed value as assumed, in the profile, the Info tab and the README. Never present an estimate as a measurement.
- Viewing-angle effects are an artistic option, not a requirement.
- Be honest when an effect turns out negligible or wrong, and correct earlier claims.
- **Flag risks before shipping, not after.** Before a visible change goes live, tell the owner what it will look like at each setting and which parts are physics, measured, fitted or assumed.
- They review on a phone and on a laptop (AMD Radeon). The Info tab's **Copy report** button produces the diagnostic report they paste back.
- **Push to `main` by default** (the owner's standing instruction, 2026-11-28): every finished change goes live on `main` so they can review it on the site. They will say when a change should wait; then use a branch. Push checkpoints during long work.

## Next: the three.js frame (agreed 2026-11-30, not started)

The screen feels right; the frame around it (black print, power light, lens reflections, imperfections, bevels, depth) feels fake next to a photo of a real DMG. The owner wants the screen to look "plucked from the Game Boy". Plan, agreed with the owner:

- **Branch `threejs-frame`**, a leap of faith: `main` and the live site stay untouched until the owner approves. Preview a branch with a local server (`python -m http.server` in the repo, then http://localhost:8000/).
- **Three.js for the presentation only**: the lens print, a thick clear lens slab with rounded, bevelled edges, the well the LCD sits in (depth = Frame inset), the power light as a real dome with a glow. Built in code from our millimetres (`optics/lens.js lensGeometry`). The owner has no Blender skills: everything in code.
- **The screen engine stays as it is** (its own canvas and WebGL2 context, all the physics). Suggested integration: a three.js canvas replaces the 2D frame canvas (`createLensFrame` in `optics/lens.js`, used by `app/lens-mount.js`) with the same interface (resize, setLighting, setViewing, setLight, setCondition, setInset, frame, dispose), laid over the screen with premultiplied alpha. Over the window, the lens draws only its reflection (alpha 0, so it adds on top of the screen): smudges and haze then sit over the LCD as on a real lens.
- **Fixed straight-on camera.** No tilt, no gyro (owner: not wanted). Perspective, with the print's plane exactly filling the canvas so the window lines up with the screen's canvas.
- **Materials do the heavy lifting**: MeshPhysicalMaterial (clear coat, roughness maps), an environment for reflections (RoomEnvironment or a custom softbox scene so the lens shows a soft gradient like the photo), procedural smudge/haze/scratch maps (the scratch set in `optics/scratches.js` exists for the Used condition), the LED's glow.
- **Keep the v0.56 rules**: the print keeps one exposure (only the screen and the LED's dome answer Lamp brightness and Room light; the LED's own glow does not). No trademarks or logos (no "Nintendo", "GAME BOY", "DOT MATRIX" stripes, no Tetris): our own markings only.
- **Then the stretch goal**: gkjohnson's three-gpu-pathtracer, rendering the static frame once at Cycles-like quality in the browser (the view never moves), keeping the result.
- **Test on the owner's real GPU** (laptop, AMD Radeon; and their phone). Show before/after screenshots; flag what is physics, assumed or artistic before merging to `main`.

## Releases

Version continues from nl_offline's Vector LCD (v0.36.0): this project starts at **v0.37.0**. Bump `sw.js`, `index.html` and `app/main.js` together and list every shipped file in `sw.js` (tests check both). Licence: none yet (all rights reserved); Retro Display Lab's Apache-2.0 licence and NOTICE ship with its data in `third_party/`.

## Tests

- `node --test tests/*.test.mjs` (every push, GitHub Actions).
- `python tests/test_browser.py` (Playwright; GPU = model checks and an app smoke test; on request in Actions or with `[browser]` in a commit message). Checks that compare flat colours turn grain off and keep the lens glare off the measured patch.

## Open items

0. Decide: power light accurate (snaps off) or an artistic fade (labelled). Grey-slate print (grey DMG) as an option to black.
1. Cell screen research: row-by-row scan timing (include only if visible), cell edge sharpness through glass and lens, and the aperture fill (0.875 is from an idealised drawing; the darkest shades' red cannot balance at that fill, which hints it is too small).
2. Hand-made authentic art for the cell screen (owner).
3. Identify how the DMG-01 LCD screen differs from the original cell panel.
4. P39 full treatment, including removing CRT code only the colour tube needed.
5. A clean content implementation for Tetris or other screens.
6. Licence decision.

## History

nl_offline (https://github.com/BuyingZebra/nl_offline) is the old workbench and archive: NOMAD Tetris, the Vector LCD up to v0.36.0, and the retired screens (TN, picture-input DMG-01, Game Boy Color, P3, Commodore 1084S, Vectrex) with their tools and research. Do not change it unless the owner asks.
