import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post,
  Query, Req, Res, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiPayloadTooLargeResponse,
  ApiQuery, ApiServiceUnavailableResponse, ApiTags, ApiUnauthorizedResponse, ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import {
  evidenceDtoSchema, evidenceFileCreateSchema, evidenceFileLimit, evidenceLinkCreateSchema, evidenceListQuerySchema,
  evidenceListSchema, evidenceUpdateSchema, Permission, type SessionUser,
} from '@jkp/contracts';
import type { Request, Response } from 'express';
import { z, type ZodType } from 'zod';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { validateEvidenceFile, type UploadedEvidenceFile } from './evidence-file';
import { EvidenceStorageService } from './evidence-storage.service';

const evidenceIdPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const evidenceIdParam = { name: 'id', schema: { type: 'string', format: 'uuid' } };
const invalidInput = openApiSchema(z.object({ statusCode: z.literal(400), message: z.string(), field: z.string().optional() }));
const evidenceSchema = openApiSchema(evidenceDtoSchema);
const multipartSchema = openApiSchema(evidenceFileCreateSchema);
const fileResponses = Object.fromEntries(['application/pdf', 'image/png', 'image/jpeg'].map(type =>
  [type, { schema: { type: 'string', format: 'binary' } }],
));

function validateInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue.code === 'unrecognized_keys' ? issue.keys[0] : issue.path[0];
  const hasFieldMessage = issue.code !== 'unrecognized_keys' && (field === 'url' || field === 'title' || field === 'deliverableId');
  throw new BadRequestException({
    statusCode: 400,
    field: typeof field === 'string' ? field : undefined,
    message: issue.code === 'custom' || hasFieldMessage ? issue.message : 'Thông tin minh chứng không hợp lệ.',
  });
}

@ApiTags('Evidence Storage')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Phiên không hợp lệ.' })
@ApiForbiddenResponse({ description: 'Thiếu quyền trên đầu ra.' })
@ApiNotFoundResponse({ description: 'Đầu ra hoặc minh chứng không khả dụng trong tài khoản.' })
@RequirePermissions(Permission.ProjectRead)
@Controller('evidence')
export class EvidenceStorageController {
  constructor(private readonly evidence: EvidenceStorageService) {}

  @Get()
  @ApiQuery({ name: 'deliverableId', schema: { type: 'string', format: 'uuid' }, required: true })
  @ApiOkResponse({ schema: openApiSchema(evidenceListSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  list(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { deliverableId } = validateInput(evidenceListQuerySchema, query);
    return this.evidence.list(user.userId, deliverableId);
  }

  @Post()
  @RequirePermissions(Permission.ProjectWrite)
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: evidenceFileLimit + 1, files: 1, fields: 4, parts: 6, fieldSize: 16 * 1024 },
  }))
  @ApiOperation({
    requestBody: {
      required: true,
      content: {
        'application/json': { schema: openApiSchema(evidenceLinkCreateSchema) },
        'multipart/form-data': {
          schema: {
            ...multipartSchema,
            properties: { ...multipartSchema.properties, file: { type: 'string', format: 'binary' } },
            required: [...(multipartSchema.required ?? []), 'file'],
          },
        },
      },
    },
  })
  @ApiCreatedResponse({ schema: evidenceSchema })
  @ApiOkResponse({ schema: evidenceSchema, description: 'Gửi lại cùng mã yêu cầu và dữ liệu.' })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiConflictResponse({ description: 'Mã yêu cầu đã được dùng với dữ liệu khác.' })
  @ApiPayloadTooLargeResponse({ description: 'Tệp vượt quá 10 MiB.' })
  @ApiUnsupportedMediaTypeResponse({ description: 'Chỉ nhận PDF, PNG và JPEG khớp nội dung tệp.' })
  @ApiServiceUnavailableResponse({ description: 'Kho tệp tạm thời không khả dụng.' })
  async create(
    @Req() request: Request, @UploadedFile() file: UploadedEvidenceFile | undefined,
    @CurrentUser() user: SessionUser, @Res({ passthrough: true }) response: Response,
  ) {
    const isMultipart = request.is('multipart/form-data');
    if (!isMultipart && !request.is('application/json')) {
      throw new BadRequestException('Gửi liên kết bằng JSON hoặc gửi tệp bằng multipart/form-data.');
    }
    const input = isMultipart
      ? { ...validateInput(evidenceFileCreateSchema, request.body), ...validateEvidenceFile(file) }
      : validateInput(evidenceLinkCreateSchema, request.body);
    const { item, created } = await this.evidence.create(user.userId, input);
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return item;
  }

  @Get(':id/content')
  @ApiParam(evidenceIdParam)
  @ApiOkResponse({ content: fileResponses, headers: { 'Content-Disposition': { schema: { type: 'string' } } } })
  @ApiBadRequestResponse({ description: 'Minh chứng liên kết không có nội dung tệp.' })
  @ApiServiceUnavailableResponse({ description: 'Kho tệp tạm thời không khả dụng.' })
  async content(
    @Param('id', evidenceIdPipe) id: string, @CurrentUser() user: SessionUser, @Res({ passthrough: true }) response: Response,
  ) {
    const file = await this.evidence.readFile(user.userId, id);
    response.attachment(file.fileName).type(file.mimeType).setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(file.content);
  }

  @Patch(':id')
  @RequirePermissions(Permission.ProjectWrite)
  @ApiParam(evidenceIdParam)
  @ApiBody({ schema: { ...openApiSchema(evidenceUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: evidenceSchema })
  @ApiBadRequestResponse({ schema: invalidInput })
  update(@Param('id', evidenceIdPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.evidence.update(user.userId, id, validateInput(evidenceUpdateSchema, body));
  }

  @Delete(':id')
  @RequirePermissions(Permission.ProjectWrite)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam(evidenceIdParam)
  @ApiNoContentResponse()
  remove(@Param('id', evidenceIdPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.evidence.remove(user.userId, id);
  }
}
