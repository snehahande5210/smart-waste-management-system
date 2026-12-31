export interface AiStatus {
  configured: boolean;
  model: string;
}

export interface AiInsightsResult {
  summary: string;
  recommendations: string[];
  model: string;
  generatedAt: string;
  cached: boolean;
}

export interface GenerateInsightsInput {
  focus: string | null;
  refresh: boolean;
}
