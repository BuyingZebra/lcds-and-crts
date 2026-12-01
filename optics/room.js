/* Room optics shared by every screen: where the room light comes from, how
 * the front surface mirrors it, and how the bezel frame above the glass
 * shades the edges that face it. The GLSL twins live in gpu/glsl.js.
 *
 * Screen axes throughout: x right, y down, z out of the glass.
 * Azimuth 0 = light from the top, increasing clockwise. */


/**
 * @typedef {{angleDeg:number, azimuthDeg:number, sourceDeg:number, exposure?:number}} Lighting
 * @typedef {{x:number, y:number}} Vec2Mm
 */

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Unit helpers. Written in the same operation order as the original model, so
// every number stays bit-for-bit identical.
export const rad = deg => deg * Math.PI / 180;

/** Gaussian width (radians, one standard deviation) for a full width at half maximum in degrees. */
export const fwhmToSigmaRad = fwhmDeg => fwhmDeg / (2 * Math.sqrt(2 * Math.LN2)) * Math.PI / 180;


// ---------------------------------------------------------------------------
// Directions
// ---------------------------------------------------------------------------

/** Unit vector toward a direction given as polar angle from the normal and azimuth. */
export function directionVector(polarDeg, azimuthDeg) {
 const t = rad(polarDeg), a = rad(azimuthDeg);
 return [Math.sin(t) * Math.sin(a), -Math.sin(t) * Math.cos(a), Math.cos(t)];
}

/** Sideways travel (mm) of light crossing the rear glass and polarizer at angleDeg,
 * refracting into each layer. */
export function refractionOffsetMm(geometry, angleDeg) {
 const s = Math.sin(rad(angleDeg));
 const through = (t, n) => t * Math.tan(Math.asin(clamp(s / n, -1, 1)));
 return through(geometry.glass_mm, geometry.n_glass) + through(geometry.rear_polarizer_mm, geometry.n_polarizer);
}


// ---------------------------------------------------------------------------
// Reflector shadow: where light enters the crystal (TN and DMG-01)
// ---------------------------------------------------------------------------

/** Entry-point offset (mm) for light arriving at lightAngleDeg from the normal.
 * Light from the top enters further up than where it exits. */
export function entryOffsetMm(profile, lightAngleDeg, azimuthDeg) {
 const d = refractionOffsetMm(profile.sources.geometry, lightAngleDeg);
 const az = rad(azimuthDeg);
 return {x: Math.sin(az) * d, y: -Math.cos(az) * d};
}

/** Where the light entering the glass comes from, for a room light of full
 * width sourceDeg: the mean entry offset and the spread along (radial) and
 * across (tangential) the light's direction, in millimetres. */
export function shadowKernel(profile, {angleDeg, azimuthDeg, sourceDeg}) {
 const g = profile.sources.geometry;
 const mean = entryOffsetMm(profile, angleDeg, azimuthDeg);
 const sigma = fwhmToSigmaRad(sourceDeg);
 const h = .01, theta = rad(angleDeg);
 // mm per radian, along the light's direction and across it
 const slope = (refractionOffsetMm(g, angleDeg + h) - refractionOffsetMm(g, Math.max(0, angleDeg - h)))
  / rad(angleDeg + h - Math.max(0, angleDeg - h));
 const across = theta > 1e-3 ? refractionOffsetMm(g, angleDeg) / Math.sin(theta) : slope;
 const az = rad(azimuthDeg);
 return {
  mean,
  radial: {x: Math.sin(az), y: -Math.cos(az)},
  sigmaRadialMm: slope * sigma,
  sigmaTangentialMm: across * sigma
 };
}


// ---------------------------------------------------------------------------
// The lamp as a disc (v0.54.0): soft shadows the way a path tracer makes them
// ---------------------------------------------------------------------------
//
// A lamp of angular diameter sourceDeg is a disc of directions round its centre (as a
// sun light's Angle in Cycles). Every direction on the disc casts its own sharp shadow
// through the real glass; the soft shadow is their average: a solid core (umbra) where
// every direction is blocked and a fade (penumbra) where some are, lying between the
// shadows of the disc's two edges. Directions are spread evenly over the disc (a Vogel
// spiral), each weighted by the light it brings (cos of its tilt, Lambert); directions
// at or below the screen's plane bring none.

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/** The lamp's directions: n points evenly over its disc, as {angleDeg, azimuthDeg, weight}
 * with the weights summing to 1. */
export function lampDirections({angleDeg, azimuthDeg, sourceDeg}, n) {
 const c = directionVector(angleDeg, azimuthDeg);
 // Two unit vectors across the disc, perpendicular to its centre.
 const ref = Math.abs(c[2]) < .9 ? [0, 0, 1] : [1, 0, 0];
 const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
 const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
 const u = norm(cross(c, ref)), v = cross(c, u);
 const radius = rad(Math.max(0, sourceDeg)) / 2, out = [];
 let total = 0;
 for (let i = 0; i < n; i++) {
  const r = n > 1 ? radius * Math.sqrt((i + .5) / n) : 0, phi = i * GOLDEN;
  const s = Math.sin(r), k = Math.cos(r);
  const d = [0, 1, 2].map(j => k * c[j] + s * (Math.cos(phi) * u[j] + Math.sin(phi) * v[j]));
  const weight = Math.max(0, d[2] - .0175);                        // nothing from at or below ~89°
  const polar = Math.acos(clamp(d[2], -1, 1)) * 180 / Math.PI;
  const az = (Math.atan2(d[0], -d[1]) * 180 / Math.PI + 360) % 360;
  out.push({angleDeg: Math.min(89, polar), azimuthDeg: az, weight});
  total += weight;
 }
 if (total <= 0) return [{angleDeg: Math.min(89, angleDeg), azimuthDeg, weight: 1}];
 return out.filter(d => d.weight > 0).map(d => ({...d, weight: d.weight / total}));
}

/** The lamp's shadow samples for a screen: for each direction, where the light that leaves a
 * point entered the crystal (entry, mm, relative to the lamp's centre direction's) and where it
 * crossed the frame's plane from there (frame, mm), with its weight. The number of directions
 * follows the spread they make, in pixels, so a hard lamp costs one and a broad one up to max. */
export function lampSamples(profile, lighting, lipMm, pxPerMm, max = 64) {
 const centre = entryOffsetMm(profile, lighting.angleDeg, lighting.azimuthDeg);
 // How far apart the directions' shadows land, in pixels: the pixels' shadows (entry
 // points) and the frame's (where each ray crossed the frame), whichever spreads more.
 const reach = dirs => {
  const extent = pts => {
   const xs = pts.map(q => q.x), ys = pts.map(q => q.y);
   return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  };
  const entries = dirs.map(d => entryOffsetMm(profile, d.angleDeg, d.azimuthDeg));
  const frames = dirs.map((d, i) => { const b = bezelShiftMm(profile, d, lipMm); return {x: entries[i].x + b.x, y: entries[i].y + b.y}; });
  return Math.max(extent(entries), extent(frames)) * pxPerMm;
 };
 // Enough directions that, across any edge, neighbouring shadows lie under a pixel apart
 // (n directions over a disc land at n different distances from a straight edge).
 const spreadPx = reach(lampDirections(lighting, 16));
 const n = Math.max(1, Math.min(max, Math.ceil(spreadPx * 1.5)));
 return lampDirections(lighting, n).map(d => {
  const e = entryOffsetMm(profile, d.angleDeg, d.azimuthDeg), b = bezelShiftMm(profile, d, lipMm);
  return {entry: {x: e.x - centre.x, y: e.y - centre.y}, frame: b, weight: d.weight};
 });
}


// ---------------------------------------------------------------------------
// Front-surface glare
// ---------------------------------------------------------------------------

/** Unpolarized Fresnel reflectance of the front surface. */
export function fresnelReflectance(thetaRad, n = 1.5) {
 const ci = Math.cos(thetaRad), st = Math.sin(thetaRad) / n, ct = Math.sqrt(Math.max(0, 1 - st * st));
 const rs = (ci - n * ct) / (ci + n * ct), rp = (n * ci - ct) / (n * ci + ct);
 return .5 * (rs * rs + rp * rp);
}

/** Angular spread (radians, one standard deviation) of a room light of full
 * width sourceDeg at half maximum; never sharper than 0.5 degrees. */
export function glareSigma(sourceDeg) {
 return fwhmToSigmaRad(Math.max(.5, sourceDeg));
}

// ---------------------------------------------------------------------------
// The room's light: the lamp, and its diffuse bounces
// ---------------------------------------------------------------------------
//
// A room has two lights. The lamp comes from one direction and casts the shadows.
// Its diffuse bounces (off walls, ceiling, furniture) arrive from the whole sky
// above the screen, evenly in every direction (a Lambertian sky, assumed), and
// light the inside of every shadow. lighting.diffuse is the bounces' share of the
// light on the screen with the lamp straight on: the lamp gives (1 - diffuse) cos(tilt),
// the bounces give diffuse. Straight on, the two add to 1: the measured colours.

/** The lamp's weight in the light on the screen: (1 - diffuse) x cos(tilt). */
export const lampShare = lighting => (1 - (lighting.diffuse ?? 0)) * slantLight(lighting);

/** The diffuse bounces' weight in the light on the screen. */
export const diffuseShare = lighting => lighting.diffuse ?? 0;

/** Expected value of f(theta) over a cosine-weighted sky (theta from the normal, in air). */
function overSky(f, steps = 2000) {
 let sum = 0, weight = 0;
 for (let i = 0; i < steps; i++) {
  const t = (i + .5) / steps * Math.PI / 2, w = Math.cos(t) * Math.sin(t);
  sum += f(t) * w; weight += w;
 }
 return sum / weight;
}

const skyCache = new Map();

/** The diffuse bounces, through the panel: entry points spread evenly round each exit
 * point (no direction), each axis one standard deviation spreadMm (the rear glass and
 * polarizer, refracted, a Gaussian of the same spread: approximation); and the height
 * (mm, air) at which the frame's print would block the same sky if there were no glass
 * between: the lens gap plus the front glass and polarizer weighted by how far sloping
 * light travels sideways in each (mean over the sky). */
export function diffuseGeometry(profile, gapMm) {
 const g = profile.sources.geometry, key = JSON.stringify(g) + gapMm;
 if (!skyCache.has(key)) {
  const deg = t => t * 180 / Math.PI;
  const meanSq = overSky(t => refractionOffsetMm(g, deg(t)) ** 2);
  // Sideways travel per mm of height, glass against air, over the same sky
  // (the mean of tan(theta) in air over a cosine-weighted sky is pi/2).
  const air = overSky(t => Math.tan(Math.min(t, 1.5707)));
  const glass = overSky(t => refractionOffsetMm(g, deg(t)));
  skyCache.set(key, {spreadMm: Math.sqrt(meanSq / 2), heightMm: gapMm + glass / air});
 }
 return skyCache.get(key);
}

/** Share of a cosine-weighted sky a point sees through a w x h window, the print at
 * heightMm above it: the form factor from a point to a parallel rectangle, summed over
 * the four quadrants round the point (exact for an opening in a flat plate). */
export function windowView(xMm, yMm, wMm, hMm, heightMm) {
 const corner = (a, b) => {
  if (a <= 0 || b <= 0) return 0;
  const A = a / heightMm, B = b / heightMm, sa = Math.sqrt(1 + A * A), sb = Math.sqrt(1 + B * B);
  return (A / sa * Math.atan(B / sa) + B / sb * Math.atan(A / sb)) / (2 * Math.PI);
 };
 return corner(xMm, yMm) + corner(wMm - xMm, yMm) + corner(xMm, hMm - yMm) + corner(wMm - xMm, hMm - yMm);
}

/** Soft edge (mm, one standard deviation) to give the frame's lamp shadow where light
 * enters the crystal, so that after the spread of entry points (shadowKernel) its total
 * is the sum of the two, not their root-sum-square: one lamp direction decides both
 * where the frame's shadow falls and where the light enters, so the two blurs add. */
export function frameEdgeSigmaMm(profile, lighting, lipMm) {
 const front = bezelPenumbraMm(profile, lighting, lipMm), rear = shadowKernel(profile, lighting).sigmaRadialMm;
 return Math.sqrt(Math.max(0, (front + rear) ** 2 - rear * rear));
}

/** The mirrored room light (glare, and the scratches that catch it) is not drawn since
 * v0.44.0: the light now drives the shadows and the brightness only. Every mirror term
 * is scaled by this; the glare model above is kept for the tests and for later. */
export const glareShown = () => 0;

/** How much of the room light falls on each square millimetre of a screen facing up,
 * relative to the light straight on: cos(tilt). A slanted beam spreads the same light
 * over more screen (Lambert's cosine law). The measured colours are taken as lit straight
 * on (assumed: the measurement's light angle is not published).
 *
 * Even lighting (lighting.even, the owner's choice since v0.52.0, not physical): the lamp
 * lights the screen as if straight on whatever its tilt, so the tilt sets only where and
 * how far the shadows fall (art-directed shadows) and the brightness stays the measured
 * colours'. Every shadow still comes from the same lamp ray through the same glass. */
export const slantLight = ({angleDeg, even}) => even ? 1 : Math.cos(rad(Math.min(89.9, Math.max(0, angleDeg))));

const normCache = new Map();

/** Normalization of the mirrored light, relative to a white diffuser under the same light.
 *
 * A light whose radiance falls off as exp(-a^2 / 2 sigma^2) around its centre, at angleDeg
 * from the normal, mirrored by a surface of reflectance R: the mirror shows R times the
 * light's peak radiance; a white diffuser shows the illuminance over pi. Their ratio is
 * R pi / integral of exp(-a^2 / 2 sigma^2) cos(theta) over the sky above the surface.
 * For a small light that integral is 2 pi sigma^2 cos(angle) (the old closed form); for a
 * wide one (a window, an overcast sky) only the sky above the surface counts, and a sky
 * of even brightness mirrors exactly R, as it should. Integrated numerically, cached. */
export function glareNorm(sigma, angleDeg) {
 const key = sigma.toFixed(5) + ',' + angleDeg.toFixed(2);
 let norm = normCache.get(key);
 if (norm !== undefined) return norm;
 const t0 = rad(Math.min(89.5, angleDeg)), c = [Math.sin(t0), 0, Math.cos(t0)];
 const reach = Math.min(Math.PI, 6 * sigma);            // the light is negligible beyond 6 sigma
 if (reach < .2) {
  norm = 1 / (2 * sigma * sigma * Math.max(.05, Math.cos(t0)));
 } else {
  // Midpoint sums over the upper hemisphere: theta from the normal, phi round it.
  const NT = 90, NP = 180;
  let sum = 0;
  for (let i = 0; i < NT; i++) {
   const th = (i + .5) / NT * Math.PI / 2, st = Math.sin(th), ct = Math.cos(th);
   for (let j = 0; j < NP; j++) {
    const ph = (j + .5) / NP * 2 * Math.PI;
    const d = Math.acos(Math.max(-1, Math.min(1, st * Math.cos(ph) * c[0] + ct * c[2])));
    if (d < reach) sum += Math.exp(-d * d / (2 * sigma * sigma)) * ct * st;
   }
  }
  sum *= (Math.PI / 2 / NT) * (2 * Math.PI / NP);
  norm = Math.PI / Math.max(sum, 1e-9);
 }
 if (normCache.size > 512) normCache.clear();
 normCache.set(key, norm);
 return norm;
}

/** Glare seen along the unit vector toward the eye: the front surface mirrors a
 * room light with a Gaussian angular profile, blurred by a rough surface's lobe
 * (blurRad, one standard deviation; 0 for polished glass). The surface's local
 * normal tilts the mirror (a curved face). Relative to a white diffuser. */
export function glare(profile, toEye, {angleDeg, azimuthDeg, sourceDeg}, blurRad = 0, normal = [0, 0, 1]) {
 const L = directionVector(angleDeg, azimuthDeg), c = toEye.reduce((s, v, i) => s + v * normal[i], 0);
 const m = normal.map((n, i) => 2 * c * n - toEye[i]);                       // the eye ray, mirrored
 const dot = clamp(m[0] * L[0] + m[1] * L[1] + m[2] * L[2], -1, 1), delta = Math.acos(dot);
 const sigma = Math.hypot(glareSigma(sourceDeg), blurRad);
 const n = profile.oblique?.front_index ?? 1.5;
 return fresnelReflectance(Math.acos(clamp(c, -1, 1)), n) * Math.exp(-delta * delta / (2 * sigma * sigma))
  / (2 * sigma * sigma * Math.max(.05, Math.cos(rad(angleDeg))));
}

/** Outward normal of a spherical face of radius R (mm) at (x, y) mm from its
 * centre; a flat face (no radius) has the axis. */
export function sphereNormal(R, x, y) {
 if (!(R > 0)) return [0, 0, 1];
 const z = Math.sqrt(Math.max(0, R * R - x * x - y * y));
 return [x / R, y / R, z / R];
}


// ---------------------------------------------------------------------------
// Bezel shadow
// ---------------------------------------------------------------------------

/** Where light that reaches the crystal at a point crossed the bezel's plane:
 * the shift toward the light (mm). Light passes the bezel lip (air), then the
 * polarizer and glass, refracting in each. */
export function bezelShiftMm(profile, {angleDeg, azimuthDeg}, lipMm) {
 const d = refractionOffsetMm(profile.sources.geometry, angleDeg) + lipMm * Math.tan(rad(Math.min(89, angleDeg)));
 const az = rad(azimuthDeg);
 return {x: Math.sin(az) * d, y: -Math.cos(az) * d};
}

/** Width (mm, one standard deviation) of the bezel shadow's soft edge, from the
 * room light's angular size. */
export function bezelPenumbraMm(profile, lighting, lipMm) {
 const h = .05, a = lighting.angleDeg;
 const mag = deg => {
  const v = bezelShiftMm(profile, {angleDeg: deg, azimuthDeg: 0}, lipMm);
  return Math.hypot(v.x, v.y);
 };
 const slope = (mag(a + h) - mag(Math.max(0, a - h))) / rad(a + h - Math.max(0, a - h));
 return fwhmToSigmaRad(slope * lighting.sourceDeg);
}

const erf = x => {
 const t = 1 / (1 + .3275911 * Math.abs(x));
 const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x);
 return Math.sign(x) * y;
};

/** Fraction of the room light reaching the crystal at pointMm, inside a
 * viewing window panelMm = {w, h} framed by the bezel. */
export function bezelLight(profile, pointMm, panelMm, lighting, lipMm) {
 const shift = bezelShiftMm(profile, lighting, lipMm);
 const sigma = Math.max(1e-4, bezelPenumbraMm(profile, lighting, lipMm));
 const q = {x: pointMm.x + shift.x, y: pointMm.y + shift.y};
 const step = d => .5 * (1 + erf(d / (sigma * Math.SQRT2)));
 return step(q.x) * step(panelMm.w - q.x) * step(q.y) * step(panelMm.h - q.y);
}
