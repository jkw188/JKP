import { financeCategoryGroupByType, type FinanceCategory, type FinanceTransactionType } from '@jkp/contracts';

export const transactionTypeLabels: Record<FinanceTransactionType, string> = {
  INCOME: 'Thu',
  EXPENSE: 'Chi',
  FUND_DEPOSIT: 'Góp quỹ',
  FUND_WITHDRAWAL: 'Rút quỹ',
};

export function categoriesForType(categories: FinanceCategory[], type?: FinanceTransactionType) {
  return type ? categories.filter(category => category.group === financeCategoryGroupByType[type]) : categories;
}
