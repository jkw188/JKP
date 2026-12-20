import { z } from 'zod';

export const financeTransactionTypeSchema = z.enum(
  ['INCOME', 'EXPENSE', 'FUND_DEPOSIT', 'FUND_WITHDRAWAL'],
  'Chọn loại giao dịch hợp lệ.',
);
const financeCategoryGroupSchema = z.enum(['INCOME', 'EXPENSE', 'FUND']);
export type FinanceTransactionType = z.infer<typeof financeTransactionTypeSchema>;
type FinanceCategoryGroup = z.infer<typeof financeCategoryGroupSchema>;

export const financeCategoryGroupByType: Record<FinanceTransactionType, FinanceCategoryGroup> = {
  INCOME: 'INCOME',
  EXPENSE: 'EXPENSE',
  FUND_DEPOSIT: 'FUND',
  FUND_WITHDRAWAL: 'FUND',
};

export const financeCategorySchema = z.object({
  id: z.uuid(),
  code: z.string(),
  label: z.string(),
  group: financeCategoryGroupSchema,
  archived: z.boolean().optional(),
});
export const financeCategoryListSchema = z.object({ items: z.array(financeCategorySchema) });
export const financeCategoryQuerySchema = z.strictObject({ type: financeTransactionTypeSchema.optional() });

const dateMessage = 'Nhập ngày hợp lệ theo định dạng YYYY-MM-DD.';
export const financeDateSchema = z.iso.date(dateMessage).refine(date => !date.startsWith('0000'), dateMessage);
export const financeMonthSchema = z.string().regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/, 'Chọn tháng theo định dạng YYYY-MM.');
const categoryId = z.uuid('Chọn khoản mục hợp lệ.');
const amountVnd = z.string('Nhập số tiền VND dưới dạng chuỗi số nguyên.')
  .regex(/^[1-9]\d{0,18}$/, 'Số tiền VND phải là số nguyên dương, tối đa 19 chữ số.')
  .refine(value => value.length < 19 || value <= '9223372036854775807', 'Số tiền vượt quá giới hạn.');

export const financeTransactionFieldsSchema = z.strictObject({
  transactionDate: financeDateSchema,
  type: financeTransactionTypeSchema,
  categoryId,
  amountVnd,
  description: z.string().trim().max(240, 'Nội dung tối đa 240 ký tự.').nullish(),
  note: z.string().trim().max(2000, 'Ghi chú tối đa 2.000 ký tự.').nullish(),
});
export const financeTransactionCreateSchema = financeTransactionFieldsSchema.extend({
  clientRequestId: z.string().trim().min(1, 'Thiếu mã lần gửi.').max(128, 'Mã lần gửi tối đa 128 ký tự.'),
});
export const financeTransactionUpdateSchema = financeTransactionFieldsSchema.partial()
  .refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một trường cần cập nhật.');
export const financeTransactionDtoSchema = financeTransactionFieldsSchema.extend({
  id: z.uuid(),
  deletedAt: z.iso.datetime().optional(),
});

const financeCursorSchema = z.string().refine(cursor => {
  const [date, id, ...extra] = cursor.split('~');
  return !extra.length && financeDateSchema.safeParse(date).success && z.uuid().safeParse(id).success;
}, 'Mốc phân trang không hợp lệ.');

export const financeTransactionQuerySchema = z.strictObject({
  month: financeMonthSchema.optional(),
  type: financeTransactionTypeSchema.optional(),
  categoryId: categoryId.optional(),
  cursor: financeCursorSchema.optional(),
  pageSize: z.string().regex(/^(?:[1-9]|[1-4]\d|50)$/).optional(),
});
export const financeTransactionListSchema = z.object({
  items: z.array(financeTransactionDtoSchema),
  nextCursor: financeCursorSchema.optional(),
});
export const financeInputErrorSchema = z.object({
  statusCode: z.literal(400),
  message: z.string(),
  field: z.string().optional(),
});

export type FinanceCategory = z.infer<typeof financeCategorySchema>;
export type FinanceCategoryList = z.infer<typeof financeCategoryListSchema>;
export type FinanceTransactionFields = z.infer<typeof financeTransactionFieldsSchema>;
export type FinanceTransactionCreate = z.infer<typeof financeTransactionCreateSchema>;
export type FinanceTransactionUpdate = z.infer<typeof financeTransactionUpdateSchema>;
export type FinanceTransactionDto = z.infer<typeof financeTransactionDtoSchema>;
export type FinanceTransactionQuery = z.infer<typeof financeTransactionQuerySchema>;
export type FinanceTransactionList = z.infer<typeof financeTransactionListSchema>;
