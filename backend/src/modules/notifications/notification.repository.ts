import { prisma } from "../../config/database.js";

class NotificationRepository {
  public async getUserEmail(userId: string): Promise<string | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    return user?.email ?? null;
  }

  public async findByEmail(email: string) {
    return prisma.notification.findUnique({
      where: { email },
    });
  }

  public async create(userId: string, email: string) {
    return prisma.notification.create({
      data: {
        userId,
        email,
      },
    });
  }
}

export const notificationRepository = new NotificationRepository();
