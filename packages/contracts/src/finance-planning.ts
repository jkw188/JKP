import { z } from 'zod';
import { financeCategorySchema, financeDateSchema, financeMonthSchema } from './finance';

const vndMessage = 'Nhập số tiền VND dưới dạng chuỗi số nguyên.';
const vnd = z.string(vndMessage).regex(/^(0|-?[1-9]\d*)$/, vndMessage);
const maxVnd = 9223372036854775807n;
export const financeBalanceVndSchema = vnd.refine(value => {
  if (!/^(0|-?[1-9]\d{0,18})$/.test(value)) return false;
  const amount = BigInt(value);
  return amount >= -maxVnd - 1n && amount <= maxVnd;
}, 'Số tiền vượt quá giới hạn.');
export const financePlanVndSchema = financeBalanceVndSchema.refine(value => !value.startsWith('-'), 'Số tiền phải từ 0 trở lên.');

export const financeTrackingSchema = z.strictObject({ startDate: financeDateSchema, outsideOpeningVnd: financeBalanceVndSchema });
export const financeTrackingResponseSchema = financeTrackingSchema.nullable();

export const financeFundCreateSchema = z.strictObject({
  label: z.string().trim().min(1, 'Nhập tên quỹ.').max(80, 'Tên quỹ tối đa 80 ký tự.'),
  openingVnd: financeBalanceVndSchema.optional(), targetVnd: financePlanVndSchema.nullable().optional(),
});
export const financeFundUpdateSchema = financeFundCreateSchema.partial()
  .refine(input => Object.values(input).some(value => value !== undefined), 'Nhập ít nhất một trường cần cập nhật.');
export const financeFundSchema = z.object({
  categoryId: z.uuid('Chọn quỹ hợp lệ.'), label: z.string(), openingVnd: financeBalanceVndSchema, targetVnd: financePlanVndSchema.nullable(),
});
export const financeFundsSchema = z.object({ items: z.array(financeFundSchema) });

export const financeExpenseCategoryCreateSchema = z.strictObject({
  label: z.string().trim().min(1, 'Nhập tên khoản chi.').max(80, 'Tên khoản chi tối đa 80 ký tự.'),
});
export const financeExpenseCategoryUpdateSchema = financeExpenseCategoryCreateSchema;
export const financeExpenseCategorySchema = z.object({
  id: z.uuid('Chọn khoản chi hợp lệ.'),
  label: z.string(),
});
export const financeExpenseCategoriesSchema = z.object({
  items: z.array(financeExpenseCategorySchema),
});

const allocationSchema = z.strictObject({ categoryId: z.uuid('Chọn khoản mục hợp lệ.'), plannedVnd: financePlanVndSchema });
export const financeBudgetInputSchema = z.strictObject({
  plannedIncomeVnd: financePlanVndSchema,
  allocations: z.array(allocationSchema),
}).superRefine(({ allocations }, ctx) => {
  const ids = new Set<string>();
  for (const [index, { categoryId }] of allocations.entries()) {
    const id = categoryId.toLowerCase();
    if (ids.has(id)) ctx.addIssue({ code: 'custom', message: 'Mỗi khoản mục chỉ được nhập một lần.', path: ['allocations', index, 'categoryId'] });
    ids.add(id);
  }
});
const financeBudgetSchema = financeBudgetInputSchema.extend({ month: financeMonthSchema });
export const financeBudgetResponseSchema = financeBudgetSchema.nullable();

export const financeBudgetListQuerySchema = z.strictObject({
  page: z.string().regex(/^[1-9]\d{0,4}$/, 'Số trang không hợp lệ.').optional(),
  pageSize: z.string().regex(/^[1-9]\d{0,2}$/, 'Số dòng mỗi trang không hợp lệ.')
    .refine(value => Number(value) >= 1 && Number(value) <= 100, 'Số dòng mỗi trang phải từ 1 đến 100.').optional(),
});
export const financeBudgetColumnSchema = z.object({
  categoryId: z.uuid(),
  label: financeCategorySchema.shape.label,
  group: z.enum(['EXPENSE', 'FUND']),
});
export const financeBudgetRowSchema = z.object({
  month: financeMonthSchema,
  plannedIncomeVnd: financePlanVndSchema.nullable(),
  allocations: z.array(allocationSchema),
  totalAllocatedVnd: vnd.nullable(),
  unallocatedVnd: vnd.nullable(),
});
export const financeBudgetListSchema = z.object({
  items: z.array(financeBudgetRowSchema),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(1),
  expenseCategories: z.array(financeBudgetColumnSchema),
  funds: z.array(financeBudgetColumnSchema),
});

const snapshotFields = z.strictObject({ asOfDate: financeDateSchema, actualOutsideVnd: financeBalanceVndSchema });
export const financeReconciliationInputSchema = z.union([snapshotFields, z.strictObject({ actualOutsideVnd: z.null() })]);
const snapshotSchema = snapshotFields.extend({ month: financeMonthSchema });
export const financeReconciliationResponseSchema = snapshotSchema.nullable();

export const financeOverviewQuerySchema = z.strictObject({ month: financeMonthSchema.optional() });
export const financeOverviewSchema = z.object({
  month: financeMonthSchema,
  periodEnd: financeDateSchema,
  tracking: financeTrackingResponseSchema,
  actuals: z.object({ incomeVnd: vnd, expenseVnd: vnd, fundDepositVnd: vnd, fundWithdrawalVnd: vnd, fundNetVnd: vnd }),
  budget: financeBudgetSchema.extend({ totalAllocatedVnd: vnd, unallocatedVnd: vnd, remainingVnd: vnd }).nullable(),
  budgetItems: z.array(z.object({
    categoryId: z.uuid(), label: financeCategorySchema.shape.label, group: z.enum(['EXPENSE', 'FUND']),
    plannedVnd: financePlanVndSchema.nullable(), actualVnd: vnd, remainingVnd: vnd.nullable(), incomeRatio: z.number().nullable(),
    status: z.enum(['OVER_BUDGET', 'USED_UP', 'OVER_CONTRIBUTION']).nullable(),
  })),
  funds: z.array(financeFundSchema.extend({ balanceVnd: vnd.nullable(), targetRemainingVnd: vnd.nullable(), progressRatio: z.number().nullable() })),
  balances: z.object({ outsideVnd: vnd, fundsVnd: vnd, totalAssetsVnd: vnd }).nullable(),
  reconciliation: snapshotSchema.extend({ calculatedOutsideVnd: vnd, differenceVnd: vnd }).nullable(),
});

export type FinanceTracking = z.infer<typeof financeTrackingSchema>;
export type FinanceFundCreate = z.infer<typeof financeFundCreateSchema>;
export type FinanceFundUpdate = z.infer<typeof financeFundUpdateSchema>;
export type FinanceFund = z.infer<typeof financeFundSchema>;
export type FinanceExpenseCategoryCreate = z.infer<typeof financeExpenseCategoryCreateSchema>;
export type FinanceExpenseCategoryUpdate = z.infer<typeof financeExpenseCategoryUpdateSchema>;
export type FinanceExpenseCategory = z.infer<typeof financeExpenseCategorySchema>;
export type FinanceExpenseCategories = z.infer<typeof financeExpenseCategoriesSchema>;
export type FinanceBudgetInput = z.infer<typeof financeBudgetInputSchema>;
export type FinanceBudget = z.infer<typeof financeBudgetSchema>;
export type FinanceBudgetListQuery = z.infer<typeof financeBudgetListQuerySchema>;
export type FinanceBudgetColumn = z.infer<typeof financeBudgetColumnSchema>;
export type FinanceBudgetRow = z.infer<typeof financeBudgetRowSchema>;
export type FinanceBudgetList = z.infer<typeof financeBudgetListSchema>;
export type FinanceReconciliationInput = z.infer<typeof financeReconciliationInputSchema>;
export type FinanceReconciliation = z.infer<typeof snapshotSchema>;
export type FinanceOverview = z.infer<typeof financeOverviewSchema>;
