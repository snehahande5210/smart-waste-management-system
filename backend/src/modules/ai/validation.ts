import { BadRequestError } from '../../common/errors.js';
import type { GenerateInsightsInput } from './types.js';

export function parseGenerateInsightsInput(body: unknown): GenerateInsightsInput {
  if (body === undefined || body === null) {
    return { focus: null, refresh: false };
  }
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestError('Request body must be a JSON object');
  }
  const obj = body as Record<string, unknown>;

  let focus: string | null = null;
  if (obj.focus !== undefined && obj.focus !== null) {
    if (typeof obj.focus !== 'string') {
      throw new BadRequestError('focus must be a string');
    }
    const trimmed = obj.focus.trim();
    if (trimmed.length > 300) {
      throw new BadRequestError('focus must be 300 characters or fewer');
    }
    focus = trimmed.length > 0 ? trimmed : null;
  }

  const refresh = obj.refresh === true;

  return { focus, refresh };
}
