import { ServiceUnavailableError } from '../../common/errors.js';
import type { Logger } from '../../common/logger.js';
import type { OpsReport } from '../ops/types.js';
import type { OpsService } from '../ops/service.js';
import type { AiInsightsResult, AiStatus, GenerateInsightsInput } from './types.js';

export interface AiServiceOptions {
  apiKey: string;
  model: string;
  logger: Logger;
  opsService: OpsService;
  cacheTtlMs?: number;
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

const SYSTEM_PROMPT = [
  'You are the operations analyst for the Sangamner Ward 4 smart waste management program.',
  'You receive a live JSON snapshot of ward operations covering IoT smart bins and alerts,',
  'citizen complaints triage, QR home-to-home pickup requests, dispatch routes, recycling handoffs,',
  'and municipal notifications. Produce a concise operational briefing for the ward officer.',
  'Respond with a short situational summary paragraph followed by 3 to 6 actionable recommendations.',
  'Start each recommendation on its own line beginning with "- ". Never invent numbers: only use the snapshot values.',
].join(' ');

function buildUserPrompt(report: OpsReport, focus: string | null): string {
  const lines = [
    'Operational snapshot (JSON):',
    JSON.stringify(report),
    '',
    focus
      ? `Officer focus for this briefing: ${focus}`
      : 'Officer focus: overall ward performance, risk areas, and next actions.',
    '',
    'Return the briefing now: one summary paragraph, then recommendation lines starting with "- ".',
  ];
  return lines.join('\n');
}

function parseBriefing(rawText: string): { summary: string; recommendations: string[] } {
  const normalized = rawText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const recommendations = normalized
    .filter((line) => /^[-*•]\s+/.test(line))
    .map((line) => line.replace(/^[-*•]\s+/, '').trim())
    .filter((line) => line.length > 0);

  const summaryParts = normalized.filter((line) => !/^[-*•]\s+/.test(line));
  const summary = summaryParts.join(' ').trim();

  return {
    summary: summary.length > 0 ? summary : rawText.trim(),
    recommendations,
  };
}

export function createAiService(options: AiServiceOptions) {
  const { apiKey, model, logger, opsService } = options;
  const cacheTtlMs = options.cacheTtlMs ?? 5 * 60 * 1000;

  let cache: { result: AiInsightsResult; storedAt: number } | null = null;
  let inflight: Promise<AiInsightsResult> | null = null;

  return {
    getStatus(): AiStatus {
      return { configured: apiKey.length > 0, model };
    },

    async generateInsights(input: GenerateInsightsInput): Promise<AiInsightsResult> {
      if (apiKey.length === 0) {
        throw new ServiceUnavailableError(
          'Gemini AI insights are disabled because GEMINI_API_KEY is not configured',
        );
      }

      const now = Date.now();
      if (
        !input.refresh &&
        cache !== null &&
        now - cache.storedAt < cacheTtlMs
      ) {
        return { ...cache.result, cached: true };
      }

      if (inflight) {
        return inflight;
      }

      inflight = (async (): Promise<AiInsightsResult> => {
        const report = opsService.buildReport();
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

        let response: Response;
        try {
          response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
              contents: [
                {
                  role: 'user',
                  parts: [{ text: buildUserPrompt(report, input.focus) }],
                },
              ],
              generationConfig: {
                temperature: 0.4,
                maxOutputTokens: 800,
              },
            }),
            signal: AbortSignal.timeout(20_000),
          });
        } catch (err) {
          logger.warn('Gemini AI request failed', { err });
          throw new ServiceUnavailableError(
            'Unable to reach the Gemini AI service. Please retry shortly.',
          );
        }

        if (!response.ok) {
          const detail = await response.text().catch(() => '');
          logger.warn('Gemini AI rejected the request', {
            status: response.status,
            detail: detail.slice(0, 400),
          });
          throw new ServiceUnavailableError(
            `Gemini AI request failed with HTTP ${response.status}`,
          );
        }

        let payload: GeminiResponse;
        try {
          payload = (await response.json()) as GeminiResponse;
        } catch {
          throw new ServiceUnavailableError('Gemini AI returned an unreadable response');
        }

        const rawText =
          payload.candidates?.[0]?.content?.parts
            ?.map((part) => part.text ?? '')
            .join('')
            .trim() ?? '';

        if (rawText.length === 0) {
          throw new ServiceUnavailableError('Gemini AI returned an empty briefing');
        }

        const briefing = parseBriefing(rawText);
        const result: AiInsightsResult = {
          summary: briefing.summary,
          recommendations: briefing.recommendations,
          model,
          generatedAt: new Date().toISOString(),
          cached: false,
        };

        cache = { result, storedAt: Date.now() };
        logger.info('Gemini AI briefing generated', {
          model,
          recommendations: result.recommendations.length,
          focus: input.focus ?? null,
        });
        return result;
      })();

      try {
        return await inflight;
      } finally {
        inflight = null;
      }
    },
  };
}

export type AiService = ReturnType<typeof createAiService>;
