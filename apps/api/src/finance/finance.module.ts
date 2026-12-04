import { Module } from '@nestjs/common';
import { UserPreferencesModule } from '../user-preferences/user-preferences.module';
import { FinanceCategoriesService } from './finance-categories.service';
import { FinanceLedgerService } from './finance-ledger.service';
import { FinanceTransactionsService } from './finance-transactions.service';
import { FinanceController } from './finance.controller';

@Module({
  imports: [UserPreferencesModule],
  controllers: [FinanceController],
  providers: [FinanceCategoriesService, FinanceTransactionsService, FinanceLedgerService],
  exports: [FinanceCategoriesService, FinanceLedgerService],
})
export class FinanceModule {}
