import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { effectivePreferencesSchema, preferencesUpdateSchema, type SessionUser } from '@jkp/contracts';
import { CurrentUser } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { UserPreferencesService } from './user-preferences.service';

@ApiTags('User Preferences')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@Controller('me/preferences')
export class UserPreferencesController {
  constructor(private readonly preferences: UserPreferencesService) {}

  @Get()
  @ApiOkResponse({ schema: openApiSchema(effectivePreferencesSchema) })
  read(@CurrentUser() user: SessionUser) {
    return this.preferences.getEffective(user.userId);
  }

  @Patch()
  @ApiBody({ schema: { ...openApiSchema(preferencesUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(effectivePreferencesSchema) })
  @ApiBadRequestResponse({ description: 'Invalid preference input' })
  update(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    return this.preferences.update(user.userId, validate(preferencesUpdateSchema, body));
  }
}
