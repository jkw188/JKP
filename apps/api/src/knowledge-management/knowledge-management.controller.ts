import { BadRequestException, Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  knowledgeItemCreateSchema, knowledgeItemDtoSchema, knowledgeItemPageSchema, knowledgeItemQuerySchema,
  knowledgeItemUpdateSchema, Permission, technologyMappingCreateSchema, technologyMappingDtoSchema,
  technologyMappingListSchema, technologyMappingQuerySchema, type SessionUser,
} from '@jkp/contracts';
import { z, type ZodType } from 'zod';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { KnowledgeManagementService } from './knowledge-management.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const itemId = { name: 'id', schema: { type: 'string', format: 'uuid' } } as const;
const invalidInput = {
  schema: openApiSchema(z.object({ statusCode: z.literal(400), message: z.string(), field: z.string().optional() })),
};
const missing = { description: 'Mục kiến thức hoặc ánh xạ không khả dụng trong tài khoản.' };

function validateInput<T>(schema: ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  const field = [...issue.path, ...(issue.code === 'unrecognized_keys' ? issue.keys.slice(0, 1) : [])].join('.') || undefined;
  const message = field === 'targetDate' ? 'Nhập ngày hợp lệ theo định dạng YYYY-MM-DD.' : issue.message;
  throw new BadRequestException({ statusCode: 400, message, field });
}

@ApiTags('Knowledge Management')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Phiên không hợp lệ.' })
@ApiForbiddenResponse({ description: 'Thiếu quyền Knowledge Management.' })
@RequirePermissions(Permission.KnowledgeRead)
@Controller('knowledge')
export class KnowledgeManagementController {
  constructor(private readonly knowledge: KnowledgeManagementService) {}

  @Get('technologies')
  @ApiQuery({ name: 'field', required: false, schema: openApiSchema(technologyMappingQuerySchema.shape.field.unwrap()) })
  @ApiOkResponse({ schema: openApiSchema(technologyMappingListSchema) })
  @ApiBadRequestResponse(invalidInput)
  listMappings(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.knowledge.listMappings(user.userId, validateInput(technologyMappingQuerySchema, query).field);
  }

  @Post('technologies')
  @RequirePermissions(Permission.KnowledgeWrite)
  @ApiBody({ schema: openApiSchema(technologyMappingCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(technologyMappingDtoSchema) })
  @ApiBadRequestResponse(invalidInput)
  @ApiConflictResponse({ description: 'Cặp Field–Technology hoặc Prefix đã tồn tại.' })
  createMapping(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.knowledge.createMapping(user.userId, validateInput(technologyMappingCreateSchema, body));
  }

  @Get('items')
  @ApiQuery({ name: 'q', required: false, schema: openApiSchema(knowledgeItemQuerySchema.shape.q.unwrap()) })
  @ApiQuery({ name: 'field', required: false, schema: openApiSchema(knowledgeItemQuerySchema.shape.field.unwrap()) })
  @ApiQuery({ name: 'mappingId', required: false, schema: openApiSchema(knowledgeItemQuerySchema.shape.mappingId.unwrap()) })
  @ApiQuery({ name: 'status', required: false, schema: openApiSchema(knowledgeItemQuerySchema.shape.status.unwrap()) })
  @ApiQuery({ name: 'priority', required: false, schema: openApiSchema(knowledgeItemQuerySchema.shape.priority.unwrap()) })
  @ApiQuery({ name: 'overdue', required: false, schema: openApiSchema(knowledgeItemQuerySchema.shape.overdue.unwrap()) })
  @ApiQuery({ name: 'cursor', required: false, schema: openApiSchema(knowledgeItemQuerySchema.shape.cursor.unwrap()) })
  @ApiQuery({ name: 'pageSize', required: false, schema: openApiSchema(knowledgeItemQuerySchema.shape.pageSize.unwrap()) })
  @ApiOkResponse({ schema: openApiSchema(knowledgeItemPageSchema) })
  @ApiBadRequestResponse(invalidInput)
  @ApiNotFoundResponse(missing)
  listItems(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.knowledge.listItems(user.userId, validateInput(knowledgeItemQuerySchema, query));
  }

  @Post('items')
  @RequirePermissions(Permission.KnowledgeWrite)
  @ApiBody({ schema: openApiSchema(knowledgeItemCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(knowledgeItemDtoSchema) })
  @ApiBadRequestResponse(invalidInput)
  @ApiNotFoundResponse(missing)
  createItem(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.knowledge.createItem(user.userId, validateInput(knowledgeItemCreateSchema, body));
  }

  @Get('items/:id')
  @ApiParam(itemId)
  @ApiOkResponse({ schema: openApiSchema(knowledgeItemDtoSchema) })
  @ApiNotFoundResponse(missing)
  getItem(@Param('id', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.knowledge.getItem(user.userId, id);
  }

  @Patch('items/:id')
  @RequirePermissions(Permission.KnowledgeWrite)
  @ApiParam(itemId)
  @ApiBody({ schema: { ...openApiSchema(knowledgeItemUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(knowledgeItemDtoSchema) })
  @ApiBadRequestResponse(invalidInput)
  @ApiNotFoundResponse(missing)
  updateItem(@Param('id', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.knowledge.updateItem(user.userId, id, validateInput(knowledgeItemUpdateSchema, body));
  }
}
