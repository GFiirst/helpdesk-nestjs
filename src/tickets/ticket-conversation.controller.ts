import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import { PageQueryDto } from 'src/common/dto/page-query.dto';
import { User } from 'src/users/entity/user.entity';
import type { UploadedFile as FilePayload } from 'src/upload/uploaded-file.interface';
import { TicketConversationService } from './ticket-conversation.service';
import { CreateTicketCommentDto, UploadTicketAttachmentDto } from './dto/ticket-conversation.dto';
import { HistoryQueryDto } from './dto/ticket.dto';

@ApiTags('Ticket conversation')
@ApiCookieAuth()
@Controller('tickets/:ticketId')
export class TicketConversationController {
  constructor(private readonly conversation: TicketConversationService) {}

  @Get('comments')
  comments(@Param('ticketId', ParseUUIDPipe) id: string, @Query() query: PageQueryDto, @CurrentUser() user: User) {
    return this.conversation.comments(id, query, user);
  }

  @Post('comments')
  comment(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: CreateTicketCommentDto, @CurrentUser() user: User) {
    return this.conversation.addComment(id, dto, user);
  }

  @Get('history')
  history(@Param('ticketId', ParseUUIDPipe) id: string, @Query() query: HistoryQueryDto, @CurrentUser() user: User) {
    return this.conversation.history(id, query, user);
  }

  @Get('sla-pauses')
  pauses(@Param('ticketId', ParseUUIDPipe) id: string, @Query() query: PageQueryDto, @CurrentUser() user: User) {
    return this.conversation.pauses(id, query, user);
  }

  @Get('attachments')
  attachments(@Param('ticketId', ParseUUIDPipe) id: string, @Query() query: PageQueryDto, @CurrentUser() user: User) {
    return this.conversation.attachments(id, query, user);
  }

  @Post('attachments')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' }, commentId: { type: 'string', format: 'uuid' } },
    },
  })
  upload(
    @Param('ticketId', ParseUUIDPipe) id: string,
    @Body() dto: UploadTicketAttachmentDto,
    @UploadedFile() file: FilePayload | undefined,
    @CurrentUser() user: User,
  ) {
    return this.conversation.upload(id, dto.commentId, file, user);
  }

  @Get('attachments/:attachmentId/download')
  async download(
    @Param('ticketId', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) response: Response,
  ) {
    const file = await this.conversation.download(id, attachmentId, user);
    // Control characters cannot be included in HTTP header values.
    // eslint-disable-next-line no-control-regex
    const name = file.originalName.replace(/[\\/\x00-\x1f\x7f]/g, '_');
    const fallback = name.replace(/[^\x20-\x7e]|[";]/g, '_') || 'attachment';
    const encoded = encodeURIComponent(name).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(file.content, {
      type: 'application/octet-stream',
      length: file.content.length,
      disposition: `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`,
    });
  }
}
