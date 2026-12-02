import { Body, Controller, Get, Patch } from "@nestjs/common";
import { ApiBody, ApiCookieAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  accountUpdateSchema,
  Permission,
  type Account,
  type SessionUser,
} from "@jkp/contracts";
import { CurrentUser, RequirePermissions } from "../auth/auth.decorators";
import { PrismaService } from "../database/prisma.service";
import { validate } from "../http/validation";

@ApiTags("Account")
@ApiCookieAuth("session")
@RequirePermissions(Permission.AccountRead)
@Controller("account")
export class AccountController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: "Read the owner account" })
  get(@CurrentUser() user: SessionUser): Account {
    return {
      userId: user.userId,
      email: user.email,
      displayName: user.displayName,
    };
  }

  @Patch()
  @RequirePermissions(Permission.AccountWrite)
  @ApiOperation({ summary: "Update the owner display name" })
  @ApiBody({
    schema: {
      type: "object",
      required: ["displayName"],
      properties: {
        displayName: { type: "string", minLength: 1, maxLength: 80 },
      },
    },
  })
  async update(
    @Body() body: unknown,
    @CurrentUser() user: SessionUser,
  ): Promise<Account> {
    const data = validate(accountUpdateSchema, body);
    const updated = await this.prisma.user.update({
      where: { id: user.userId },
      data,
      select: { id: true, email: true, displayName: true },
    });
    return {
      userId: updated.id,
      email: updated.email,
      displayName: updated.displayName,
    };
  }
}
