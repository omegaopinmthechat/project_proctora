import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import sharp, { type OverlayOptions } from "sharp";
import { logger } from "../../core/logger/logger.js";

const QR_INNER_SIZE = 640;
const FRAME_PADDING = 20;
const QR_OUTER_SIZE = QR_INNER_SIZE + FRAME_PADDING * 2;
const BADGE_SIZE = 152;
const MASCOT_SIZE = 124;

let cachedCenterLayersPromise: Promise<{ badgePng: Buffer; mascotPng: Buffer } | null> | null = null;
let warnedMissingMascot = false;

async function resolveDoodlePath(): Promise<string | null> {
  const candidates = [
    path.resolve(process.cwd(), "public", "doodle.png"),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../public/doodle.png"),
  ];
  for (const candidate of candidates) {
    try {
      await readFile(candidate);
      return candidate;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function getCenterLayers(): Promise<{ badgePng: Buffer; mascotPng: Buffer } | null> {
  if (!cachedCenterLayersPromise) {
    cachedCenterLayersPromise = (async () => {
      const doodlePath = await resolveDoodlePath();
      if (!doodlePath) {
        if (!warnedMissingMascot) {
          warnedMissingMascot = true;
          logger.warn("QR center mascot backend/public/doodle.png not found; rendering plain QR");
        }
        return null;
      }

      const badgeSvg = Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="${BADGE_SIZE}" height="${BADGE_SIZE}" viewBox="0 0 ${BADGE_SIZE} ${BADGE_SIZE}">
          <rect x="3" y="3" width="${BADGE_SIZE - 6}" height="${BADGE_SIZE - 6}" rx="26" ry="26" fill="#FFFFFF" stroke="#1C1A24" stroke-width="5"/>
        </svg>`,
        "utf8",
      );

      const [badgePng, rawDoodle] = await Promise.all([
        sharp(badgeSvg).png().toBuffer(),
        readFile(doodlePath),
      ]);

      const mascotPng = await sharp(rawDoodle)
        .resize(MASCOT_SIZE, MASCOT_SIZE, {
          fit: "contain",
          background: { r: 0, g: 0, b: 0, alpha: 0 },
        })
        .png()
        .toBuffer();

      return { badgePng, mascotPng };
    })().catch((err) => {
      cachedCenterLayersPromise = null;
      logger.warn(
        { error: err instanceof Error ? err.message : "unknown_qr_mascot_error" },
        "Failed to prepare QR mascot overlay; falling back to plain QR",
      );
      return null;
    });
  }
  return cachedCenterLayersPromise;
}

function buildFrameOverlaySvg(): Buffer {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${QR_OUTER_SIZE}" height="${QR_OUTER_SIZE}" viewBox="0 0 ${QR_OUTER_SIZE} ${QR_OUTER_SIZE}">
      <rect x="3" y="3" width="${QR_OUTER_SIZE - 6}" height="${QR_OUTER_SIZE - 6}" rx="28" ry="28" fill="none" stroke="#1C1A24" stroke-width="6"/>
      <rect x="11" y="11" width="${QR_OUTER_SIZE - 22}" height="${QR_OUTER_SIZE - 22}" rx="22" ry="22" fill="none" stroke="#FFD51E" stroke-width="4"/>
    </svg>`,
    "utf8",
  );
}

/**
 * Generates a high-error-correction Proctora-branded PNG QR code for a quiz share URL
 * with `backend/public/doodle.png` centered inside a white rounded badge.
 */
export async function generateQuizQrPng(shareUrl: string): Promise<Buffer> {
  const qrBuffer = await QRCode.toBuffer(shareUrl, {
    errorCorrectionLevel: "H",
    type: "png",
    width: QR_INNER_SIZE,
    margin: 4,
    color: {
      dark: "#5003C0",
      light: "#FFFFFF",
    },
  });

  const frameSvg = buildFrameOverlaySvg();
  const centerLayers = await getCenterLayers();

  const badgeOffset = Math.round((QR_OUTER_SIZE - BADGE_SIZE) / 2);
  const mascotOffset = Math.round((QR_OUTER_SIZE - MASCOT_SIZE) / 2);

  const composites: OverlayOptions[] = [
    { input: qrBuffer, left: FRAME_PADDING, top: FRAME_PADDING },
    { input: frameSvg, left: 0, top: 0 },
  ];

  if (centerLayers) {
    composites.push(
      { input: centerLayers.badgePng, left: badgeOffset, top: badgeOffset },
      { input: centerLayers.mascotPng, left: mascotOffset, top: mascotOffset },
    );
  }

  return sharp({
    create: {
      width: QR_OUTER_SIZE,
      height: QR_OUTER_SIZE,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite(composites)
    .png()
    .toBuffer();
}

export function sanitizeQrFilename(title: string, shareSlug: string): string {
  const cleanTitle = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const cleanSlug = shareSlug.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24);
  const suffix = cleanTitle || cleanSlug || "quiz";
  return `proctora-qr-${suffix}.png`;
}
