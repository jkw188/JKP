import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  financeCategoryListSchema, financeCategoryQuerySchema, financeInputErrorSchema, financeTransactionCreateSchema,
  financeTransactionDtoSchema, financeTransactionListSchema, financeTransactionQuerySchema, financeTransactionTypeSchema,
  financeTransactionUpdateSchema, Permission, type SessionUser,
} from '@jkp/contracts';
import type { Response } from 'express';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { FinanceCategoriesService } from './finance-categories.service';
import { validateFinanceInput } from './finance-input';
import { FinanceTransactionsService } from './finance-transactions.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const transactionId = { name: 'id', schema: { type: 'string', format: 'uuid' } } as const;
const queryFields = financeTransactionQuerySchema.shape;
const transactionResponse = { schema: openApiSchema(financeTransactionDtoSchema) };
const missing = { description: 'Transaction or category not found in the account' };

@ApiTags('Finance')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@ApiBadRequestResponse({ description: 'Invalid finance input', schema: openApiSchema(financeInputErrorSchema) })
@RequirePermissions(Permission.FinanceRead)
@Controller('finance')
export class FinanceController {
  constructor(
    private readonly categories: FinanceCategoriesService,
    private readonly transactions: FinanceTransactionsService,
  ) {}

  @Get('categories')
  @ApiQuery({ name: 'type', required: false, schema: openApiSchema(financeTransactionTypeSchema) })
  @ApiOkResponse({ schema: openApiSchema(financeCategoryListSchema) })
  async listCategories(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { type } = validateFinanceInput(financeCategoryQuerySchema, query);
    return { items: await this.categories.list(user.userId, type) };
  }

  @Get('transactions')
  @ApiQuery({ name: 'month', required: false, schema: openApiSchema(queryFields.month.unwrap()),
    description: 'Calendar month in the account time zone. Defaults to the current month.' })
  @ApiQuery({ name: 'type', required: false, schema: openApiSchema(financeTransactionTypeSchema) })
  @ApiQuery({ name: 'categoryId', required: false, schema: openApiSchema(queryFields.categoryId.unwrap()) })
  @ApiQuery({ name: 'pageSize', required: false, schema: openApiSchema(queryFields.pageSize.unwrap()) })
  @ApiQuery({ name: 'cursor', required: false, schema: openApiSchema(queryFields.cursor.unwrap()),
    description: 'Use nextCursor from the same month and filters.' })
  @ApiOkResponse({ schema: openApiSchema(financeTransactionListSchema) })
  @ApiNotFoundResponse(missing)
  listTransactions(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.transactions.list(user.userId, validateFinanceInput(financeTransactionQuerySchema, query));
  }

  @Post('transactions')
  @RequirePermissions(Permission.FinanceWrite)
  @ApiBody({ schema: openApiSchema(financeTransactionCreateSchema) })
  @ApiCreatedResponse(transactionResponse)
  @ApiOkResponse({ ...transactionResponse, description: 'Idempotent replay of the existing transaction' })
  @ApiNotFoundResponse(missing)
  @ApiConflictResponse({ description: 'Client request ID already used with different input' })
  async create(@Body() body: unknown, @CurrentUser() user: SessionUser, @Res({ passthrough: true }) response: Response) {
    const result = await this.transactions.create(user.userId, validateFinanceInput(financeTransactionCreateSchema, body));
    response.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result.transaction;
  }

  @Patch('transactions/:id')
  @RequirePermissions(Permission.FinanceWrite)
  @ApiParam(transactionId)
  @ApiBody({ schema: { ...openApiSchema(financeTransactionUpdateSchema), minProperties: 1 } })
  @ApiOkResponse(transactionResponse)
  @ApiNotFoundResponse(missing)
  update(@Param('id', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.transactions.update(user.userId, id, validateFinanceInput(financeTransactionUpdateSchema, body));
  }

  @Delete('transactions/:id')
  @RequirePermissions(Permission.FinanceWrite)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam(transactionId)
  @ApiNoContentResponse()
  @ApiNotFoundResponse(missing)
  remove(@Param('id', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.transactions.remove(user.userId, id);
  }
}
