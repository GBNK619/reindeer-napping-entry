// Santa's reindeer caught napping — a wordless Christmas Eve picture-book scene.
// One deterministic 1024x1024 PNG, drawn from scratch: own rasteriser + PNG
// encoder, Node built-ins only, no assets, no text anywhere in the image.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const W = 1024, H = 1024;
type RGBA = [number, number, number, number];
type Pt = [number, number];
const buf = new Uint8ClampedArray(W * H * 4);
const C = (r: number, g: number, b: number, a = 255): RGBA => [r, g, b, a];

// Palette — warm festive foreground against a deep-blue night.
const INK = C(26, 22, 54);            // thick picture-book outline
const BROWN = C(156, 96, 54), DARKB = C(118, 66, 36), TAN = C(196, 138, 84);
const CREAM = C(248, 228, 192), RED = C(202, 34, 44), DEEPRED = C(158, 24, 36);
const GOLD = C(255, 198, 66), PINE = C(22, 102, 64), PINE_D = C(16, 76, 50);
const SNOW = C(240, 248, 255), SNOW_SH = C(205, 224, 248);

function px(x: number, y: number, c: RGBA): void {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4, a = c[3] / 255;
  buf[i] = c[0] * a + buf[i] * (1 - a);
  buf[i + 1] = c[1] * a + buf[i + 1] * (1 - a);
  buf[i + 2] = c[2] * a + buf[i + 2] * (1 - a);
  buf[i + 3] = Math.max(buf[i + 3], c[3]);
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: RGBA, b: RGBA, t: number): RGBA =>
  C(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t));

// ---- drawing helpers ----
function rect(x: number, y: number, w: number, h: number, c: RGBA): void {
  for (let j = Math.floor(y); j < y + h; j++)
    for (let i = Math.floor(x); i < x + w; i++) px(i, j, c);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGBA, rot = 0): void {
  const cs = Math.cos(rot), sn = Math.sin(rot), R = Math.max(rx, ry) + 2;
  for (let y = Math.floor(cy - R); y <= cy + R; y++)
    for (let x = Math.floor(cx - R); x <= cx + R; x++) {
      const dx = x - cx, dy = y - cy;
      const u = (dx * cs + dy * sn) / rx, v = (-dx * sn + dy * cs) / ry;
      if (u * u + v * v <= 1) px(x, y, c);
    }
}
const circle = (cx: number, cy: number, r: number, c: RGBA) => ellipse(cx, cy, r, r, c);
/** Filled ellipse with a thick dark outline — the workhorse shape. */
function oellipse(cx: number, cy: number, rx: number, ry: number, fill: RGBA, rot = 0, ow = 7): void {
  ellipse(cx, cy, rx + ow, ry + ow, INK, rot);
  ellipse(cx, cy, rx, ry, fill, rot);
}
function capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: RGBA): void {
  const steps = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1)));
  for (let s = 0; s <= steps; s++)
    circle(lerp(x1, x2, s / steps), lerp(y1, y2, s / steps), w / 2, c);
}
/** Thick line with a dark casing, so limbs/straps read at thumbnail size. */
function ocapsule(x1: number, y1: number, x2: number, y2: number, w: number, c: RGBA, ow = 6): void {
  capsule(x1, y1, x2, y2, w + ow * 2, INK);
  capsule(x1, y1, x2, y2, w, c);
}
function poly(pts: Pt[], c: RGBA): void {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++)
    for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs); x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
          inside = !inside;
      }
      if (inside) px(x, y, c);
    }
}
function rrect(x: number, y: number, w: number, h: number, r: number, c: RGBA): void {
  rect(x + r, y, w - 2 * r, h, c); rect(x, y + r, w, h - 2 * r, c);
  for (const [cx, cy] of [[x + r, y + r], [x + w - r, y + r], [x + r, y + h - r], [x + w - r, y + h - r]] as const)
    circle(cx, cy, r, c);
}
function orrect(x: number, y: number, w: number, h: number, r: number, fill: RGBA, ow = 6): void {
  rrect(x - ow, y - ow, w + ow * 2, h + ow * 2, r + ow, INK);
  rrect(x, y, w, h, r, fill);
}
function arc(cx: number, cy: number, r: number, a0: number, a1: number, w: number, c: RGBA): void {
  const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r));
  for (let s = 0; s <= steps; s++) {
    const a = lerp(a0, a1, s / steps);
    circle(cx + Math.cos(a) * r, cy + Math.sin(a) * r, w / 2, c);
  }
}
/** Quadratic-bezier thick stroke — slack reins, tinsel, tails, smoke trails. */
function curve(p0: Pt, p1: Pt, p2: Pt, w: number, c: RGBA): void {
  const steps = 90;
  let prev = p0;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps, u = 1 - t;
    const p: Pt = [
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ];
    capsule(prev[0], prev[1], p[0], p[1], w, c);
    prev = p;
  }
}
/** Radial-gradient glow (moon halo, lantern, window light). */
function glow(cx: number, cy: number, r: number, c: RGBA): void {
  for (let y = Math.floor(cy - r); y <= cy + r; y++)
    for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      if (d < 1) px(x, y, C(c[0], c[1], c[2], c[3] * (1 - d) * (1 - d)));
    }
}
// Deterministic pseudo-random from a fixed seed (stable stars / snow / baubles).
let seed = 20261224;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

// ============================== SCENE ==============================
// Night sky: deep-blue vertical gradient, warmer toward the rooftops.
for (let y = 0; y < H; y++)
  rect(0, y, W, 1, mix(C(8, 14, 58), C(58, 90, 156), Math.min(1, y / 680)));
// Stars, some with a tiny sparkle cross.
for (let i = 0; i < 170; i++) {
  const x = rnd() * W, y = rnd() * 540, r = 1.4 + rnd() * 3;
  circle(x, y, r, C(255, 255, 238, 130 + rnd() * 125));
  if (r > 3.6) {
    capsule(x - 9, y, x + 9, y, 2.5, C(255, 255, 238, 150));
    capsule(x, y - 9, x, y + 9, 2.5, C(255, 255, 238, 150));
  }
}
// Moon with halo, craters and a sleepy crescent shadow.
glow(848, 132, 170, C(255, 240, 180, 90));
circle(848, 132, 64, C(255, 242, 182));
circle(822, 114, 13, C(240, 220, 152)); circle(872, 154, 10, C(240, 220, 152));
circle(856, 102, 7, C(240, 220, 152));
arc(848, 132, 64, -0.42 * Math.PI, 0.42 * Math.PI, 5, C(240, 220, 152));

// Rooftops left and right, snow-capped, chimneys breathing smoke curls.
function house(x0: number, x1: number, peakY: number, wall: RGBA): void {
  const mid = (x0 + x1) / 2;
  poly([[x0, 640], [x0, 528], [mid, peakY], [x1, 528], [x1, 640]], wall);
  capsule(x0 - 6, 532, mid, peakY - 4, 20, SNOW);       // snow on the roof edge
  capsule(mid, peakY - 4, x1 + 6, 532, 20, SNOW);
  capsule(x0 - 6, 540, mid, peakY + 6, 6, SNOW_SH);
  capsule(mid, peakY + 6, x1 + 6, 540, 6, SNOW_SH);
}
house(-20, 322, 428, C(40, 46, 96));
house(706, 1044, 412, C(36, 42, 90));
for (const [cx, cy] of [[238, 452], [800, 436]] as const) {
  orrect(cx - 20, cy - 44, 40, 58, 5, C(120, 64, 58), 5);
  rect(cx - 26, cy - 54, 52, 14, SNOW);
  for (let i = 0; i < 4; i++)
    circle(cx + i * 16 - 6, cy - 78 - i * 30, 13 + i * 6, C(230, 238, 252, 120 - i * 22));
}
// Warm windows with cross frames and light spilling out.
function window_(x: number, y: number): void {
  glow(x + 21, y + 26, 74, C(255, 190, 90, 80));
  orrect(x, y, 42, 52, 5, C(255, 198, 86), 5);
  rect(x + 19, y, 4, 52, C(122, 70, 30)); rect(x, y + 24, 42, 4, C(122, 70, 30));
  circle(x + 11, y + 13, 5, C(255, 232, 160));
}
window_(58, 544); window_(178, 544); window_(118, 596);
window_(772, 528); window_(902, 528); window_(838, 584);

// Decorated pines flanking the scene.
function pine(cx: number, base: number, s: number): void {
  rect(cx - 13 * s, base - 52 * s, 26 * s, 58 * s, C(94, 58, 34));
  for (let i = 0; i < 3; i++) {
    const w = (168 - i * 38) * s, y = base - (36 + i * 82) * s;
    poly([[cx - w / 2 - 5, y + 4], [cx + w / 2 + 5, y + 4], [cx, y - 138 * s]], INK);
    poly([[cx - w / 2, y], [cx + w / 2, y], [cx, y - 132 * s]], i % 2 ? PINE_D : PINE);
    capsule(cx - w / 2 + 8, y - 6, cx, y - 118 * s, 9 * s, C(255, 255, 255, 110)); // snow dusting
  }
  const cols = [C(234, 52, 60), GOLD, C(92, 196, 255), C(255, 138, 204)];
  for (let i = 0; i < 20; i++) {
    const bx = cx + (rnd() - 0.5) * 128 * s, by = base - (56 + rnd() * 244) * s;
    circle(bx, by, 8 * s, INK); circle(bx, by, 6 * s, cols[i % 4]);
    circle(bx - 2 * s, by - 2 * s, 2 * s, C(255, 255, 255, 200));
  }
  // Star on top (a shape, not a letter).
  const sy = base - 338 * s;
  for (let k = 0; k < 5; k++) {
    const a = -Math.PI / 2 + (k * 4 * Math.PI) / 5;
    const b = -Math.PI / 2 + (((k + 1) * 4) % 5) * (2 * Math.PI) / 5;
    capsule(cx + Math.cos(a) * 17 * s, sy + Math.sin(a) * 17 * s,
            cx + Math.cos(b) * 17 * s, sy + Math.sin(b) * 17 * s, 7 * s, GOLD);
  }
  glow(cx, sy, 40 * s, C(255, 214, 90, 90));
}
pine(92, 742, 1.02); pine(952, 752, 0.94);

// Snowy ground: layered drifts with soft blue shading.
ellipse(512, 1100, 790, 480, SNOW);
ellipse(150, 772, 350, 96, C(226, 240, 255));
ellipse(884, 800, 340, 100, C(230, 242, 255));
ellipse(512, 700, 560, 70, C(232, 244, 255));
for (let i = 0; i < 46; i++) // sparkle flecks in the snow
  circle(rnd() * W, 700 + rnd() * 300, 2 + rnd() * 2.5, C(255, 255, 255, 190));

// Hoofprints marching in from the right… then stopping dead where he flopped.
for (const [x, y] of [[928, 902], [858, 926], [790, 902]] as const) {
  ellipse(x, y, 25, 13, SNOW_SH, 0.35);
  ellipse(x + 28, y + 24, 25, 13, SNOW_SH, 0.35);
  ellipse(x, y - 3, 17, 8, C(226, 240, 255), 0.35);
}

// ---------- the waiting sleigh (behind, right) ----------
ellipse(798, 792, 212, 36, C(90, 122, 184, 95));                 // soft shadow
capsule(636, 764, 950, 764, 15, INK);                            // gold runner
capsule(636, 764, 950, 764, 9, C(222, 168, 56));
capsule(950, 764, 990, 716, 15, INK); capsule(950, 764, 990, 716, 9, C(222, 168, 56));
capsule(706, 764, 728, 706, 13, INK); capsule(706, 764, 728, 706, 7, C(222, 168, 56));
capsule(884, 764, 872, 706, 13, INK); capsule(884, 764, 872, 706, 7, C(222, 168, 56));
poly([[646, 612], [936, 612], [894, 720], [698, 720]], INK);     // hull
poly([[658, 624], [924, 624], [888, 708], [704, 708]], RED);
capsule(664, 652, 918, 652, 10, GOLD);                           // gold trim stripe
for (const gx of [716, 792, 868]) {                              // painted bauble dots
  circle(gx, 682, 13, INK); circle(gx, 682, 9, GOLD); circle(gx - 3, 679, 3, C(255, 248, 210));
}
ellipse(792, 620, 142, 27, INK); ellipse(792, 620, 132, 20, DEEPRED); // rim
orrect(748, 548, 156, 84, 28, C(150, 34, 44));                   // empty seat back
orrect(766, 566, 120, 50, 20, C(196, 52, 60));
capsule(766, 591, 886, 591, 6, DEEPRED);
// Gift sack slumped in the back, presents peeking out.
oellipse(698, 592, 72, 64, C(50, 134, 78));
capsule(664, 546, 734, 546, 14, GOLD);
orrect(652, 512, 46, 42, 5, C(234, 52, 60), 5);
rect(670, 512, 9, 42, GOLD); rect(652, 528, 46, 9, GOLD);
orrect(706, 522, 40, 36, 5, C(92, 150, 230), 5);
rect(721, 522, 8, 36, CREAM); rect(706, 536, 40, 8, CREAM);
// Lantern on the sleigh front, glowing — nobody is holding it.
glow(958, 556, 96, C(255, 206, 104, 110));
capsule(958, 500, 958, 522, 8, INK);
orrect(938, 522, 40, 62, 9, C(255, 216, 112), 6);
rect(938, 548, 40, 7, INK); circle(958, 553, 9, C(255, 244, 196));
capsule(938, 522, 978, 522, 10, INK); capsule(938, 584, 978, 584, 10, INK);
// A robin perched on the seat, head tilted at the snoring reindeer.
oellipse(888, 522, 27, 23, C(122, 84, 58), -0.3, 5);
ellipse(880, 532, 16, 14, C(226, 84, 52), -0.3);                 // red breast
circle(906, 500, 17, INK); circle(906, 500, 13, C(122, 84, 58));
circle(902, 497, 4, INK); circle(903, 496, 1.6, C(255, 255, 255));
poly([[918, 502], [936, 508], [918, 514]], GOLD);                // beak
capsule(868, 540, 842, 566, 10, C(96, 64, 42));                  // tail
capsule(886, 544, 886, 556, 4, INK); capsule(898, 544, 898, 556, 4, INK);

// Slack reins: one still attached, sagging to the harness; one dropped in snow.
curve([662, 648], [560, 756], [468, 726], 13, INK);
curve([662, 648], [560, 756], [468, 726], 7, C(124, 68, 32));
curve([662, 690], [576, 842], [500, 806], 13, INK);
curve([662, 690], [576, 842], [500, 806], 7, C(124, 68, 32));
ellipse(492, 806, 30, 12, SNOW_SH);                              // dropped rein buried end

// ---------- THE REINDEER — huge, sprawled, fast asleep ----------
ellipse(428, 848, 342, 54, C(90, 122, 184, 105));                // soft shadow
ellipse(428, 840, 300, 42, C(120, 152, 204, 80));
// Far-side legs kicked out behind.
ocapsule(572, 764, 700, 810, 50, DARKB);
ocapsule(700, 810, 758, 790, 38, DARKB);
oellipse(768, 788, 34, 20, INK, -0.3, 4);
capsule(752, 776, 782, 800, 6, C(70, 66, 92));
// Body: one big diagonal mass, ~55% of the frame on its own.
oellipse(442, 698, 284, 150, BROWN, -0.16, 8);
ellipse(512, 646, 196, 74, TAN, -0.16);                          // back highlight
ellipse(498, 748, 196, 82, CREAM, -0.16);                       // cream belly
for (const [sx, sy, sr] of [[560, 640, 17], [626, 672, 13], [512, 612, 11]] as const)
  ellipse(sx, sy, sr, sr * 0.7, C(226, 196, 152, 170), -0.3);   // dapple spots
// Near legs: one stretched straight out, one bent, both utterly relaxed.
ocapsule(606, 796, 732, 848, 54, BROWN);
oellipse(752, 852, 38, 22, INK, -0.18, 4);
capsule(738, 840, 766, 864, 6, C(70, 66, 92));
ocapsule(268, 788, 128, 840, 54, BROWN);
oellipse(108, 846, 38, 22, INK, 0.22, 4);
capsule(94, 834, 124, 858, 6, C(70, 66, 92));
// Front legs folded into a pillow; the head rests right on the hooves.
ocapsule(308, 800, 198, 826, 50, BROWN);
ocapsule(360, 818, 254, 848, 50, DARKB);
oellipse(184, 830, 37, 21, INK, 0.2, 4);
oellipse(240, 854, 37, 21, INK, 0.2, 4);
// Tail flopped over the rump.
oellipse(714, 618, 48, 31, CREAM, -0.6, 6);
ellipse(726, 606, 22, 13, C(255, 252, 244), -0.6);
// Neck sinking into the head; head low at frame-left, muzzle on hooves.
ocapsule(312, 652, 240, 712, 122, BROWN);
oellipse(234, 722, 118, 93, BROWN, 0.28, 8);
ellipse(272, 678, 66, 40, TAN, 0.28);                            // forehead light
oellipse(168, 762, 66, 48, CREAM, 0.28, 6);                      // muzzle
circle(114, 746, 36, INK); circle(114, 746, 30, C(230, 38, 46)); // THE red nose
circle(103, 734, 10, C(255, 176, 176)); circle(126, 758, 6, C(186, 26, 36));
glow(114, 746, 66, C(255, 90, 90, 70));                          // nose glow
arc(182, 802, 27, 0.12 * Math.PI, 0.78 * Math.PI, 8, INK);       // contented smile
oellipse(200, 810, 21, 12, C(242, 124, 144), 0.45, 4);           // tongue lolling out
capsule(188, 806, 212, 814, 4, C(208, 88, 112));
// Closed eye: one blissful curve, lashes, raised sleepy brow.
arc(264, 704, 31, 0.08 * Math.PI, 0.92 * Math.PI, 10, INK);
capsule(238, 726, 226, 742, 7, INK);
capsule(266, 734, 262, 752, 7, INK);
capsule(292, 722, 300, 738, 7, INK);
arc(266, 676, 34, 1.15 * Math.PI, 1.75 * Math.PI, 7, DARKB);     // brow
ellipse(304, 754, 31, 18, C(242, 152, 132, 165));                // blush
// Ear flopped flat, utterly unbothered.
oellipse(334, 656, 54, 25, DARKB, -0.7, 6);
ellipse(336, 658, 30, 11, C(242, 174, 162), -0.7);
// Antlers — big, branching, and hopelessly decorated.
function antler(x: number, y: number): void {
  const bone = C(226, 200, 154);
  ocapsule(x, y, x + 70, y - 128, 17, bone, 5);
  ocapsule(x + 32, y - 60, x + 102, y - 92, 13, bone, 5);
  ocapsule(x + 56, y - 100, x + 112, y - 160, 12, bone, 5);
  ocapsule(x + 70, y - 128, x + 60, y - 196, 12, bone, 5);
  ocapsule(x + 102, y - 92, x + 128, y - 140, 10, bone, 5);
}
antler(288, 646); antler(340, 638);
// Santa hat slipped sideways over the far antler.
poly([[330, 566], [438, 468], [458, 586]], INK);
poly([[343, 560], [432, 486], [447, 576]], RED);
ellipse(398, 540, 44, 26, DEEPRED, 0.5);
capsule(332, 570, 454, 584, 34, INK);
capsule(332, 570, 454, 584, 24, C(255, 252, 246));
circle(440, 476, 26, INK); circle(440, 476, 21, C(255, 252, 246));
// One ornament dangling from a tine; tinsel tangled through both antlers.
capsule(452, 470, 452, 512, 4, GOLD);
circle(452, 534, 22, INK); circle(452, 534, 17, C(66, 174, 232));
circle(445, 527, 6, C(224, 246, 255)); capsule(440, 546, 464, 522, 4, C(255, 255, 255, 160));
curve([348, 616], [404, 560], [466, 606], 9, GOLD);
curve([352, 640], [420, 592], [478, 548], 7, C(255, 138, 204));
for (const [tx, ty] of [[382, 588], [424, 584], [452, 566], [398, 614]] as const)
  circle(tx, ty, 6, C(255, 240, 180));
// Harness HALF ON: snug chest strap with bells, second strap twisted loose.
arc(354, 698, 120, -0.48 * Math.PI, 0.64 * Math.PI, 40, INK);
arc(354, 698, 120, -0.48 * Math.PI, 0.64 * Math.PI, 30, RED);
arc(354, 698, 120, -0.48 * Math.PI, 0.64 * Math.PI, 8, GOLD);
for (let i = 0; i < 5; i++) {
  const a = lerp(-0.32, 0.52, i / 4) * Math.PI;
  const bx = 354 + Math.cos(a) * 124, by = 698 + Math.sin(a) * 124;
  circle(bx, by, 18, INK); circle(bx, by, 14, GOLD);
  capsule(bx - 8, by + 5, bx + 8, by + 5, 4, INK);
  circle(bx - 5, by - 5, 4, C(255, 248, 210));
}
curve([438, 800], [486, 862], [466, 916], 34, INK);              // loose strap in snow
curve([438, 800], [486, 862], [466, 916], 24, RED);
curve([438, 800], [486, 862], [466, 916], 7, GOLD);
circle(464, 928, 19, INK); circle(464, 928, 15, GOLD);           // its bell, half-buried
capsule(456, 933, 472, 933, 4, INK);
ellipse(464, 944, 30, 10, SNOW);
// Breath puff curling from the muzzle.
circle(96, 806, 13, C(255, 255, 255, 150));
circle(72, 828, 18, C(255, 255, 255, 120));
circle(44, 856, 24, C(255, 255, 255, 90));
// Dream bubbles (never letters): a cloud dreaming of one perfect carrot.
circle(158, 632, 15, C(255, 255, 255, 215));
circle(126, 590, 23, C(255, 255, 255, 225));
ellipse(156, 514, 94, 63, C(255, 255, 255, 238));
ellipse(100, 540, 50, 39, C(255, 255, 255, 238));
ellipse(214, 540, 50, 39, C(255, 255, 255, 238));
ellipse(156, 500, 62, 34, C(255, 255, 255, 238));
poly([[106, 492], [202, 516], [114, 550]], INK);
poly([[112, 498], [194, 517], [118, 543]], C(246, 130, 38));     // dream carrot
capsule(140, 508, 150, 532, 5, C(214, 102, 26));
capsule(202, 516, 234, 486, 11, C(52, 162, 78));
capsule(202, 516, 240, 516, 11, C(52, 162, 78));
capsule(202, 516, 230, 544, 11, C(52, 162, 78));
circle(96, 486, 5, GOLD); circle(222, 470, 5, GOLD);             // dream sparkles
// The real carrot snack: untouched, inches from the nose. Tragic.
poly([[52, 884], [158, 906], [56, 922]], INK);
poly([[62, 888], [148, 905], [64, 916]], C(246, 130, 38));
capsule(92, 894, 98, 912, 5, C(214, 102, 26));
capsule(58, 902, 24, 876, 10, C(52, 162, 78));
capsule(58, 902, 20, 904, 10, C(52, 162, 78));
capsule(58, 902, 28, 928, 10, C(52, 162, 78));

// Tiny mouse in a scarf, hauling on the dropped rein with everything it has.
curve([628, 906], [690, 896], [716, 858], 8, C(246, 192, 202));  // tail
oellipse(592, 892, 42, 31, C(170, 174, 192), -0.15, 6);          // body, leaning back
ellipse(600, 902, 26, 17, C(226, 228, 238), -0.15);
ocapsule(560, 916, 528, 936, 15, C(170, 174, 192), 4);           // braced feet
oellipse(522, 940, 17, 10, INK, 0.2, 3);
circle(550, 868, 26, INK); circle(550, 868, 21, C(170, 174, 192)); // head
circle(536, 846, 14, INK); circle(536, 846, 10, C(170, 174, 192)); // ear
circle(536, 846, 6, C(248, 192, 202));
circle(542, 864, 4.5, INK);                                      // determined eye
capsule(532, 852, 550, 858, 5, INK);                             // exasperated brow
ellipse(528, 878, 12, 8, C(248, 192, 202), 0.4);                 // muzzle
circle(518, 874, 5, C(242, 124, 144));                           // nose
capsule(524, 886, 540, 890, 4, INK);                             // gritted mouth
ocapsule(562, 884, 598, 894, 17, RED, 4);                        // scarf
ocapsule(602, 898, 632, 934, 14, RED, 4);                        // scarf tail flying
capsule(614, 916, 640, 918, 5, GOLD);
ocapsule(556, 890, 506, 852, 11, C(170, 174, 192), 4);           // paws gripping rein
circle(504, 850, 10, INK); circle(504, 850, 7, C(248, 192, 202));
for (const [dx, dy] of [[500, 942], [548, 952], [640, 946]] as const)
  ellipse(dx, dy, 20, 8, SNOW_SH);                               // scuffed snow

// String lights sagging across the top of the frame.
for (let s = 0; s <= 100; s++) {
  const t = s / 100, x = lerp(-12, 1036, t), y = 58 + Math.sin(t * Math.PI) * 80;
  if (s % 5 === 0 && s > 0 && s < 100) {
    const cols = [C(255, 92, 92), C(255, 208, 82), C(112, 224, 142), C(112, 192, 255)];
    const bulb = cols[(s / 5) % 4];
    capsule(x, y, x, y + 10, 4, INK);
    glow(x, y + 22, 30, C(bulb[0], bulb[1], bulb[2], 80));
    circle(x, y + 22, 11, INK); circle(x, y + 22, 8, bulb);
    circle(x - 3, y + 19, 2.5, C(255, 255, 255, 220));
  } else circle(x, y, 3, C(18, 22, 46));
}
// Falling snow over everything, soft and sparse enough to keep shapes crisp.
for (let i = 0; i < 240; i++)
  circle(rnd() * W, rnd() * H, 2 + rnd() * 4.5, C(255, 255, 255, 140 + rnd() * 110));

// ============================== PNG ENCODER ==============================
const crcTable = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c;
}
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
const raw = new Uint8Array(H * (1 + W * 4));
for (let y = 0; y < H; y++) {
  raw[y * (1 + W * 4)] = 0; // filter: none, every row
  raw.set(buf.subarray(y * W * 4, (y + 1) * W * 4), y * (1 + W * 4) + 1);
}
const ihdr = new Uint8Array(13);
const dv = new DataView(ihdr.buffer);
dv.setUint32(0, W); dv.setUint32(4, H);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA, no interlace
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", new Uint8Array(0)),
]);
// Validation: exact size, fully opaque canvas, and the 1 MiB budget.
if (W !== 1024 || H !== 1024) throw new Error(`canvas must be 1024x1024, got ${W}x${H}`);
for (let i = 3; i < buf.length; i += 4)
  if (buf[i] !== 255) throw new Error("canvas has transparent pixels");
if (png.length > 1024 * 1024)
  throw new Error(`entry.png is ${png.length} bytes, over the 1 MiB limit`);
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, "entry.png");
writeFileSync(outPath, png);
console.log(`entry.png ${W}x${H} ${png.length} bytes -> ${outPath} (from ${fileURLToPath(import.meta.url)})`);
