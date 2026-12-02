import { BadRequestException } from '@nestjs/common';
import type { ZodType } from 'zod';

export function validate<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new BadRequestException('Thông tin nhập không hợp lệ.');
  }
  return result.data;
}
