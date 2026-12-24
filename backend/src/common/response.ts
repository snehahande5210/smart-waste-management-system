import type { Response } from 'express';

export interface SuccessResponse<T> {
  success: true;
  data: T;
}

export interface ErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export interface ErrorResponse {
  success: false;
  error: ErrorPayload;
  requestId?: string;
}

export function sendSuccess<T>(res: Response, data: T, statusCode = 200): Response<SuccessResponse<T>> {
  return res.status(statusCode).json({
    success: true,
    data,
  });
}

export function sendError(
  res: Response,
  statusCode: number,
  error: ErrorPayload,
  requestId?: string,
): Response<ErrorResponse> {
  const payload: ErrorResponse = {
    success: false,
    error: {
      code: error.code,
      message: error.message,
      ...(error.details !== undefined ? { details: error.details } : {}),
    },
    ...(requestId ? { requestId } : {}),
  };

  return res.status(statusCode).json(payload);
}
