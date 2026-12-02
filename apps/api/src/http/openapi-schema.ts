import type { SchemaObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { z } from 'zod';

export function openApiSchema(schema: z.ZodType): SchemaObject {
  return z.toJSONSchema(schema, { target: 'openapi-3.0' }) as SchemaObject;
}

export function openApiListSchema(itemSchema: z.ZodType): SchemaObject {
  return openApiSchema(z.object({ items: z.array(itemSchema) }));
}
