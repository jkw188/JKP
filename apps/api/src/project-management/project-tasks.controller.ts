import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  projectTaskCreateSchema, projectTaskDtoSchema, projectTaskListQuerySchema, projectTaskPageSchema,
  projectTaskStatusSchema, projectTaskUpdateSchema, Permission, type SessionUser,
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
@Controller('projects/:projectId/tasks')
export class ProjectTasksController {
  constructor(private readonly items: ProjectItemsService) {}

  @Get()
  @ApiQuery({ name: 'status', enum: projectTaskStatusSchema.options, required: false })
  @ApiQuery({ name: 'milestoneId', schema: uuid, required: false })
  @ApiQuery({ name: 'cursor', type: String, required: false, description: 'nextCursor từ trang trước với cùng bộ lọc.' })
  @ApiOkResponse({ schema: openApiSchema(projectTaskPageSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  list(@Param('projectId', projectIdPipe) projectId: string, @Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.items.listTasks(user.userId, projectId, validateProjectInput(projectTaskListQuerySchema, query));
  }

  @Post()
  @RequirePermissions(Permission.ProjectWrite)
  @ApiBody({ schema: openApiSchema(projectTaskCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(projectTaskDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  create(@Param('projectId', projectIdPipe) projectId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.items.createTask(user.userId, projectId, validateProjectInput(projectTaskCreateSchema, body));
  }

  @Get(':taskId')
  @ApiParam({ name: 'taskId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(projectTaskDtoSchema) })
  detail(
    @Param('projectId', projectIdPipe) projectId: string, @Param('taskId', projectIdPipe) taskId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.items.getTask(user.userId, projectId, taskId);
  }

  @Patch(':taskId')
  @RequirePermissions(Permission.ProjectWrite)
  @ApiParam({ name: 'taskId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(projectTaskUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(projectTaskDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  update(
    @Param('projectId', projectIdPipe) projectId: string, @Param('taskId', projectIdPipe) taskId: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.items.updateTask(user.userId, projectId, taskId, validateProjectInput(projectTaskUpdateSchema, body));
  }
}
