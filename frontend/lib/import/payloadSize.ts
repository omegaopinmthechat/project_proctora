import { SERVER_QUIZ_JSON_LIMIT_BYTES } from "./constants";

export function estimatePayloadUtf8Bytes(payload: unknown): number {
  return new TextEncoder().encode(JSON.stringify(payload)).length;
}

export function checkQuizPayloadSize(payload: unknown): {
  ok: boolean;
  bytes: number;
  limitBytes: number;
  message?: string;
} {
  const bytes = estimatePayloadUtf8Bytes(payload);
  if (bytes > SERVER_QUIZ_JSON_LIMIT_BYTES) {
    return {
      ok: false,
      bytes,
      limitBytes: SERVER_QUIZ_JSON_LIMIT_BYTES,
      message: "This import would make the quiz too large to save.",
    };
  }
  return {
    ok: true,
    bytes,
    limitBytes: SERVER_QUIZ_JSON_LIMIT_BYTES,
  };
}
