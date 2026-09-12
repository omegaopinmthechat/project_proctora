import { z } from "zod";

// The visitor id is a UUID (Prisma/`crypto.randomUUID()` produce v4). We validate
// the format before any DB lookup so a malformed or forged cookie is rejected and
// replaced with a fresh, server-generated id.
const visitorIdSchema = z.uuid();

/** Type guard: is this cookie value a syntactically valid visitor id? */
export function isValidVisitorId(value: unknown): value is string {
    return visitorIdSchema.safeParse(value).success;
}
