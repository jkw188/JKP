import { Body, Controller, Delete, Get, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  actionCreateSchema, actionDtoSchema, actionFieldDtoSchema, actionFieldInputSchema, actionGoalCreateSchema,
  actionGoalDtoSchema, actionGoalFieldAssignSchema, actionGoalUpdateSchema, actionPlanDtoSchema,
  actionPlanImportResultSchema, actionPlanImportSchema, actionSearchSchema, actionUpdateSchema,
  Permission, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiListSchema, openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { ActionPlanService } from './action-plan.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const uuid = { type: 'string', format: 'uuid' } as const;

@ApiTags('Action Plan')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@ApiBadRequestResponse({ description: 'Invalid input' })
@RequirePermissions(Permission.ActionPlanRead)
@Controller('action-plan')
export class ActionPlanController {
  constructor(private readonly actionPlan: ActionPlanService) {}

  @Get()
  @ApiOkResponse({ schema: openApiSchema(actionPlanDtoSchema) })
  getPlan(@CurrentUser() user: SessionUser) {
    return this.actionPlan.getPlan(user.userId);
  }

  @Post('fields')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiBody({ schema: openApiSchema(actionFieldInputSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(actionFieldDtoSchema) })
  createField(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.actionPlan.createField(user.userId, validate(actionFieldInputSchema, body));
  }

  @Patch('fields/:id')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'id', schema: uuid })
  @ApiBody({ schema: openApiSchema(actionFieldInputSchema) })
  @ApiOkResponse({ schema: openApiSchema(actionFieldDtoSchema) })
  @ApiNotFoundResponse({ description: 'Field not found in the account' })
  updateField(@Param('id', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.actionPlan.updateField(user.userId, id, validate(actionFieldInputSchema, body));
  }

  @Delete('fields/:id')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'id', schema: uuid })
  @ApiNotFoundResponse({ description: 'Field not found in the account' })
  deleteField(@Param('id', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.actionPlan.deleteField(user.userId, id);
  }

  @Post('goals')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiBody({ schema: openApiSchema(actionGoalCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(actionGoalDtoSchema) })
  @ApiNotFoundResponse({ description: 'Field not found in the account' })
  createGoal(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.actionPlan.createGoal(user.userId, validate(actionGoalCreateSchema, body));
  }

  @Patch('goals/:id')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'id', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(actionGoalUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(actionGoalDtoSchema) })
  @ApiNotFoundResponse({ description: 'Goal or field not found in the account' })
  updateGoal(@Param('id', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.actionPlan.updateGoal(user.userId, id, validate(actionGoalUpdateSchema, body));
  }

  @Post('goals/:id/fields')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'id', schema: uuid })
  @ApiBody({ schema: openApiSchema(actionGoalFieldAssignSchema) })
  @ApiOkResponse({ schema: openApiSchema(actionGoalDtoSchema) })
  @ApiNotFoundResponse({ description: 'Goal or field not found in the account' })
  assignGoalToField(@Param('id', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.actionPlan.assignGoalToField(user.userId, id, validate(actionGoalFieldAssignSchema, body));
  }

  @Delete('goals/:id/fields/:fieldId')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'id', schema: uuid })
  @ApiParam({ name: 'fieldId', schema: uuid })
  @ApiNotFoundResponse({ description: 'Goal or field not found in the account' })
  unlinkGoalFromField(
    @Param('id', idPipe) id: string,
    @Param('fieldId', idPipe) fieldId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.actionPlan.unlinkGoalFromField(user.userId, id, fieldId);
  }

  @Delete('goals/:id')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'id', schema: uuid })
  @ApiNotFoundResponse({ description: 'Goal not found in the account' })
  deleteGoal(@Param('id', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.actionPlan.deleteGoal(user.userId, id);
  }

  @Get('actions')
  @ApiQuery({ name: 'q', type: String, required: false })
  @ApiOkResponse({ schema: openApiListSchema(actionDtoSchema) })
  async listActions(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { q } = validate(actionSearchSchema, query);
    return { items: await this.actionPlan.listActions(user.userId, q) };
  }

  @Post('actions')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiBody({ schema: openApiSchema(actionCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(actionDtoSchema) })
  @ApiNotFoundResponse({ description: 'Field not found in the account' })
  createAction(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.actionPlan.createAction(user.userId, validate(actionCreateSchema, body));
  }

  @Patch('actions/:actionId')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'actionId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(actionUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(actionDtoSchema) })
  @ApiNotFoundResponse({ description: 'Action or field not found in the account' })
  updateAction(@Param('actionId', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.actionPlan.updateAction(user.userId, id, validate(actionUpdateSchema, body));
  }

  @Delete('actions/:actionId')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'actionId', schema: uuid })
  @ApiNotFoundResponse({ description: 'Action not found in the account' })
  deleteAction(@Param('actionId', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.actionPlan.deleteAction(user.userId, id);
  }

  @Post('actions/:actionId/complete-early')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'actionId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(actionDtoSchema) })
  @ApiNotFoundResponse({ description: 'Action not found in the account' })
  completeEarly(@Param('actionId', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.actionPlan.completeEarly(user.userId, id);
  }

  @Delete('actions/:actionId/complete-early')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'actionId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(actionDtoSchema) })
  @ApiNotFoundResponse({ description: 'Action not found in the account' })
  undoCompleteEarly(@Param('actionId', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.actionPlan.undoCompleteEarly(user.userId, id);
  }

  @Post('import')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiBody({ schema: openApiSchema(actionPlanImportSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(actionPlanImportResultSchema) })
  importPlan(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.actionPlan.importPlan(user.userId, validate(actionPlanImportSchema, body));
  }
}
