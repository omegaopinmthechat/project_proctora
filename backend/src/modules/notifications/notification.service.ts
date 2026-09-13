import { NotFoundError } from "../../core/errors/index.js";
import { notificationRepository } from "./notification.repository.js";

class NotificationService {
  public async subscribeUser(userId: string) {
    const email = await notificationRepository.getUserEmail(userId);
    if (!email) {
      throw new NotFoundError("User not found");
    }

    const existing = await notificationRepository.findByEmail(email);
    if (existing) {
      return { status: "already_subscribed", notification: existing };
    }

    const notification = await notificationRepository.create(userId, email);
    return { status: "subscribed", notification };
  }
}

export const notificationService = new NotificationService();
