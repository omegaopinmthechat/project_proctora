import {
  ACCEPTED_EXTENSIONS,
  IMPORT_MAX_FILE_BYTES,
} from "./constants";
import type { ImportError, SupportedExtension } from "./types";

export interface FileMeta {
  name: string;
  size: number;
}

export function getFileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  if (dot < 0) return "";
  return fileName.slice(dot).toLowerCase();
}

export function validateImportFile(
  file: FileMeta,
): { ok: true; ext: SupportedExtension } | { ok: false; error: ImportError } {
  const ext = getFileExtension(file.name);
  if (!ACCEPTED_EXTENSIONS.includes(ext as SupportedExtension)) {
    return {
      ok: false,
      error: {
        row: 0,
        value: file.name,
        message: "Unsupported file type",
      },
    };
  }

  if (file.size > IMPORT_MAX_FILE_BYTES) {
    return {
      ok: false,
      error: {
        row: 0,
        value: file.name,
        message: `File exceeds IMPORT_MAX_FILE_BYTES (${IMPORT_MAX_FILE_BYTES / (1024 * 1024)} MB).`,
      },
    };
  }

  return { ok: true, ext: ext as SupportedExtension };
}

export async function readFileAsArrayBuffer(file: Blob): Promise<ArrayBuffer> {
  return file.arrayBuffer();
}
