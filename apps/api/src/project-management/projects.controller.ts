import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, projectCreateSchema, projectDetailSchema, projectDtoSchema, projectListQuerySchema,
  projectPageSchema, projectStatusSchema, projectUpdateSchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { invalidProjectInputSchema, projectIdPipe, uuid, validateProjectInput } from './project-management.http';
import { ProjectsService } from './projects.service';

@ApiTags('Project Management')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Phiên không hợp lệ.' })
@ApiForbiddenResponse({ description: 'Thiếu quyền dự án.' })
@RequirePermissions(Permission.ProjectRead)
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  @ApiQuery({ name: 'q', type: String, required: false, description: 'Tìm theo một phần tên dự án, không phân biệt hoa thường.' })
  @ApiQuery({ name: 'status', enum: projectStatusSchema.options, required: false })
  @ApiQuery({ name: 'cursor', type: String, required: false, description: 'nextCursor từ trang trước với cùng bộ lọc.' })
  @ApiOkResponse({ schema: openApiSchema(projectPageSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  list(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.projects.list(user.userId, validateProjectInput(projectListQuerySchema, query));
  }

  @Post()
  @RequirePermissions(Permission.ProjectWrite)
  @ApiBody({ schema: openApiSchema(projectCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(projectDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  create(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.projects.create(user.userId, validateProjectInput(projectCreateSchema, body));
  }

  @Get(':projectId')
  @ApiParam({ name: 'projectId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(projectDetailSchema) })
  @ApiNotFoundResponse({ description: 'Dự án không khả dụng trong tài khoản.' })
  detail(@Param('projectId', projectIdPipe) projectId: string, @CurrentUser() user: SessionUser) {
    return this.projects.detail(user.userId, projectId);
  }

  @Patch(':projectId')
  @RequirePermissions(Permission.ProjectWrite)
  @ApiParam({ name: 'projectId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(projectUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(projectDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  @ApiNotFoundResponse({ description: 'Dự án không khả dụng trong tài khoản.' })
  update(
    @Param('projectId', projectIdPipe) projectId: string, @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.projects.update(user.userId, projectId, validateProjectInput(projectUpdateSchema, body));
  }
}
