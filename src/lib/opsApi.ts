import { moduleBaseUrl, requestApiJson } from './request.ts';
import type { AiInsights, AiStatus, OpsReport } from '../types/waste.ts';

const OPS_BASE = moduleBaseUrl('/ops');
const AI_BASE = moduleBaseUrl('/ai');

/** Municipal operations control center report (admin/operator only). */
export function fetchOpsReport(
  token: string,
  signal?: AbortSignal,
): Promise<{ report: OpsReport }> {
  return requestApiJson(OPS_BASE, '/report', { token, signal });
}

/** Public Gemini capability probe used by the System & API monitor. */
export function fetchAiStatus(signal?: AbortSignal): Promise<{ ai: AiStatus }> {
  return requestApiJson(AI_BASE, '/status', { signal });
}

/** Server-side Gemini briefing over the live ops snapshot (admin/operator only). */
export function generateAiInsights(
  token: string,
  payload?: { focus?: string; refresh?: boolean },
): Promise<{ insights: AiInsights }> {
  return requestApiJson(AI_BASE, '/insights', {
    method: 'POST',
    token,
    body: payload ?? {},
  });
}
