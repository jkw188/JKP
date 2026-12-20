import { Controller, Get, HttpStatus, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiNotFoundResponse,
  ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, auditEventSchema, auditListQuerySchema, auditListSchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequireAnyPermission } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { AuditLogService } from './audit-log.service';

const queryFields = auditListQuerySchema.shape;
const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Audit Log')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing audit permission' })
@RequireAnyPermission(Permission.AuditReadOwn, Permission.AuditReadSystem)
@Controller('audit-events')
export class AuditLogController {
  constructor(private readonly audit: AuditLogService) {}

  @Get()
  @ApiQuery({ name: 'scope', required: true, enum: queryFields.scope.options })
  @ApiQuery({ name: 'from', required: false, schema: openApiSchema(queryFields.from.unwrap()), description: 'Inclusive in the viewer’s time zone' })
  @ApiQuery({ name: 'to', required: false, schema: openApiSchema(queryFields.to.unwrap()), description: 'Inclusive in the viewer’s time zone' })
  @ApiQuery({ name: 'eventType', required: false, enum: queryFields.eventType.unwrap().options })
  @ApiQuery({ name: 'objectId', required: false, schema: openApiSchema(queryFields.objectId.unwrap()) })
  @ApiQuery({ name: 'cursor', required: false, schema: openApiSchema(queryFields.cursor.unwrap()), description: 'nextCursor from the previous page using the same filters' })
  @ApiQuery({ name: 'pageSize', required: false, schema: openApiSchema(queryFields.pageSize.unwrap()) })
  @ApiOkResponse({ schema: openApiSchema(auditListSchema) })
  @ApiBadRequestResponse({ description: 'Invalid audit filters or cursor' })
  list(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.audit.list(user, validate(auditListQuerySchema, query));
  }

  @Get(':id')
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({ schema: openApiSchema(auditEventSchema) })
  @ApiNotFoundResponse({ description: 'Event missing or outside the readable scope' })
  read(@Param('id', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.audit.read(user, id);
  }
}
