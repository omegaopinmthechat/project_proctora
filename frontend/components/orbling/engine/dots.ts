/* eslint-disable */
// @ts-nocheck
import { clamp } from "./math";

export type Blob = { x: number; y: number; r: number; sx: number; sy: number };
type Point = [x: number, y: number];

const RIGHT = Math.PI / 2;

const write = (value: number) => value.toFixed(4);
const at = ([x, y]: Point) => `${write(x)} ${write(y)}`;
const from = (x: number, y: number, angle: number, distance: number): Point => [
  x + Math.cos(angle) * distance,
  y + Math.sin(angle) * distance,
];

export const circle = ({ x, y, r, sx, sy }: Blob) => {
  const wide = write(r * sx);
  const tall = write(r * sy);
  return `M${at([x - r * sx, y])}a${wide} ${tall} 0 1 0 ${write(2 * r * sx)} 0a${wide} ${tall} 0 1 0 ${write(-2 * r * sx)} 0Z`;
};

const overlap = (near: number, far: number, apart: number) =>
  apart < near + far ? Math.acos(clamp((near ** 2 + apart * apart - far ** 2) / (2 * near * apart), -1, 1)) : 0;

export function neck(a: Blob, b: Blob, reach: number) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const apart = Math.hypot(dx, dy);
  const sum = a.r + b.r;
  if (apart < 1e-4 || apart >= sum + reach || apart <= Math.abs(a.r - b.r)) return "";

  const thickness = 0.62 * (1 - clamp((apart - sum) / reach)) ** 0.8;
  const axis = Math.atan2(dy, dx);
  const wide = Math.acos(clamp((a.r - b.r) / apart, -1, 1));
  const hidden = { a: overlap(a.r, b.r, apart), b: overlap(b.r, a.r, apart) };
  const onA = hidden.a + (wide - hidden.a) * thickness;
  const onB = Math.PI - hidden.b - (Math.PI - hidden.b - wide) * thickness;

  const p1 = from(a.x, a.y, axis + onA, a.r);
  const p2 = from(a.x, a.y, axis - onA, a.r);
  const p3 = from(b.x, b.y, axis + onB, b.r);
  const p4 = from(b.x, b.y, axis - onB, b.r);
  const pull = Math.min(thickness * 2.4, Math.hypot(p1[0] - p3[0], p1[1] - p3[1]) / sum) * Math.min(1, (apart * 2) / sum);
  const handle = ([x, y]: Point, angle: number, radius: number) => at(from(x, y, angle, radius * pull));

  const top = `C${handle(p1, axis + onA - RIGHT, a.r)} ${handle(p3, axis + onB + RIGHT, b.r)} ${at(p3)}`;
  const bottom = `C${handle(p4, axis - onB - RIGHT, b.r)} ${handle(p2, axis - onA + RIGHT, a.r)} ${at(p2)}`;
  return `M${at(p1)}${top}L${at(p4)}${bottom}Z`;
}
