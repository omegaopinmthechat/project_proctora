import dotenv from "dotenv";

dotenv.config();

export const env = {
    LOG_LEVEL: process.env.LOG_LEVEL || "info"
};