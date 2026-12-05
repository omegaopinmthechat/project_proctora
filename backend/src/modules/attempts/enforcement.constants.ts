// All enforcement constants, patterns, thresholds, and limits. Import from here; never hardcode elsewhere.

export const DEVICE_CLASSES = ["desktop", "mobile_tablet"] as const;
export const VM_VERDICTS = ["clear", "weak", "unknown"] as const;
export const SCREEN_PERMISSIONS = ["granted", "denied", "prompt", "unsupported"] as const;
export const PROCTOR_REVIEW_ACTIONS = ["dismiss_and_grant_attempt", "mark_reviewed"] as const;

export const ENFORCEMENT_EVENT_TYPES = ["multi_screen_detected", "devtools_detected"] as const;

export const DEVICE_STRING_MAX = 256;

export const VM_STRONG_RENDERER_PATTERNS =
  /vmware|virtualbox|vbox|parallels|qemu|virtio|hyper-?v|bochs|xen|kvm/i;

export const VM_WEAK_RENDERER_PATTERNS =
  /llvmpipe|swiftshader|softpipe|microsoft basic render/i;

export const VM_WEAK_MAX_CORES = 2;
export const VM_WEAK_MAX_MEMORY_GB = 2;

export const MOBILE_UA_REGEX = /Android|iPhone|iPad|iPod|Mobile|Tablet/i;
export const MAC_UA_REGEX = /Macintosh/i;

export const EXAM_TAB_HEADER = "X-Exam-Tab";

export const RATE_LIMIT_ACTIVE_EXAM = 60;
export const RATE_LIMIT_TERMINATE_ATTEMPT = 10;
