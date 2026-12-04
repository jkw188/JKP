import { BadRequestException, HttpStatus, ParseUUIDPipe } from '@nestjs/common';
import { z, type ZodType } from 'zod';
import { openApiSchema } from '../http/openapi-schema';

export const projectIdPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
export const uuid = { type: 'string', format: 'uuid' } as const;
export const invalidProjectInputSchema = openApiSchema(z.object({
  statusCode: z.literal(400), message: z.string(), field: z.string().optional(),
}));

export function validateProjectInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = typeof issue.path[0] === 'string' ? issue.path[0] : undefined;
  const isDate = field === 'startDate' || field === 'targetDate' || field === 'dueDate';
  let message = issue.message;
  if (isDate && issue.code !== 'custom') message = 'Nhập ngày hợp lệ theo định dạng YYYY-MM-DD.';
  if (!field && issue.code !== 'custom') message = 'Thông tin nhập không hợp lệ.';
  throw new BadRequestException({ statusCode: 400, message, field });
}
