/* eslint-disable */
// @ts-nocheck
import type { Actor } from "./actor";
import { Board, Grid } from "./board";
import { clamp } from "./math";
import { blush, harden, stamp } from "./stamp";
import { tintRgb, type Rgb } from "./tint";

type Shown = Actor["shown"];
type Eye = { x: number; y: number; w: number; h: number };

const SIZE = 40;
const RADIUS = 12;
const FLOOR = 32;
const MIDDLE = 19.5;
const TOOTH = Math.PI / 3;
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const SHADES: Rgb[] = [
  [22, 45, 130],
  [40, 84, 205],
  [88, 140, 240],
  [152, 194, 252],
  [226, 240, 255],
];
const SHADOW: Rgb = [30, 55, 140];
const MOON: Rgb = [190, 218, 255];
const GLINT: Rgb = [225, 238, 255];
const INK: Rgb = [12, 22, 74];
const PINK: Rgb = [255, 122, 110];
const PLACE = { size: SIZE, em: 24, middle: 20 };
const HEARTS = [
  { x: 8, rise: 1 },
  { x: 28, rise: 0.7 },
];

let boards: { picture: Board; art: Board } | null = null;

const openBoards = () => ({ picture: new Board(SIZE), art: new Board(SIZE, { willReadFrequently: true }) });

function tinter({ tint }: Actor) {
  const known = new Map<Rgb, Rgb>();
  return (rgb: Rgb) => {
    const color = known.get(rgb) ?? tintRgb(rgb, tint);
    known.set(rgb, color);
    return color;
  };
}

function bodyAt(gx: number, gy: number, s: Shown) {
  const lift = Math.round(s.y * RADIUS);
  const y = (FLOOR - lift - gy) / (RADIUS * s.sy) - 1;
  const x = (gx - MIDDLE) / (RADIUS * s.sx) - s.lean * (y + 1);
  return { x, y };
}

function geared(d: number, x: number, y: number, cog: number) {
  const length = Math.sqrt(d);
  const angle = ((((Math.atan2(y, x) + cog + TOOTH / 2) % TOOTH) + TOOTH) % TOOTH) - TOOTH / 2;
  const side = Math.abs(length * Math.sin(angle));
  const tooth = Math.hypot(Math.max(0, side - 0.13), Math.max(0, length * Math.cos(angle) - 0.98)) - 0.11;
  return (1 + Math.min(length - 0.8, tooth)) ** 2;
}

function distance(x: number, y: number, form: number, { gear, cog }: Shown) {
  let d = x * x + y * y;
  if (form > 0.01) {
    const square = (Math.abs(x) ** 8 + Math.abs(y) ** 8) ** 0.25 * 1.18;
    d += (square - d) * Math.min(1, form) * (1 - gear);
  }
  if (gear > 0.01) d += (geared(d, x, y, cog) - d) * gear;
  return d;
}

function isScattered(gx: number, gy: number, { move, t }: Shown) {
  if (move <= 0.05) return false;
  const noise = Math.sin(gx * 12.99 + gy * 78.23 + Math.floor(t * 12) * 3.7) * 43758.5;
  return noise - Math.floor(noise) < move * 0.42;
}

function shadeAt(gx: number, gy: number, x: number, y: number, d: number, { t, pulse }: Shown) {
  let light = x * -0.42 + y * 0.62 + Math.sqrt(Math.max(0, 1 - d)) * 0.55 + 0.32;
  light += Math.sin(y * 7 - t * 3.2) > 0.62 ? -0.26 : 0;
  if (pulse > 0.15) light += pulse * 0.3;
  const dithered = clamp(light, 0, 0.999) * 4 + (DITHER[(gy % 4) * 4 + (gx % 4)] / 16 - 0.5) * 0.85;
  return SHADES[clamp(Math.round(dithered), 0, 4)];
}

function paintShadow(grid: Grid, { y, sx }: Shown) {
  const width = Math.round(RADIUS * sx * 0.8 - Math.round(y * RADIUS) * 0.3);
  for (let x = -width; x <= width; x++)
    for (let row = 0; row < 2; row++) if (Math.abs(x) < width - row * 2) grid.put(20 + x, FLOOR + 1 + row, SHADOW, 56);
}

function paintBody(grid: Grid, { shown, form, dark }: Actor) {
  const outline = dark ? MOON : SHADES[0];
  grid.each((gx, gy) => {
    const { x, y } = bodyAt(gx, gy, shown);
    const d = distance(x, y, form.x, shown);
    if (d > 1.02 || isScattered(gx, gy, shown)) return;
    grid.put(gx, gy, d > 0.83 ? outline : shadeAt(gx, gy, x, y, d, shown));
  });
}

function eyeOf(side: number, s: Shown): Eye {
  const [wide, tall] = side < 0 ? s.look : s.look.slice(2);
  const facing = Math.cos(s.yaw + s.turn);
  const ca = Math.cos(s.rolled);
  const sa = Math.sin(s.rolled);
  const width = Math.max(2, Math.round(3 * wide));
  const height = Math.max(1, Math.round(6 * tall * s.lid));
  const [w, h] = Math.abs(sa) > 0.71 ? [height, width] : [width, height];
  const dx = Math.sin(s.yaw + s.turn) * 0.8 * RADIUS * s.sx + side * 4.2 * Math.max(0.4, facing);
  const dy = (Math.sin(s.pitch) + Math.sin(s.turn) * 0.19) * 0.8 * RADIUS;
  const lift = Math.round(s.y * RADIUS);
  return {
    x: Math.round(MIDDLE + dx * ca + dy * sa - w / 2 + s.lean * RADIUS),
    y: Math.round(FLOOR - lift - RADIUS * s.sy + dx * sa - dy * ca - h / 2),
    w,
    h,
  };
}

function paintEyes(grid: Grid, { shown, form }: Actor) {
  if (Math.cos(shown.yaw + shown.turn) <= 0 || shown.w <= 0) return;
  const isInside = (gx: number, gy: number) => {
    const { x, y } = bodyAt(gx, gy, shown);
    return (form.x > 0.5 ? Math.max(x * x, y * y) * 1.1 : x * x + y * y) < 0.86;
  };
  for (const eye of [eyeOf(-1, shown), eyeOf(1, shown)])
    for (let x = 0; x < eye.w; x++)
      for (let y = 0; y < eye.h; y++)
        if (isInside(eye.x + x, eye.y + y)) grid.put(eye.x + x, eye.y + y, x === 0 && y === 0 && eye.h > 2 ? GLINT : INK);
}

export function pixel(context: CanvasRenderingContext2D, actor: Actor, px: number) {
  const { picture, art } = (boards ??= openBoards());
  const { burst, tone, dough } = actor.shown;
  const grid = new Grid(SIZE, tinter(actor));
  paintShadow(grid, actor.shown);
  paintBody(grid, actor);
  paintEyes(grid, actor);
  if (burst > 0.12) for (const { x, rise } of HEARTS) grid.heart(x, Math.round(4 + burst * 14 * rise), PINK);
  grid.drawOn(picture);
  stamp(art.context, picture.canvas, actor, PLACE);
  if (tone) blush(art.context, tone, PLACE);
  if (dough.path) art.context.putImageData(harden(art.context, SIZE), 0, 0);

  const cell = px < SIZE ? px / SIZE : Math.floor(px / SIZE);
  const side = cell * SIZE;
  const edge = (px - side) / 2;
  context.clearRect(0, 0, px, px);
  context.imageSmoothingEnabled = px < SIZE;
  context.imageSmoothingQuality = "high";
  context.drawImage(art.canvas, 0, 0, SIZE, SIZE, edge, edge, side, side);
}
