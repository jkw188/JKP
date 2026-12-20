import { Body, Controller, Delete, Get, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiInternalServerErrorResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  actionStatusDtoSchema, actionStatusInputSchema, Permission, periodTypeSchema,
  planTrackingDtoSchema, planTrackingMatrixDtoSchema, planTrackingMatrixQuerySchema,
  planTrackingQuerySchema, trackingStatusCreateSchema, trackingStatusDtoSchema,
  trackingStatusUpdateSchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiListSchema, openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { PlanTrackingService } from './plan-tracking.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const uuid = { type: 'string', format: 'uuid' } as const;

@ApiTags('Plan Tracking')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@ApiNotFoundResponse({ description: 'Period or tracking item not found in scope' })
@ApiBadRequestResponse({ description: 'Invalid input' })
@RequirePermissions(Permission.ActionPlanRead)
@Controller('plan-tracking')
export class PlanTrackingController {
  constructor(private readonly tracking: PlanTrackingService) {}

  @Get()
  @ApiQuery({ name: 'periodId', schema: uuid, required: true })
  @ApiOkResponse({ schema: openApiSchema(planTrackingDtoSchema) })
  getTracking(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { periodId } = validate(planTrackingQuerySchema, query);
    return this.tracking.getTracking(user.userId, periodId);
  }

  @Get('matrix')
  @ApiQuery({ name: 'type', enum: periodTypeSchema.options, required: true })
  @ApiQuery({ name: 'from', type: String, required: false })
  @ApiQuery({ name: 'to', type: String, required: false })
  @ApiOkResponse({ schema: openApiSchema(planTrackingMatrixDtoSchema) })
  getMatrix(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.tracking.getMatrix(user.userId, validate(planTrackingMatrixQuerySchema, query));
  }

  @Get('statuses')
  @ApiOkResponse({ schema: openApiListSchema(trackingStatusDtoSchema) })
  async listStatuses(@CurrentUser() user: SessionUser) {
    return { items: await this.tracking.listStatuses(user.userId) };
  }

  @Post('statuses')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiBody({ schema: openApiSchema(trackingStatusCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(trackingStatusDtoSchema) })
  @ApiConflictResponse({ description: 'Duplicate status code' })
  createStatus(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.tracking.createStatus(user.userId, validate(trackingStatusCreateSchema, body));
  }

  @Patch('statuses/:statusId')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'statusId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(trackingStatusUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(trackingStatusDtoSchema) })
  @ApiConflictResponse({ description: 'Duplicate status code' })
  updateStatus(@Param('statusId', idPipe) statusId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.tracking.updateStatus(user.userId, statusId, validate(trackingStatusUpdateSchema, body));
  }

  @Delete('statuses/:statusId')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'statusId', schema: uuid })
  deleteStatus(@Param('statusId', idPipe) statusId: string, @CurrentUser() user: SessionUser) {
    return this.tracking.deleteStatus(user.userId, statusId);
  }

  @Put(':periodId/items/:itemId/status')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiParam({ name: 'periodId', schema: uuid })
  @ApiParam({ name: 'itemId', schema: uuid })
  @ApiBody({ schema: openApiSchema(actionStatusInputSchema) })
  @ApiOkResponse({ schema: openApiSchema(actionStatusDtoSchema) })
  @ApiInternalServerErrorResponse({ description: 'Unable to save the status and audit event' })
  setStatus(
    @Param('periodId', idPipe) periodId: string, @Param('itemId', idPipe) itemId: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    const { status } = validate(actionStatusInputSchema, body);
    return this.tracking.setStatus(user.userId, periodId, itemId, status);
  }
}
