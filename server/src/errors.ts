export class ApiError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new ApiError(400, 'BAD_REQUEST', message, details);

export const unauthorized = (message = '请先建立会话') =>
  new ApiError(401, 'UNAUTHORIZED', message);

export const forbidden = (message = '无权访问该资源') =>
  new ApiError(403, 'FORBIDDEN', message);

export const notFound = (message = '资源不存在') =>
  new ApiError(404, 'NOT_FOUND', message);

export const conflict = (message: string, details?: unknown) =>
  new ApiError(409, 'CONFLICT', message, details);

export const tooManyRequests = (message = '请求过于频繁，请稍后再试') =>
  new ApiError(429, 'RATE_LIMITED', message);

export const upstreamError = (message: string, details?: unknown) =>
  new ApiError(502, 'UPSTREAM_ERROR', message, details);

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function errorBody(error: ApiError, requestId: string) {
  return {
    error: {
      code: error.code,
      message: error.message,
      details: error.details ?? undefined,
      requestId,
    },
  };
}
