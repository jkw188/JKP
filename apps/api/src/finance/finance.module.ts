import { Module } from '@nestjs/common';
import { UserPreferencesModule } from '../user-preferences/user-preferences.module';
import { FinanceCategoriesService } from './finance-categories.service';
import { FinanceLedgerService } from './finance-ledger.service';
import { FinanceOverviewService } from './finance-overview.service';
import { FinancePlanningController } from './finance-planning.controller';
import { FinancePlanningService } from './finance-planning.service';
import { FinanceTransactionsService } from './finance-transactions.service';
import { FinanceController } from './finance.controller';

@Module({
  imports: [UserPreferencesModule],
  controllers: [FinanceController, FinancePlanningController],
  providers: [FinanceCategoriesService, FinanceTransactionsService, FinanceLedgerService, FinancePlanningService, FinanceOverviewService],
  exports: [FinanceCategoriesService, FinanceLedgerService],
})
export class FinanceModule {}
