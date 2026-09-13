import type { Request, Response, NextFunction } from "express";
import { notificationService } from "./notification.service.js";

class NotificationController {
  public subscribe = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const userId = req.user!.id;
      const result = await notificationService.subscribeUser(userId);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };
}

export const notificationController = new NotificationController();
