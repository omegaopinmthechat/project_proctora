import express from "express";
import helmet from "helmet";
import cors from "cors";

import { requestLogger } from "./middleware/requestLogger.js";

const app = express();

// Security
app.use(helmet());

// Request logging
app.use(requestLogger);

// CORS
app.use(cors());

// Body parser
app.use(express.json());


// Routes
app.get("/", (_req, res) => {
    res.json({
        status: "ok"
    });
});


export default app;