import { BadRequestException, Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiForbiddenResponse, ApiInternalServerErrorResponse,
  ApiOkResponse, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  effectivePreferencesSchema, preferencesInputErrorSchema, preferencesUpdateSchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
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
  @ApiBody({
    description: 'Omitted fields keep their stored values. Send null to restore a field to its default.',
    schema: { ...openApiSchema(preferencesUpdateSchema), minProperties: 1 },
  })
  @ApiOkResponse({ schema: openApiSchema(effectivePreferencesSchema) })
  @ApiBadRequestResponse({
    description: 'Invalid preference input', schema: openApiSchema(preferencesInputErrorSchema),
  })
  @ApiForbiddenResponse({ description: 'Disallowed request origin' })
  @ApiInternalServerErrorResponse({ description: 'Unable to save preferences' })
  update(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    const parsed = preferencesUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Tùy chọn cá nhân không hợp lệ.',
        issues: parsed.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
      });
    }
    return this.preferences.update(user.userId, parsed.data);
  }
}
