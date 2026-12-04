import { BadRequestException } from '@nestjs/common';
import type { ZodType } from 'zod';

export function validateTimetableInput<T>(schema: ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new BadRequestException({
    statusCode: 400,
    message: 'Thông tin thời khóa biểu không hợp lệ.',
    issues: parsed.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
  });
}
