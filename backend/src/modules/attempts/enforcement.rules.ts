// Pure enforcement rules — no Express or Prisma imports.

import {
  DEVICE_CLASSES,
  MAC_UA_REGEX,
  MOBILE_UA_REGEX,
  SCREEN_PERMISSIONS,
  VM_STRONG_RENDERER_PATTERNS,
  VM_VERDICTS,
  VM_WEAK_MAX_CORES,
  VM_WEAK_MAX_MEMORY_GB,
  VM_WEAK_RENDERER_PATTERNS,
} from "./enforcement.constants.js";

export type DeviceClass = (typeof DEVICE_CLASSES)[number];
export type VmVerdict = (typeof VM_VERDICTS)[number];
export type ScreenPermission = (typeof SCREEN_PERMISSIONS)[number];

export interface ScreensReportInput {
  isExtended: boolean | null;
  screenCount: number | null;
  apiAvailable: boolean;
  permission: ScreenPermission;
}

export interface VmReportInput {
  webglVendor: string | null;
  webglRenderer: string | null;
  hardwareConcurrency: number | null;
  deviceMemory: number | null;
}

export interface DeviceClassReportInput {
  deviceClass: DeviceClass;
  maxTouchPoints: number;
}

export interface DeviceClassHeadersInput {
  userAgent?: string | null;
  secChUaMobile?: string | null;
}

/**
 * Determine effective device class per P3:
 * Treats device as `mobile_tablet` only when the client reports `mobile_tablet`,
 * `maxTouchPoints >= 1`, AND either `User-Agent`/`Sec-CH-UA-Mobile` agrees or the UA
 * indicates iPadOS (`Macintosh` + `maxTouchPoints > 1`). Any disagreement falls back
 * to `desktop` (stricter).
 */
export function effectiveDeviceClass(
  report: DeviceClassReportInput,
  headers: DeviceClassHeadersInput,
): DeviceClass {
  if (report.deviceClass !== "mobile_tablet" || report.maxTouchPoints < 1) {
    return "desktop";
  }

  const ua = (headers.userAgent ?? "").trim();
  const chMobile = (headers.secChUaMobile ?? "").trim();

  const headerAgrees =
    chMobile === "?1" ||
    MOBILE_UA_REGEX.test(ua) ||
    (MAC_UA_REGEX.test(ua) && report.maxTouchPoints > 1);

  return headerAgrees ? "mobile_tablet" : "desktop";
}

/**
 * Evaluate multi-screen check report per P5 / D4:
 * - `"multiple"` if `isExtended === true` or `screenCount > 1`
 * - `"unavailable"` if API is missing, permission is not `"granted"`, or `screenCount` is null/invalid
 * - `"ok"` otherwise
 */
export function evaluateScreens(
  screens: ScreensReportInput | undefined | null,
): "ok" | "unavailable" | "multiple" {
  if (!screens) {
    return "unavailable";
  }

  if (screens.isExtended === true || (screens.screenCount !== null && screens.screenCount > 1)) {
    return "multiple";
  }

  if (!screens.apiAvailable || screens.permission !== "granted" || screens.screenCount === null || screens.screenCount < 1) {
    return "unavailable";
  }

  return "ok";
}

/**
 * Classify client-reported hardware / WebGL signals per P4:
 * - `"strong"` (blocks start) if renderer or vendor matches `VM_STRONG_RENDERER_PATTERNS`
 * - `"weak"` (flag only) if renderer matches `VM_WEAK_RENDERER_PATTERNS`, or low core count/memory
 * - `"unknown"` (flag only) if WebGL unavailable or renderer/vendor empty
 * - `"clear"` otherwise
 */
export function classifyVm(
  vm: VmReportInput | undefined | null,
): { verdict: VmVerdict | "strong" } {
  const vendor = vm?.webglVendor?.trim() ?? "";
  const renderer = vm?.webglRenderer?.trim() ?? "";

  if (
    (renderer.length > 0 && VM_STRONG_RENDERER_PATTERNS.test(renderer)) ||
    (vendor.length > 0 && VM_STRONG_RENDERER_PATTERNS.test(vendor))
  ) {
    return { verdict: "strong" };
  }

  const hasWeakRenderer = renderer.length > 0 && VM_WEAK_RENDERER_PATTERNS.test(renderer);
  const hasLowCores =
    vm?.hardwareConcurrency !== null &&
    vm?.hardwareConcurrency !== undefined &&
    vm.hardwareConcurrency <= VM_WEAK_MAX_CORES;
  const hasLowMemory =
    vm?.deviceMemory !== null &&
    vm?.deviceMemory !== undefined &&
    vm.deviceMemory <= VM_WEAK_MAX_MEMORY_GB;

  if (hasWeakRenderer || hasLowCores || hasLowMemory) {
    return { verdict: "weak" };
  }

  if (!vm || renderer.length === 0 || vendor.length === 0) {
    return { verdict: "unknown" };
  }

  return { verdict: "clear" };
}
