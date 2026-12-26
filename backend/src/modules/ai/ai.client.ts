import { env } from "../../config/env.js";
import { logger } from "../../core/logger/logger.js";
import { AiUnavailableError } from "./ai.errors.js";
import {
  PythonTurnResponseSchema,
  type AiActionInput,
  type PythonTurnResponse,
} from "./ai.schema.js";

export interface PythonTurnRequestPayload {
  conversationId: string;
  turnId: string;
  state: Record<string, unknown> | null;
  message: string | null;
  action: AiActionInput | null;
  limits: {
    maxMessageChars: number;
    maxQuestionsPerTurn: number;
    maxLlmCalls: number;
    turnTokenCap: number;
  };
  serverNow: string;
}

/**
 * HTTP client for the stateless FastAPI AI service.
 * Never stores or logs Authorization tokens, AI_SERVICE_SECRET, or message/quiz content.
 */
export class AiServiceClient {
  async runTurn(
    payload: PythonTurnRequestPayload,
    authorizationHeader: string,
  ): Promise<PythonTurnResponse> {
    if (!env.AI_SERVICE_URL || !env.AI_SERVICE_SECRET) {
      throw new AiUnavailableError("AI service is not configured.");
    }

    let response: Response;
    try {
      response = await fetch(`${env.AI_SERVICE_URL}/v1/turn`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-AI-Service-Secret": env.AI_SERVICE_SECRET,
          Authorization: authorizationHeader,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(env.AI_SERVICE_TIMEOUT_MS),
      });
    } catch (error) {
      logger.warn(
        { conversationId: payload.conversationId, turnId: payload.turnId, errType: error instanceof Error ? error.name : "unknown" },
        "ai_client: request to Python AI service failed",
      );
      throw new AiUnavailableError();
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      logger.warn(
        { status: response.status, conversationId: payload.conversationId, turnId: payload.turnId },
        "ai_client: non-JSON response from Python AI service",
      );
      throw new AiUnavailableError();
    }

    const parsed = PythonTurnResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      logger.warn(
        { status: response.status, conversationId: payload.conversationId, turnId: payload.turnId },
        "ai_client: Python response failed strict Zod validation",
      );
      throw new AiUnavailableError();
    }

    if (!response.ok && parsed.data.status !== "error") {
      throw new AiUnavailableError();
    }

    return parsed.data;
  }
}
