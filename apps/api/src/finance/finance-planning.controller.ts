import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiForbiddenResponse,
  ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  financeBudgetInputSchema, financeBudgetListQuerySchema, financeBudgetListSchema, financeBudgetResponseSchema,
  financeExpenseCategoriesSchema, financeExpenseCategoryCreateSchema, financeExpenseCategorySchema, financeExpenseCategoryUpdateSchema,
  financeFundCreateSchema, financeFundsSchema, financeFundSchema, financeFundUpdateSchema,
  financeInputErrorSchema, financeMonthSchema, financeOverviewQuerySchema, financeOverviewSchema,
  financeReconciliationInputSchema, financeReconciliationResponseSchema, financeTrackingResponseSchema,
  financeTrackingSchema, Permission, type FinanceReconciliationInput, type SessionUser,
} from '@jkp/contracts';
import type { Response } from 'express';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { FinanceCategoriesService } from './finance-categories.service';
import { validateFinanceInput } from './finance-input';
import { FinanceOverviewService } from './finance-overview.service';
import { FinancePlanningService } from './finance-planning.service';

const monthParam = { name: 'month', schema: openApiSchema(financeMonthSchema) };
const trackingResponse = { schema: openApiSchema(financeTrackingResponseSchema) };
const budgetResponse = { schema: openApiSchema(financeBudgetResponseSchema) };
const monthPathSchema = financeOverviewQuerySchema.required();
const fundPathSchema = financeFundSchema.pick({ categoryId: true });
const expenseCategoryPathSchema = financeExpenseCategorySchema.pick({ id: true });

function readMonth(value: unknown) {
  return validateFinanceInput(monthPathSchema, { month: value }).month;
}

@ApiTags('Finance')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@ApiBadRequestResponse({ description: 'Invalid finance input', schema: openApiSchema(financeInputErrorSchema) })
@RequirePermissions(Permission.FinanceRead)
@Controller('finance')
export class FinancePlanningController {
  constructor(
    private readonly planning: FinancePlanningService,
    private readonly overview: FinanceOverviewService,
    private readonly categories: FinanceCategoriesService,
  ) {}

  @Get('tracking')
  @ApiOkResponse({ ...trackingResponse, description: 'Tracking settings or null before setup' })
  async getTracking(@CurrentUser() user: SessionUser, @Res() response: Response) {
    response.json(await this.planning.getTracking(user.userId));
  }

  @Put('tracking')
  @RequirePermissions(Permission.FinanceWrite)
  @ApiBody({ schema: openApiSchema(financeTrackingSchema) })
  @ApiOkResponse({ schema: openApiSchema(financeTrackingSchema) })
  @ApiConflictResponse({ description: 'The new start date would exclude a saved transaction or balance snapshot' })
  saveTracking(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.planning.saveTracking(user.userId, validateFinanceInput(financeTrackingSchema, body));
  }

  @Get('funds')
  @ApiOkResponse({ schema: openApiSchema(financeFundsSchema) })
  async listFunds(@CurrentUser() user: SessionUser) {
    return { items: await this.planning.listFunds(user.userId) };
  }

  @Post('funds')
  @RequirePermissions(Permission.FinanceWrite)
  @ApiBody({ schema: openApiSchema(financeFundCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(financeFundSchema) })
  createFund(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.planning.createFund(user.userId, validateFinanceInput(financeFundCreateSchema, body));
  }

  @Patch('funds/:categoryId')
  @RequirePermissions(Permission.FinanceWrite)
  @ApiParam({ name: 'categoryId', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: { ...openApiSchema(financeFundUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(financeFundSchema) })
  @ApiNotFoundResponse({ description: 'Active fund not found in the account' })
  saveFund(@Param('categoryId') categoryId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const fund = validateFinanceInput(fundPathSchema, { categoryId });
    return this.planning.saveFund(user.userId, fund.categoryId.toLowerCase(), validateFinanceInput(financeFundUpdateSchema, body));
  }

  @Delete('funds/:categoryId')
  @HttpCode(204)
  @RequirePermissions(Permission.FinanceWrite)
  @ApiParam({ name: 'categoryId', schema: { type: 'string', format: 'uuid' } })
  @ApiNoContentResponse({ description: 'Fund closed and any balance transferred' })
  @ApiNotFoundResponse({ description: 'Fund not found in the account' })
  @ApiConflictResponse({ description: 'The remaining balance cannot be transferred today' })
  removeFund(@Param('categoryId') categoryId: string, @CurrentUser() user: SessionUser) {
    const fund = validateFinanceInput(fundPathSchema, { categoryId });
    return this.planning.removeFund(user.userId, fund.categoryId.toLowerCase());
  }

  @Get('expense-categories')
  @ApiOkResponse({ schema: openApiSchema(financeExpenseCategoriesSchema) })
  async listExpenseCategories(@CurrentUser() user: SessionUser) {
    return { items: await this.categories.listExpenseCategories(user.userId) };
  }

  @Post('expense-categories')
  @RequirePermissions(Permission.FinanceWrite)
  @ApiBody({ schema: openApiSchema(financeExpenseCategoryCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(financeExpenseCategorySchema) })
  createExpenseCategory(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.categories.createExpenseCategory(user.userId, validateFinanceInput(financeExpenseCategoryCreateSchema, body));
  }

  @Patch('expense-categories/:id')
  @RequirePermissions(Permission.FinanceWrite)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: openApiSchema(financeExpenseCategoryUpdateSchema) })
  @ApiOkResponse({ schema: openApiSchema(financeExpenseCategorySchema) })
  @ApiNotFoundResponse({ description: 'Active expense category not found in the account' })
  updateExpenseCategory(@Param('id') id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const category = validateFinanceInput(expenseCategoryPathSchema, { id });
    return this.categories.updateExpenseCategory(
      user.userId,
      category.id.toLowerCase(),
      validateFinanceInput(financeExpenseCategoryUpdateSchema, body),
    );
  }

  @Delete('expense-categories/:id')
  @HttpCode(204)
  @RequirePermissions(Permission.FinanceWrite)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiNoContentResponse({ description: 'Expense category removed or archived' })
  @ApiNotFoundResponse({ description: 'Expense category not found in the account' })
  removeExpenseCategory(@Param('id') id: string, @CurrentUser() user: SessionUser) {
    const category = validateFinanceInput(expenseCategoryPathSchema, { id });
    return this.categories.removeExpenseCategory(user.userId, category.id.toLowerCase());
  }

  @Get('budgets')
  @ApiQuery({ name: 'page', required: false, schema: { type: 'string' } })
  @ApiQuery({ name: 'pageSize', required: false, schema: { type: 'string' } })
  @ApiOkResponse({ schema: openApiSchema(financeBudgetListSchema) })
  listBudgets(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.planning.listBudgets(user.userId, validateFinanceInput(financeBudgetListQuerySchema, query));
  }

  @Get('budgets/:month')
  @ApiParam(monthParam)
  @ApiOkResponse({ ...budgetResponse, description: 'Monthly budget or null before planning' })
  async getBudget(@Param('month') month: string, @CurrentUser() user: SessionUser, @Res() response: Response) {
    response.json(await this.planning.readBudget(user.userId, readMonth(month)));
  }

  @Put('budgets/:month')
  @RequirePermissions(Permission.FinanceWrite)
  @ApiParam(monthParam)
  @ApiBody({ schema: openApiSchema(financeBudgetInputSchema) })
  @ApiOkResponse({ schema: openApiSchema(financeBudgetResponseSchema.unwrap()) })
  saveBudget(@Param('month') month: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.planning.saveBudget(user.userId, readMonth(month), validateFinanceInput(financeBudgetInputSchema, body));
  }

  @Put('reconciliations/:month')
  @RequirePermissions(Permission.FinanceWrite)
  @ApiParam(monthParam)
  @ApiBody({ schema: openApiSchema(financeReconciliationInputSchema) })
  @ApiOkResponse({ schema: openApiSchema(financeReconciliationResponseSchema) })
  async saveSnapshot(@Param('month') month: string, @Body() body: unknown, @CurrentUser() user: SessionUser, @Res() response: Response) {
    const clearing = typeof body === 'object' && body !== null && 'actualOutsideVnd' in body && body.actualOutsideVnd === null;
    const schema = financeReconciliationInputSchema.options[clearing ? 1 : 0];
    const input = validateFinanceInput<FinanceReconciliationInput>(schema, body);
    response.json(await this.planning.saveSnapshot(user.userId, readMonth(month), input));
  }

  @Get('overview')
  @ApiQuery({ name: 'month', required: false, schema: openApiSchema(financeMonthSchema),
    description: 'Defaults to the current month in the account time zone.' })
  @ApiOkResponse({ schema: openApiSchema(financeOverviewSchema) })
  getOverview(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { month } = validateFinanceInput(financeOverviewQuerySchema, query);
    return this.overview.get(user.userId, month);
  }
}
