import { Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiForbiddenResponse, ApiInternalServerErrorResponse, ApiNotFoundResponse,
  ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  actionStatusDtoSchema, actionStatusInputSchema, Permission, periodTypeSchema,
  planTrackingDtoSchema, planTrackingMatrixDtoSchema, planTrackingMatrixQuerySchema,
  planTrackingQuerySchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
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
