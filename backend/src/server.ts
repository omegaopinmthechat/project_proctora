import dotenv from "dotenv";
import app from "./app.js";
import { logger } from "./core/logger/logger.js";

dotenv.config();

const PORT = 5000;

app.listen(PORT, () => {
    logger.info(`Server running on http://localhost:${PORT}`);
});