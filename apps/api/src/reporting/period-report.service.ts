import { Injectable, Logger } from '@nestjs/common';
import {
  COMPLETED_EARLY_STATUS, Permission, type ActionReportCounts, type ActionReportSummary, type ActionStatus,
  type PeriodReportDto, type ReportSection, type SessionUser, type TrackingRowDto,
} from '@jkp/contracts';
import { ActionLogsService } from '../action-management/action-logs.service';
import { PlanPeriodsService } from '../action-management/plan-periods.service';
import { PlanTrackingService } from '../action-management/plan-tracking.service';
import { FeaturePolicyService } from '../feature-control/feature-policy.service';
import { QuarterProductsService } from '../quarterly-planning/quarter-products.service';

const statusCountKeys: Record<string, keyof ActionReportCounts> = {
  NEW: 'newCount', PARTIAL: 'partial', FINISHED: 'finished', [COMPLETED_EARLY_STATUS]: 'finished', REST: 'rest',
};

function emptyCounts(): ActionReportCounts {
  return { total: 0, newCount: 0, partial: 0, finished: 0, rest: 0, unrecorded: 0, eligible: 0, completionPercent: null };
}

function countAction(counts: ActionReportCounts, status: ActionStatus | null) {
  if (status === null) {
    counts.unrecorded++;
  } else {
    const key = statusCountKeys[status];
    if (key) counts[key]++;
  }
  counts.total++;
}

function withCompletion<T extends ActionReportCounts>(counts: T): T {
  const eligible = counts.total - counts.rest;
  return { ...counts, eligible, completionPercent: eligible ? 100 * counts.finished / eligible : null };
}

function summarizeActions(rows: TrackingRowDto[]): ActionReportSummary {
  const total = emptyCounts();
  const fields = new Map<string, ActionReportSummary['byField'][number]>();
  const fieldReviews: ActionReportSummary['fieldReviews'] = [];

  // Tracking returns a single row per item ID in the selected period.
  for (const row of rows) {
    const { fieldId, fieldName, status } = row;
    if (row.kind === 'FIELD_REVIEW') {
      fieldReviews.push({ ...row, kind: row.kind });
      continue;
    }
    const field = fields.get(fieldId) ?? { ...emptyCounts(), fieldId, fieldName };
    countAction(total, status);
    countAction(field, status);
    fields.set(fieldId, field);
  }
  return { ...withCompletion(total), byField: Array.from(fields.values(), withCompletion), fieldReviews };
}

const unavailable = { state: 'UNAVAILABLE' } as const;
const notApplicable = { state: 'NOT_APPLICABLE' } as const;

@Injectable()
export class PeriodReportService {
  private readonly logger = new Logger(PeriodReportService.name);

  constructor(
    private readonly periods: PlanPeriodsService,
    private readonly tracking: PlanTrackingService,
    private readonly logs: ActionLogsService,
    private readonly products: QuarterProductsService,
    private readonly features: FeaturePolicyService,
  ) {}

  async read(user: SessionUser, periodId: string): Promise<PeriodReportDto> {
    const { userId: accountId, permissions } = user;
    const period = await this.periods.requirePeriod(accountId, periodId);
    const canReadActions = permissions.includes(Permission.ActionPlanRead);
    const [actionSummary, actionLogs, quarterProducts] = await Promise.all([
      canReadActions
        ? this.readSection('actionSummary', async () => summarizeActions(await this.tracking.listTrackingRows(accountId, period)))
        : unavailable,
      this.readSection('actionLogs', async () => {
        if (!(await this.features.actionLogAccess(user)).canRead) return undefined;
        return this.logs.summarizePeriod(accountId, period.startDate, period.endDate);
      }),
      period.periodType !== 'QUARTER' ? notApplicable
        : canReadActions && permissions.includes(Permission.QuarterProjectRead)
          ? this.readSection('quarterProducts', async () => {
            const items = await this.products.listForPeriodReport(accountId, period.id);
            return { items, productCount: items.length, productsWithLinks: items.filter(item => item.linkedActionCount > 0).length };
          })
          : unavailable,
    ]);
    return { period, actionSummary, actionLogs, quarterProducts };
  }

  private async readSection<T>(section: keyof Omit<PeriodReportDto, 'period'>, load: () => Promise<T | undefined>): Promise<ReportSection<T>> {
    try {
      const data = await load();
      return data === undefined ? unavailable : { state: 'OK', data };
    } catch (error) {
      this.logger.error(`Failed to read ${section} (${error instanceof Error ? error.name : typeof error})`);
      return { state: 'ERROR' };
    }
  }
}
