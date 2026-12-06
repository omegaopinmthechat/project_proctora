// All frontend enforcement constants, thresholds, and patterns. Single source of truth (§6.1).

export const SCREEN_POLL_MS = 2000;
export const DEVTOOLS_POLL_MS = 500;
export const DEVTOOLS_PAUSE_THRESHOLD_MS = 100;
export const DEVTOOLS_LOOP_INTERVAL_MS = 50;
export const EXAM_LOCK_POLL_MS = 10000;
export const ATTEMPT_POLL_MS = 15000;
export const EXAM_CLOSE_DELAY_MS = 5000;
export const EXAM_CLOSE_FALLBACK_MS = 500;

export const LOCKDOWN_INITIAL_BURST = 500;
export const LOCKDOWN_FLOOD_BATCH = 50;
export const LOCKDOWN_FLOOD_INTERVAL_MS = 250;
export const LOCKDOWN_CLEAR_EVERY_BATCHES = 3;
export const LOCKDOWN_MAX_MESSAGES_PER_SEC = 400;

export const NOISE_PAYLOAD_MIN_CHARS = 1024;
export const NOISE_PAYLOAD_MAX_CHARS = 4096;

export const EXAM_TAB_HEADER = "X-Exam-Tab";

export const MOBILE_UA_REGEX = /Android|iPhone|iPad|iPod|Mobile|Tablet/i;

export const VM_STRONG_RENDERER_PATTERNS =
  /vmware|virtualbox|vbox|parallels|qemu|virtio|hyper-?v|bochs|xen|kvm/i;

export const VM_WEAK_RENDERER_PATTERNS =
  /llvmpipe|swiftshader|softpipe|microsoft basic render/i;

export const VM_WEAK_MAX_CORES = 2;
export const VM_WEAK_MAX_MEMORY_GB = 2;
