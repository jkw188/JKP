import { z } from 'zod';
import { quarterlyActionDtoSchema } from './action-management';

export const productActionsInputSchema = z.strictObject({
  actionIds: z.array(z.string().trim().toLowerCase().pipe(z.guid('Chọn Action hợp lệ.')))
    .min(1, 'Chọn ít nhất một Action.'),
});

export const productActionsDtoSchema = z.object({
  quarterPeriodId: z.guid(),
  items: z.array(quarterlyActionDtoSchema),
});

export type ProductActionsInput = z.infer<typeof productActionsInputSchema>;
export type ProductActionsDto = z.infer<typeof productActionsDtoSchema>;
