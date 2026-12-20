import { z } from 'zod';

export const periodTypeSchema = z.enum(['DAY', 'WEEK', 'MONTH', 'QUARTER', 'YEAR', 'TRIENNIALLY']);
export const calendarDateSchema = z.iso.date().refine(value => !value.startsWith('0000-'), 'Ngày không hợp lệ.');

const periodLabel = z.string().trim().min(1, 'Nhập tên kỳ.');

const planPeriodFields = z.strictObject({
  periodType: periodTypeSchema,
  label: periodLabel,
  startDate: calendarDateSchema,
  endDate: calendarDateSchema,
});

export const planPeriodInputSchema = planPeriodFields.superRefine(({ periodType, startDate, endDate }, ctx) => {
  const issue = (message: string) => ctx.addIssue({ code: 'custom', path: ['endDate'], message });
  if (endDate < startDate) {
    issue('Ngày kết thúc phải từ ngày bắt đầu trở đi.');
    return;
  }
  if (periodType === 'DAY' && startDate !== endDate) {
    issue('Kỳ ngày phải bắt đầu và kết thúc cùng ngày.');
  }
  if (periodType === 'WEEK') {
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (start.getUTCDay() !== 1 || end.getTime() - start.getTime() !== 6 * 86_400_000) {
      issue('Kỳ tuần phải từ thứ Hai đến Chủ nhật.');
    }
  }
  if (periodType === 'MONTH' && startDate.slice(0, 7) !== endDate.slice(0, 7)) {
    issue('Hai mốc của kỳ tháng phải nằm trong cùng tháng lịch.');
  }
});

export const planPeriodsQuerySchema = z.strictObject({ type: periodTypeSchema });

export const quarterProjectCreateSchema = z.strictObject({
  code: z.string().trim().min(1, 'Nhập mã dự án.').max(80, 'Mã tối đa 80 ký tự.'),
  name: z.string().trim().min(1, 'Nhập tên dự án.'),
  objective: z.string().trim().min(1, 'Nhập mục tiêu quý.'),
  fieldId: z.guid('Chọn lĩnh vực hiện có.'),
  quarterPeriodId: z.guid('Chọn kỳ quý hợp lệ.'),
});

export const quarterProjectUpdateSchema = quarterProjectCreateSchema.partial()
  .refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một trường cần sửa.');

const productFieldSchema = z.string().trim().min(1, 'Nhập lĩnh vực.');

export const quarterProductCreateSchema = z.strictObject({
  field: productFieldSchema,
  name: z.string().trim().min(1, 'Nhập tên sản phẩm.'),
});

export const quarterProductLinkProjectSchema = z.strictObject({
  field: productFieldSchema,
  linkedProjectId: z.guid('Chọn dự án hợp lệ.'),
});

export const quarterProductUpdateSchema = quarterProductCreateSchema.partial()
  .refine(input => Object.keys(input).length > 0, 'Nhập ít nhất một trường cần sửa.');

export const quarterProductsQuerySchema = z.strictObject({ field: productFieldSchema.optional() });

export const planPeriodDtoSchema = planPeriodFields.extend({ id: z.guid() });

export const quarterProjectDtoSchema = quarterProjectCreateSchema.extend({
  id: z.guid(),
  code: z.string().nullable(),
  name: z.string().nullable(),
  objective: z.string().nullable(),
  fieldId: z.guid().nullable(),
  fieldName: z.string().nullable(),
  status: z.enum(['UNLINKED', 'LINKED']),
  threeYearPlan: planPeriodDtoSchema.nullable(),
  quarterLabel: periodLabel,
  startDate: calendarDateSchema,
  endDate: calendarDateSchema,
});

export const productDtoSchema = quarterProductCreateSchema.extend({
  id: z.guid(),
  quarterProjectId: z.guid(),
  progress: z.string().nullable(),
  linkedProjectId: z.guid().nullable(),
  learningSubjectId: z.guid().optional(),
});

export const quarterProductProgressSchema = z.strictObject({
  progress: z.string().trim().min(1, 'Nhập tiến độ hoặc để trống.').nullable(),
});

export const quarterProductProgressDtoSchema = quarterProductProgressSchema.extend({ productId: z.guid() });

export type PeriodType = z.infer<typeof periodTypeSchema>;
export type PlanPeriodInput = z.infer<typeof planPeriodInputSchema>;
export type QuarterProjectCreate = z.infer<typeof quarterProjectCreateSchema>;
export type QuarterProjectUpdate = z.infer<typeof quarterProjectUpdateSchema>;
export type QuarterProductCreate = z.infer<typeof quarterProductCreateSchema>;
export type QuarterProductLinkProject = z.infer<typeof quarterProductLinkProjectSchema>;
export type QuarterProductUpdate = z.infer<typeof quarterProductUpdateSchema>;

export type PlanPeriodDto = z.infer<typeof planPeriodDtoSchema>;
export type QuarterProjectDto = z.infer<typeof quarterProjectDtoSchema>;
export type ProductDto = z.infer<typeof productDtoSchema>;
export type QuarterProductProgress = z.infer<typeof quarterProductProgressSchema>;
export type QuarterProductProgressDto = z.infer<typeof quarterProductProgressDtoSchema>;
