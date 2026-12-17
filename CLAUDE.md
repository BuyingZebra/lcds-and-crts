# LCDs and CRTs: notes for Claude

GitHub Pages site (`BuyingZebra/lcds-and-crts`, served from `main`): https://buyingzebra.github.io/lcds-and-crts/

Physically based simulations of real screens, moving toward a professional product. `README.md` is the detailed reference: every screen's physics, sources, assumptions and the file layout. Read the relevant section before changing a screen.

## Screens (labels exactly as the owner set them)

- **DMG-01 LCD screen**: the DMG-01 panel fed vector shapes (`screens/dmg-01-lcd/`). Current focus.
- **P39 Phosphor CRT screen**: the IBM 5151 with P39 (`screens/crt/`, profile `crt-5151-p39`). Gets the same attention once the DMG-01 work is done.
- **The original panel** on the DMG-01 Info tab (`screens/dmg-01-cells/`, `app/cells.js`): the same panel physics on the real 160 × 144 cells, to show visitors the authentic cell screen and our understanding. Not a side-by-side comparison. No controls; it runs under `app/defaults.js` only. Content: a scripted Super Mario Land 2 attract loop in `content/mario-attract.js` (v0.58.3), with original tiles, sprite mappings and motion tables. v0.58.4 uses a decoded crop of the original introductory level map rather than an invented strip. The Pokémon frame remains available in `content/pokemon-battle.js`. Each simulated LCD refresh receives its own source frame; the physical passes remain unchanged.

## Structure the owner chose

- **Shared:** each panel's data and physics (`panels/dmg-01/`: drive voltages, colours, response, temperature, wheel, resting states, sticking, power) and the room/optics (`optics/`, `gpu/glsl.js`). Behaviour, colours and voltage must stay consistent between the DMG-01 screens.
- **Separate:** renderers. No screen imports another screen; a screen imports only its panel and the shared layers.
- **Defaults:** `app/defaults.js` is the one source. The vector screen's controls start from it and Reset returns to it; a visitor's changes stay in their session and never reach the cell screen. An improved default reaches both screens on the next release.
- **Frame (v0.57.0): presentation, part of the page.** The site's sole purpose is to showcase the screen renderer; the screen is the masterpiece, the frame only has to unify the page's look (owner, 2026-12-03: too much time went into the frame). The frame is the holder element itself (`app/lens-mount.js`, CSS `.lens-mount` in `styles/screen.css`): a plain container filled with the page's `--dark`, the Info button's colour, with no edge, highlight or drop shadow (owner, v0.62.1: the frame is a visual reference to the physical screen, but a container on the page). Shape from `optics/lens.js lensGeometry` (profile `lens.print.frames`): **screen** 10 mm left/right, 5 mm top/bottom, 3 mm corners and a 9 mm bottom-right corner; **info** the same shape, slimmer so the panel stays large (v0.58.1): 7 mm left/right, 4 mm top/bottom, 3 mm corners and the 9 mm bottom-right corner. The vector screen keeps its 48 × 92 mm panel and test card; the cell screen has the real 47 × 43 mm dots. **Screen effects are for the screen only**: lamp, room light, glare and scratches never touch the frame. The frame's shadow on the screen (Frame inset) is the screen renderer's and must be kept. Do not go back to physical frame rendering (GPU print, lens glare on the frame, three.js) unless the owner asks.
- **Lighting (v0.52.0):** art-directed shadows on even lighting, the owner's choice. Controls laid out as in a 3D program (v0.53.0, owner: match 3D programs, one softness control): the lamp has Lamp brightness, Shadow direction, Shadow softness (0.5–30°, v0.55.0); its angle is fixed at 19° (owner, v0.55.0: the pixels' shadow length must never change; it comes from the fixed rear glass); Frame inset (0.5–6 mm, the frame's height above the LCD, default the assumed 1.0 mm lens gap) sets the frame's shadow on the screen, the owner's artistic control; the Room light (world/skydome) has brightness only, 10–100% (never black). Lamp and room light are reflective screens only. The lamp no longer dims with tilt (`lighting.even`); shadows stay physical (one lamp ray through the real glass). Labelled as artistic in the Info tab and README. Soft shadows (v0.54.0): the lamp is sampled as a disc like Cycles (`optics/room.js lampSamples`, `gpu/glsl.js PENUMBRA_FS`, both DMG-01 screens): solid core plus fade; the old Gaussian blur is used only for the room light's spread. On a reflective LCD every shape also shows a lighter rim on its side facing the light (light that entered beside it crosses it once): physics, and it softens with the lamp too.
- **Page shell (v0.58.0, owner: look more professional):** no Demo/Info tab bar. The LCD / CRT switch stays at the top. A black **i** button in the screen card's corner (`#infoButton`, where the LCD/CRT icon was) opens Info in place of the demo; a black **✕** in the same corner of Info (`#infoClose`) returns. Info has its own address (`#info`), so Back closes it and links can open it (`app/view.js`).
- **Controls (v0.58.0):** each control has one short, plain line under it saying what it does (`hint` on device controls in the definitions; the light's hints in `app/controls.js`; `temperatureNote`, `roomNote` and `lightNote` are one line each, tests cap them at 70 characters). Long explanations belong in Info's facts (the DMG's lighting story is the fact *How the light works*), never under the controls.
- **Power light: removed (v0.57.0, owner).** No LED, no POWER label, no circuit. The Power switch still switches the LCD's drive.
- **Content:** the main screen shows only the Crystal Clear card (`app/defaults.js DEFAULTS.content`), with no content picker (v0.58.0). The vector Test card is **archived**, not deleted (owner: useful later): `content/test-card.svg` still loads, for the tests and from the console (`lcdsAndCrts.showContent('card')`). No Tetris (or other game content) until a clean implementation is engineered. No third-party game art or trademarks (Retro Display Lab's Tetris screenshots are not licensed for use).
- **Cell-only behaviour** (aperture, gaps, scan timing) is researched from Retro Display Lab (`reference/aperture-geometry.mjs`, `scanout-timing.mjs`, `ionic-retention.mjs`, `docs/research/dmg-01.md`), with assumed values labelled where nothing is published.

## Working with the owner

- Explain things plainly, without jargon. Analogies help.
- They have no display hardware to measure. Research (datasheets, restoration forums, Japanese and Chinese repair blogs, period press) stands in for measurement.
- **Accuracy over invention.** When a choice is "logical or accurate to the hardware of its time", pick accuracy, decided by evidence (data, physics, photos and videos of real units), not by what earlier notes kept. Label every assumed value as assumed, in the profile, the Info tab and the README. Never present an estimate as a measurement.
- Viewing-angle effects are an artistic option, not a requirement.
- Be honest when an effect turns out negligible or wrong, and correct earlier claims.
- **Flag risks before shipping, not after.** Before a visible change goes live, tell the owner what it will look like at each setting and which parts are physics, measured, fitted or assumed.
- **Answer questions first; change nothing unasked.** When the owner asks a question, answer it and wait. Make no change they did not ask for (owner, 2026-12-05, after v0.62.1 shipped before their question was answered).
- **Research every open question thoroughly, without exception** (owner: "any unanswered questions should be researched 1000% without question", 2026-12-05). Before answering or deciding, find the real evidence: photos and videos of real units, measurements, datasheets, patents, repair and restoration write-ups, other emulators' sources. Measure photos yourself where possible. Say plainly what each source shows, how reliable it is, and what remains unknown.
- They review on a phone and on a laptop (AMD Radeon). The Info tab's **Copy report** button produces the diagnostic report they paste back.
- **Push to `main` by default** (the owner's standing instruction, 2026-11-28): every finished change goes live on `main` so they can review it on the site. They will say when a change should wait; then use a branch. Push checkpoints during long work.

## Dropped: the three.js frame

The three.js frame planned on 2026-11-30 was never started and is dropped (owner, 2026-12-03): the frame is now page styling (see Frame above). The parked `hdri-reflections` branch belongs to the same abandoned direction.

## Releases

Version continues from nl_offline's Vector LCD (v0.36.0): this project starts at **v0.37.0**. Bump `sw.js`, `index.html` and `app/main.js` together and list every shipped file in `sw.js` (tests check both). Licence: none yet (all rights reserved); Retro Display Lab's Apache-2.0 licence and NOTICE ship with its data in `third_party/`.

## Tests

- `node --test tests/*.test.mjs` (every push, GitHub Actions).
- `node tests/frame-hashes.mjs [--base REV] [--script long]`: every shown frame of the working tree against a revision, SHA-256 per frame. Speed work must be pixel-identical unless the owner approves a visible change: run it for every optimisation.
- `python tests/test_browser.py` (Playwright; GPU = model checks and an app smoke test; on request in Actions or with `[browser]` in a commit message). Checks that compare flat colours turn grain off and keep the lens glare off the measured patch.
- **When to run the browser test** (owner, 2026-12-06): for every change to a screen (renderers, shaders, models, profiles, optics, sizing in `gpu/` or `app/stage.js`, `app/lens-mount.js`). Skip it for small changes that do not touch a screen (wording, notes, page styles and layout): the quick tests above are enough. It takes about 10 minutes here (software GPU).

## Page styles (v0.62.0)

All page CSS is in `styles/`, one file per part, linked from `index.html` in cascade order: `tokens.css` first, `wide.css` (900 px and up) last. **Only `tokens.css` holds values**; the other files use its names, and `tests/app.test.mjs` fails on any raw colour, text size, letter spacing, corner or space elsewhere. Rules: colours from `tools/palette.mjs` (OKLCH paper steps of 0.03, hue 82°; change the formula there and run `node tools/palette.mjs --write`; every text colour must keep 4.5:1, a test checks); text 14 px × 1.2ⁿ (`--size-*`); letter spacing `--track-tight/caps/wide`; space on a 4 px grid (`--space-*`); corners `--radius-*`, a nested shape takes the outer corner minus the gap. Component sizes (knobs, icons, widths) may stay in px. Every file is listed in `sw.js`.

## Exact curves (v0.61.0)

Curved fills are exact at every crystal point (`vector/draw.js` EXACT_FRAG, JS twin `geometry.js` `windingAt`; strip along curves only, bands per shape). Change both together; the browser check `vectorExact` compares them point by point. Watch: full redraws (zoom, resize) are about 3× slower on a software GPU; check the owner's phone report.

## Speed (v0.59.0)

The owner's main complaint is heat. The DMG-01 LCD renderer works by 8 px tiles (README, Speed): run / ion only / still, light fields only where the shown light changed, shapes only where items changed, no redraw when unchanged, light and picture paused out of sight. Remaining cost: tiles along shape edges run while their pixel's single ion charge settles (minutes). Phones and tablets (`(pointer: coarse)`) are capped at 2 × 2 points per pixel (v0.60.0, owner-approved, `maxPoints` in `app/stage.js`). Ideas that would change pixels, not done, for the owner to decide: room-light blur at half resolution; fully pausing the panel out of sight.

**Screen density test (v0.64.0, owner, 2026-12-17):** a menu in the Simulation group (`app/density.js`, `app/main.js`, `app/stage.js` `setDensity`/`setFixedWidth`): Full (default, unchanged), 381 (panel drawn 381 px wide everywhere, the owner's alternative), 24″ soft/sharp (91.79 ppi from a bank-card calibration stored per display). The owner measures endurance by hand: no automatic fallback or thermal safety net. Do not estimate viewing distance or eyesight; measure on screen or not at all.

## Open items

0. Next change (owner, 2026-12-03): the Simulation group holds only Running and Reset settings; fold them into one row under the controls, with no Simulation heading.
1. Cell screen research: row-by-row scan timing (include only if visible), cell edge sharpness through glass and lens, and the aperture fill (0.875 is from an idealised drawing; the darkest shades' red cannot balance at that fill, which hints it is too small).
2. Further native battle content and temporal demonstrations, if requested; keep the cell renderer unchanged.
3. Identify how the DMG-01 LCD screen differs from the original cell panel.
4. P39 full treatment, including removing CRT code only the colour tube needed.
5. A clean content implementation for Tetris or other screens.
6. Licence decision.

## History

nl_offline (https://github.com/BuyingZebra/nl_offline) is the old workbench and archive: NOMAD Tetris, the Vector LCD up to v0.36.0, and the retired screens (TN, picture-input DMG-01, Game Boy Color, P3, Commodore 1084S, Vectrex) with their tools and research. Do not change it unless the owner asks.


v0.58.5: Super Mario standing OAM from sml2-rs frame-zero regression fixture; related original mapping blobs for walk/jump. Ground at row 120, grounded sprite lowest opaque row at 119. Keep the physical panel unchanged.


v0.58.6: contained Mario scene, no jumping, two-step terrain boundary, block-row enemy patrol and rotating coins. Keep fixed camera and physical renderer unchanged; screenshot-derived props are approximations pending original shared tile assets.


v0.58.7: original assets only in Mario scene; shared VRAM bank copies and exact original player mappings now recovered. Static BG coins, original HUD. Preserve layout and physical renderer; do not reintroduce reconstructed art.


v0.58.8 authenticity audit: retain original BG coin metatiles $48/$49, choose matching solid-background cells, never treat palette index 0 as transparent for a BG tile. Timer decrement every 48 refreshes, not 60. Keep custom layout and native display unchanged; enemy behavior timing still needs cartridge verification.


v0.58.9: world-space scene with 384 px original intro crop, pipe at x272, raised ground at x320, Mario world x75..262, camera directional free-scroll adaptation clamped to composed room, 960-tick loop. Keep native indices, fixed HUD and physical renderer unchanged.


v0.58.10: terrain joins and pipe abutment, source-map block spacing 48 px above local floor, centered coins, alternate original sky/trees, Piranha Plant source-derived cycle. Preserve all native tile pixels and renderer.


v0.58.11: source-derived small-tree group at world x192; complete original bush group removed. Piranha active-state dispatcher gate and half-rate object counter restored; 64/64/48 display refreshes for 32/32/24 actor updates. Preserve plant art, camera and physical panel.


v0.58.12: original GOAL sign and twin chains placed intact at world x224, sign y64. Source intro map columns 251–252 rows 23–27. Right crop columns 50–60 provides native blank background; keep tree, pipe, plant timing and renderer unchanged.
