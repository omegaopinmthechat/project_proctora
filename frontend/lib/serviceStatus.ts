import { apiRequest } from "./api";

export type ServiceKey =
  | "dashboard"
  | "my_quizzes"
  | "browse_quizzes"
  | "my_attempts"
  | "quillix";

export interface PublicServiceEntry {
  key: ServiceKey | string;
  name: string;
  description: string;
  isDown: boolean;
  reason: string | null;
  updatedAt: string;
}

export interface ServicesStatusResponse {
  services: PublicServiceEntry[];
  downMap: Record<ServiceKey, boolean>;
}

export const serviceStatusApi = {
  getAll(skipAuthRedirect = true) {
    return apiRequest<ServicesStatusResponse>("/api/services/status", {
      auth: false,
      skipAuthRedirect,
    });
  },
};
