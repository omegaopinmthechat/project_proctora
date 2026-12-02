// Vercel serverless entry point (plain JS — compiled app lives in dist/).
// Vercel imports this after `pnpm build` compiles src/ → dist/.
import app from "../dist/app.js";
export default app;
