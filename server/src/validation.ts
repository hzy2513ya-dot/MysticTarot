import type { output, ZodTypeAny } from 'zod';
import { badRequest } from './errors.js';

export function parseBody<S extends ZodTypeAny>(schema: S, data: unknown): output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw badRequest('请求参数不正确', result.error.flatten());
  }
  return result.data;
}

export function parseQuery<S extends ZodTypeAny>(schema: S, data: unknown): output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw badRequest('查询参数不正确', result.error.flatten());
  }
  return result.data;
}

export function parseParams<S extends ZodTypeAny>(schema: S, data: unknown): output<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw badRequest('路径参数不正确', result.error.flatten());
  }
  return result.data;
}

export function parseDateRange(from: string, to: string): { from: string; to: string } {
  const start = from ? `${from}T00:00:00.000Z` : '';
  const end = to ? `${to}T23:59:59.999Z` : '';
  return { from: start, to: end };
}
