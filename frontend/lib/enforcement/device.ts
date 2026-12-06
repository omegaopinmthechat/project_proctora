// Device-class, multi-screen, and WebGL/hardware probes (§6.2). All helpers never throw.

import type { DeviceClass, ScreensReport, VmReport } from "../types";
import {
  MOBILE_UA_REGEX,
  SCREEN_POLL_MS,
  VM_STRONG_RENDERER_PATTERNS,
  VM_WEAK_MAX_CORES,
  VM_WEAK_MAX_MEMORY_GB,
  VM_WEAK_RENDERER_PATTERNS,
} from "./constants";

interface NavigatorWithCapabilities extends Navigator {
  userAgentData?: { mobile?: boolean };
  deviceMemory?: number;
}

interface ScreenWithDetails extends Screen {
  isExtended?: boolean;
}

interface WindowWithScreenDetails extends Window {
  getScreenDetails?: () => Promise<{ screens?: unknown[] }>;
}

interface WebGLDebugRendererInfoExt {
  UNMASKED_VENDOR_WEBGL: number;
  UNMASKED_RENDERER_WEBGL: number;
}

function readIsExtended(): boolean | null {
  try {
    if (typeof screen === "undefined") return null;
    const val = (screen as ScreenWithDetails).isExtended;
    return typeof val === "boolean" ? val : null;
  } catch {
    return null;
  }
}

/** Detect coarse device class per P3. Never throws. */
export function detectDeviceClass(): { deviceClass: DeviceClass; maxTouchPoints: number } {
  try {
    if (typeof navigator === "undefined") {
      return { deviceClass: "desktop", maxTouchPoints: 0 };
    }

    const nav = navigator as NavigatorWithCapabilities;
    const maxTouchPoints =
      typeof nav.maxTouchPoints === "number" && Number.isFinite(nav.maxTouchPoints)
        ? Math.max(0, Math.trunc(nav.maxTouchPoints))
        : 0;
    const ua = typeof nav.userAgent === "string" ? nav.userAgent : "";
    const platform = typeof nav.platform === "string" ? nav.platform : "";
    const uaDataMobile = nav.userAgentData?.mobile === true;
    const isIpadDesktopMode = platform === "MacIntel" && maxTouchPoints > 1;

    const isMobileOrTablet =
      maxTouchPoints > 0 &&
      (uaDataMobile || MOBILE_UA_REGEX.test(ua) || isIpadDesktopMode);

    return {
      deviceClass: isMobileOrTablet ? "mobile_tablet" : "desktop",
      maxTouchPoints,
    };
  } catch {
    return { deviceClass: "desktop", maxTouchPoints: 0 };
  }
}

/**
 * Request multi-screen capability & screen count (§6.2).
 * Must be invoked from a direct user gesture so `getScreenDetails()` can prompt.
 */
export async function requestScreenReport(): Promise<ScreensReport> {
  const isExtended = readIsExtended();
  try {
    if (typeof window === "undefined") {
      return {
        isExtended,
        screenCount: null,
        apiAvailable: false,
        permission: "unsupported",
      };
    }

    const win = window as WindowWithScreenDetails;
    const api = typeof win.getScreenDetails === "function";
    if (!api) {
      return {
        isExtended,
        screenCount: null,
        apiAvailable: false,
        permission: "unsupported",
      };
    }

    const details = await win.getScreenDetails!();
    const screenCount = Array.isArray(details?.screens) ? details.screens.length : null;
    return {
      isExtended: readIsExtended(),
      screenCount,
      apiAvailable: true,
      permission: "granted",
    };
  } catch (e) {
    const errName = e instanceof DOMException ? e.name : "";
    return {
      isExtended: readIsExtended(),
      screenCount: null,
      apiAvailable: true,
      permission: errName === "NotAllowedError" ? "denied" : "unsupported",
    };
  }
}

/** Collect raw WebGL vendor/renderer, hardwareConcurrency, and deviceMemory (§6.2). */
export function probeVm(): VmReport {
  let webglVendor: string | null = null;
  let webglRenderer: string | null = null;
  let hardwareConcurrency: number | null = null;
  let deviceMemory: number | null = null;

  try {
    if (typeof navigator !== "undefined") {
      const nav = navigator as NavigatorWithCapabilities;
      if (
        typeof nav.hardwareConcurrency === "number" &&
        Number.isFinite(nav.hardwareConcurrency) &&
        nav.hardwareConcurrency >= 0
      ) {
        hardwareConcurrency = Math.trunc(nav.hardwareConcurrency);
      }
      if (
        typeof nav.deviceMemory === "number" &&
        Number.isFinite(nav.deviceMemory) &&
        nav.deviceMemory >= 0
      ) {
        deviceMemory = nav.deviceMemory;
      }
    }

    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      const gl =
        (canvas.getContext("webgl") as WebGLRenderingContext | null) ??
        (canvas.getContext("experimental-webgl") as WebGLRenderingContext | null);
      if (gl) {
        const ext = gl.getExtension(
          "WEBGL_debug_renderer_info",
        ) as WebGLDebugRendererInfoExt | null;
        if (ext) {
          const rawVendor = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL);
          const rawRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
          if (typeof rawVendor === "string" && rawVendor.trim().length > 0) {
            webglVendor = rawVendor.trim();
          }
          if (typeof rawRenderer === "string" && rawRenderer.trim().length > 0) {
            webglRenderer = rawRenderer.trim();
          }
        }
      }
    }
  } catch {
    // Missing WebGL/hardware capabilities leave values null without throwing.
  }

  return {
    webglVendor,
    webglRenderer,
    hardwareConcurrency,
    deviceMemory,
  };
}

/** Match backend `classifyVm`: returns `"clear"` only when hardware/WebGL pass cleanly. */
export function classifyVmReport(vm: VmReport | null | undefined): "clear" | "suspected" {
  const vendor = vm?.webglVendor?.trim() ?? "";
  const renderer = vm?.webglRenderer?.trim() ?? "";

  if (
    (renderer.length > 0 && VM_STRONG_RENDERER_PATTERNS.test(renderer)) ||
    (vendor.length > 0 && VM_STRONG_RENDERER_PATTERNS.test(vendor))
  ) {
    return "suspected";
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
    return "suspected";
  }

  if (!vm || renderer.length === 0 || vendor.length === 0) {
    return "suspected";
  }

  return "clear";
}

/**
 * Monitor `screen.isExtended` continuously via `change` event + interval polling.
 * Fires `onMultiScreen()` only on false -> true transitions.
 */
export function startScreenMonitor(onMultiScreen: () => void): () => void {
  if (typeof screen === "undefined" || typeof window === "undefined") {
    return () => {};
  }

  let prevExtended = readIsExtended() === true;
  let stopped = false;

  const checkTransition = () => {
    if (stopped) return;
    const nextExtended = readIsExtended() === true;
    if (!prevExtended && nextExtended) {
      onMultiScreen();
    }
    prevExtended = nextExtended;
  };

  const timer = setInterval(checkTransition, SCREEN_POLL_MS);
  const scr = screen as ScreenWithDetails & EventTarget;
  const hasEventTarget = typeof scr.addEventListener === "function";
  if (hasEventTarget) {
    scr.addEventListener("change", checkTransition);
  }

  return () => {
    stopped = true;
    clearInterval(timer);
    if (hasEventTarget && typeof scr.removeEventListener === "function") {
      scr.removeEventListener("change", checkTransition);
    }
  };
}
