import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiForbiddenResponse, ApiNoContentResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Permission, productActionsDtoSchema, productActionsInputSchema, type SessionUser } from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { ProductActionsService } from './product-actions.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const uuid = { type: 'string', format: 'uuid' } as const;
const linkedActionsSchema = openApiSchema(productActionsDtoSchema);

@ApiTags('Quarter products')
@ApiCookieAuth('session')
@ApiParam({ name: 'projectId', schema: uuid })
@ApiParam({ name: 'productId', schema: uuid })
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@ApiNotFoundResponse({ description: 'Product not found in scope' })
@RequirePermissions(Permission.QuarterProjectRead, Permission.ActionPlanRead)
@Controller('quarter-projects/:projectId/products/:productId/actions')
export class ProductActionsController {
  constructor(private readonly actions: ProductActionsService) {}

  @Get()
  @ApiOkResponse({ schema: linkedActionsSchema })
  list(
    @Param('projectId', idPipe) projectId: string, @Param('productId', idPipe) productId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.actions.list(user.userId, projectId, productId);
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiBody({ schema: openApiSchema(productActionsInputSchema) })
  @ApiOkResponse({ schema: linkedActionsSchema })
  @ApiBadRequestResponse({ description: 'Missing or invalid Action IDs' })
  @ApiNotFoundResponse({ description: 'Product or Action not found in scope' })
  add(
    @Param('projectId', idPipe) projectId: string, @Param('productId', idPipe) productId: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.actions.add(user.userId, projectId, productId, validate(productActionsInputSchema, body));
  }

  @Delete(':actionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiParam({ name: 'actionId', schema: uuid })
  @ApiNoContentResponse()
  remove(
    @Param('projectId', idPipe) projectId: string, @Param('productId', idPipe) productId: string,
    @Param('actionId', idPipe) actionId: string, @CurrentUser() user: SessionUser,
  ) {
    return this.actions.remove(user.userId, projectId, productId, actionId);
  }
}
