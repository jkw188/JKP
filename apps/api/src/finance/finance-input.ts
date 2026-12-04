import { BadRequestException } from '@nestjs/common';
import type { ZodType } from 'zod';

export function financeInputError(message: string, field?: string) {
  return new BadRequestException({ statusCode: 400, message, field });
}

export function validateFinanceInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  const field = issue.path.join('.') || undefined;
  const message = field || issue.code === 'custom' ? issue.message : 'Thông tin tài chính không hợp lệ.';
  throw financeInputError(message, field);
}
