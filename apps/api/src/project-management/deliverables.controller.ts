import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  deliverableCreateSchema, deliverableDtoSchema, deliverableListQuerySchema, deliverablePageSchema,
  deliverableStatusSchema, deliverableUpdateSchema, Permission, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { ProjectItemsService } from './project-items.service';
import { invalidProjectInputSchema, projectIdPipe, uuid, validateProjectInput } from './project-management.http';

@ApiTags('Project Management')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Phiên không hợp lệ.' })
@ApiForbiddenResponse({ description: 'Thiếu quyền dự án.' })
@ApiNotFoundResponse({ description: 'Dự án, mốc hoặc bản ghi không khả dụng.' })
@ApiParam({ name: 'projectId', schema: uuid })
@RequirePermissions(Permission.ProjectRead)
@Controller('projects/:projectId/deliverables')
export class DeliverablesController {
  constructor(private readonly items: ProjectItemsService) {}

  @Get()
  @ApiQuery({ name: 'status', enum: deliverableStatusSchema.options, required: false })
  @ApiQuery({ name: 'milestoneId', schema: uuid, required: false })
  @ApiQuery({ name: 'cursor', type: String, required: false, description: 'nextCursor từ trang trước với cùng bộ lọc.' })
  @ApiOkResponse({ schema: openApiSchema(deliverablePageSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  list(@Param('projectId', projectIdPipe) projectId: string, @Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.items.listDeliverables(user.userId, projectId, validateProjectInput(deliverableListQuerySchema, query));
  }

  @Post()
  @RequirePermissions(Permission.ProjectWrite)
  @ApiBody({ schema: openApiSchema(deliverableCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(deliverableDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  create(@Param('projectId', projectIdPipe) projectId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.items.createDeliverable(user.userId, projectId, validateProjectInput(deliverableCreateSchema, body));
  }

  @Get(':deliverableId')
  @ApiParam({ name: 'deliverableId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(deliverableDtoSchema) })
  detail(
    @Param('projectId', projectIdPipe) projectId: string, @Param('deliverableId', projectIdPipe) deliverableId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.items.getDeliverable(user.userId, projectId, deliverableId);
  }

  @Patch(':deliverableId')
  @RequirePermissions(Permission.ProjectWrite)
  @ApiParam({ name: 'deliverableId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(deliverableUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(deliverableDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  update(
    @Param('projectId', projectIdPipe) projectId: string, @Param('deliverableId', projectIdPipe) deliverableId: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.items.updateDeliverable(user.userId, projectId, deliverableId, validateProjectInput(deliverableUpdateSchema, body));
  }
}
