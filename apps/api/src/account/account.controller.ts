import { BadRequestException, Body, Controller, Get, Header, NotFoundException, Patch, Put, StreamableFile, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import {
  accountUpdateSchema,
  avatarFileLimit,
  Permission,
  type Account,
  type SessionUser,
} from "@jkp/contracts";
import { CurrentUser, RequirePermissions } from "../auth/auth.decorators";
import { PrismaService } from "../database/prisma.service";
import { validate } from "../http/validation";

@ApiTags("Account")
@ApiCookieAuth("session")
@Controller("account")
export class AccountController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermissions(Permission.AccountRead)
  @ApiOperation({ summary: "Read the owner account" })
  get(@CurrentUser() user: SessionUser): Account {
    return {
      userId: user.userId,
      email: user.email,
      displayName: user.displayName,
      ...(user.avatarVersion && { avatarVersion: user.avatarVersion }),
    };
  }

  @Patch()
  @RequirePermissions(Permission.AccountRead, Permission.AccountWrite)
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
      ...(user.avatarVersion && { avatarVersion: user.avatarVersion }),
    };
  }

  @Get("avatar")
  @Header("X-Content-Type-Options", "nosniff")
  async avatar(@CurrentUser() user: SessionUser): Promise<StreamableFile> {
    const avatar = await this.prisma.userAvatar.findUnique({ where: { userId: user.userId } });
    if (!avatar) throw new NotFoundException("Tài khoản chưa có ảnh đại diện.");
    return new StreamableFile(avatar.content, { type: avatar.contentType, disposition: 'inline; filename="avatar"' });
  }

  @Put("avatar")
  @RequirePermissions(Permission.AccountRead, Permission.AccountWrite)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: avatarFileLimit, files: 1, fields: 0 } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" } } } })
  async uploadAvatar(@UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined, @CurrentUser() user: SessionUser) {
    const content = file?.buffer;
    const contentType = content && imageContentType(content);
    if (!content || !contentType || contentType !== file.mimetype) {
      throw new BadRequestException("Chọn ảnh JPEG, PNG hoặc WebP hợp lệ.");
    }
    const bytes = Uint8Array.from(content);
    const avatar = await this.prisma.userAvatar.upsert({
      where: { userId: user.userId },
      create: { userId: user.userId, contentType, content: bytes },
      update: { contentType, content: bytes },
      select: { updatedAt: true },
    });
    return { avatarVersion: avatar.updatedAt.toISOString() };
  }
}

function imageContentType(content: Buffer) {
  if (content.length < 16) return undefined;
  if (content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
      content.toString('ascii', 12, 16) === 'IHDR') return 'image/png';
  if (content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff &&
      content[content.length - 2] === 0xff && content[content.length - 1] === 0xd9) return 'image/jpeg';
  if (content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP' &&
      ['VP8 ', 'VP8L', 'VP8X'].includes(content.toString('ascii', 12, 16))) return 'image/webp';
}
