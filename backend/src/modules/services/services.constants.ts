export type ServiceKey =
  | "dashboard"
  | "my_quizzes"
  | "browse_quizzes"
  | "my_attempts"
  | "quillix";

export interface ServiceDefinition {
  key: ServiceKey;
  name: string;
  description: string;
}

export const SERVICE_DEFINITIONS: readonly ServiceDefinition[] = [
  {
    key: "dashboard",
    name: "Dashboard",
    description: "Main member home, smart quiz code entry, and workspace overview.",
  },
  {
    key: "my_quizzes",
    name: "My Quizzes",
    description: "Creator quiz authoring, editing, publishing, QR codes, and results analytics.",
  },
  {
    key: "browse_quizzes",
    name: "Browse Quizzes",
    description: "Public quiz discovery directory and search catalog.",
  },
  {
    key: "my_attempts",
    name: "My Attempts",
    description: "Student attempt history, submissions, and score breakdowns.",
  },
  {
    key: "quillix",
    name: "Quillix (AI Chatbot)",
    description: "AI assistant for quiz creation, distractor generation, and stats summaries.",
  },
] as const;

export const VALID_SERVICE_KEYS = new Set<string>(
  SERVICE_DEFINITIONS.map((def) => def.key),
);

export const SERVICE_STATUS_CACHE_MS = 10_000;
