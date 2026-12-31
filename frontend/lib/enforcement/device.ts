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

interface ScreenDetailEntry {
  label?: string;
  isInternal?: boolean;
  isPrimary?: boolean;
  width?: number;
  height?: number;
  availWidth?: number;
  availHeight?: number;
  left?: number;
  top?: number;
  devicePixelRatio?: number;
}

interface ScreenDetailsHandle extends EventTarget {
  screens?: ScreenDetailEntry[];
  currentScreen?: ScreenDetailEntry;
}

interface WindowWithScreenDetails extends Window {
  getScreenDetails?: () => Promise<ScreenDetailsHandle>;
}

export type ScreenViolationReason =
  | "extended"
  | "multiple_screens"
  | "display_modified"
  | "permission_revoked";

export interface ScreenMonitorOptions {
  onViolation: (reason: ScreenViolationReason) => void;
  onBlockedChange?: (blocked: boolean, reason: ScreenViolationReason | null) => void;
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

function readScreenGeometrySignature(): string | null {
  try {
    if (typeof screen === "undefined") return null;
    if (typeof screen.width !== "number" || typeof screen.height !== "number") return null;
    return `${screen.width}x${screen.height}`;
  } catch {
    return null;
  }
}

function buildDetailsSignature(screens: ScreenDetailEntry[] | undefined): string | null {
  if (!Array.isArray(screens)) return null;
  const entries = screens
    .map(
      (s) =>
        `${String(s.label ?? "")}|${Boolean(s.isInternal)}|${Boolean(s.isPrimary)}|${Number(s.width ?? 0)}x${Number(s.height ?? 0)}`,
    )
    .sort();
  return `${screens.length}:${entries.join(";")}`;
}

async function queryWindowManagementPermission(): Promise<PermissionState | "unsupported"> {
  try {
    if (
      typeof navigator === "undefined" ||
      !navigator.permissions ||
      typeof navigator.permissions.query !== "function"
    ) {
      return "unsupported";
    }
    const status = await navigator.permissions.query({
      name: "window-management" as PermissionName,
    });
    return status.state;
  } catch {
    return "unsupported";
  }
}

/**
 * Monitor multi-screen state and display modifications continuously via:
 * - `screen.isExtended` + `screen.change` event
 * - `window.getScreenDetails()` (`screens.length > 1`, `screenschange`, `currentscreenchange`, screen fingerprint changes) when permission is granted
 * - `window-management` permission revocation mid-exam
 * - `screen.width`x`screen.height` resolution changes + `SCREEN_POLL_MS` interval polling
 */
export function startScreenMonitor(
  optionsOrCallback: ScreenMonitorOptions | (() => void),
): () => void {
  const callbacks: ScreenMonitorOptions =
    typeof optionsOrCallback === "function"
      ? { onViolation: () => optionsOrCallback() }
      : optionsOrCallback;

  if (typeof screen === "undefined" || typeof window === "undefined") {
    callbacks.onBlockedChange?.(false, null);
    return () => {};
  }

  let stopped = false;
  let prevBlocked = false;
  let prevReason: ScreenViolationReason | null = null;
  let baselineGeometry = readScreenGeometrySignature();
  let baselineDetailsSig: string | null = null;
  let detailsHandle: ScreenDetailsHandle | null = null;
  let permStatusHandle: PermissionStatus | null = null;
  let hadGrantedPermission = false;
  let lastViolationAt = 0;

  const emitBlockedIfChanged = (blocked: boolean, reason: ScreenViolationReason | null) => {
    if (blocked !== prevBlocked || reason !== prevReason) {
      callbacks.onBlockedChange?.(blocked, reason);
    }
  };

  const triggerViolation = (reason: ScreenViolationReason) => {
    const now = Date.now();
    // Coalesce twin browser events from the exact same hardware plug-in (< 1500 ms).
    if (now - lastViolationAt < 1500) return;
    lastViolationAt = now;
    callbacks.onViolation(reason);
  };

  const ensureDetailsHandle = async () => {
    if (stopped || detailsHandle) return;
    const win = window as WindowWithScreenDetails;
    if (typeof win.getScreenDetails !== "function") return;
    const permState = await queryWindowManagementPermission();
    if (stopped) return;
    if (permState === "granted") {
      hadGrantedPermission = true;
      try {
        const handle = await win.getScreenDetails();
        if (stopped || !handle) return;
        detailsHandle = handle;
        baselineDetailsSig = buildDetailsSignature(handle.screens);
        handle.addEventListener?.("screenschange", onScreensChangeEvent);
        handle.addEventListener?.("currentscreenchange", onRegularCheckEvent);
      } catch {
        // Ignore silent failure; polling + screen.isExtended still runs.
      }
    }
  };

  const evaluate = async (fromScreensChange: boolean) => {
    if (stopped) return;

    await ensureDetailsHandle();
    if (stopped) return;

    const permState = await queryWindowManagementPermission();
    if (stopped) return;

    if (permState === "granted") {
      hadGrantedPermission = true;
    }

    const isExtended = readIsExtended() === true;
    let screenCount: number | null = null;
    let nextDetailsSig: string | null = null;
    if (detailsHandle && Array.isArray(detailsHandle.screens)) {
      screenCount = detailsHandle.screens.length;
      nextDetailsSig = buildDetailsSignature(detailsHandle.screens);
    }

    const nextGeometry = readScreenGeometrySignature();
    let blocked = false;
    let reason: ScreenViolationReason | null = null;

    if (hadGrantedPermission && permState !== "granted" && permState !== "unsupported") {
      blocked = true;
      reason = "permission_revoked";
    } else if (isExtended) {
      blocked = true;
      reason = "extended";
    } else if (screenCount !== null && screenCount > 1) {
      blocked = true;
      reason = "multiple_screens";
    }

    let displayModified = false;
    if (
      baselineGeometry !== null &&
      nextGeometry !== null &&
      nextGeometry !== baselineGeometry
    ) {
      displayModified = true;
    }
    if (
      baselineDetailsSig !== null &&
      nextDetailsSig !== null &&
      nextDetailsSig !== baselineDetailsSig
    ) {
      displayModified = true;
    }
    if (fromScreensChange) {
      displayModified = true;
    }

    if (nextGeometry !== null) {
      baselineGeometry = nextGeometry;
    }
    if (nextDetailsSig !== null) {
      baselineDetailsSig = nextDetailsSig;
    }

    emitBlockedIfChanged(blocked, reason);

    if (!prevBlocked && blocked && reason) {
      triggerViolation(reason);
    } else if (displayModified) {
      triggerViolation(reason ?? "display_modified");
    }

    prevBlocked = blocked;
    prevReason = reason;
  };

  const onRegularCheckEvent = () => {
    void evaluate(false);
  };

  const onScreensChangeEvent = () => {
    void evaluate(true);
  };

  void evaluate(false);

  if (
    typeof navigator !== "undefined" &&
    navigator.permissions &&
    typeof navigator.permissions.query === "function"
  ) {
    navigator.permissions
      .query({ name: "window-management" as PermissionName })
      .then((status) => {
        if (stopped) return;
        permStatusHandle = status;
        if (status.state === "granted") {
          hadGrantedPermission = true;
        }
        status.addEventListener?.("change", onRegularCheckEvent);
      })
      .catch(() => {
        // Unsupported permission name.
      });
  }

  const timer = setInterval(onRegularCheckEvent, SCREEN_POLL_MS);
  const scr = screen as ScreenWithDetails & EventTarget;
  const hasScreenTarget = typeof scr.addEventListener === "function";
  if (hasScreenTarget) {
    scr.addEventListener("change", onRegularCheckEvent);
  }
  window.addEventListener("resize", onRegularCheckEvent);
  window.addEventListener("focus", onRegularCheckEvent);
  document.addEventListener("visibilitychange", onRegularCheckEvent);

  return () => {
    stopped = true;
    clearInterval(timer);
    if (hasScreenTarget && typeof scr.removeEventListener === "function") {
      scr.removeEventListener("change", onRegularCheckEvent);
    }
    window.removeEventListener("resize", onRegularCheckEvent);
    window.removeEventListener("focus", onRegularCheckEvent);
    document.removeEventListener("visibilitychange", onRegularCheckEvent);
    detailsHandle?.removeEventListener?.("screenschange", onScreensChangeEvent);
    detailsHandle?.removeEventListener?.("currentscreenchange", onRegularCheckEvent);
    permStatusHandle?.removeEventListener?.("change", onRegularCheckEvent);
  };
}
