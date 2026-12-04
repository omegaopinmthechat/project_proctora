import { Router } from "express";
import * as internalController from "./internal.controller.js";

export const internalRouter: Router = Router();

internalRouter.get("/cleanup", internalController.cleanup);
