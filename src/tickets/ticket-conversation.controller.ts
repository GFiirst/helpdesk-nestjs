import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Req,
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
import { AuthenticatedRequest } from 'src/auth/interfaces/auth-request.interface';
import { PageQueryDto } from 'src/common/dto/page-query.dto';
import type { UploadedFile as FilePayload } from 'src/upload/uploaded-file.interface';
import { TicketConversationService } from './ticket-conversation.service';
import { CreateTicketCommentDto } from './dto/create-ticket-comment.dto';
import { UploadTicketAttachmentDto } from './dto/upload-ticket-attachment.dto';
import { HistoryQueryDto } from './dto/history-query.dto';

@ApiTags('Ticket conversation')
@ApiCookieAuth()
@Controller('tickets/:ticketId')
export class TicketConversationController {
  constructor(private readonly ticketConversationService: TicketConversationService) {}

  @Get('comments')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  comments(@Param('ticketId', ParseUUIDPipe) id: string, @Query() query: PageQueryDto, @Req() request: AuthenticatedRequest) {
    return this.ticketConversationService.comments(id, query, request.user);
  }

  @Post('comments')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @ApiBody({ type: CreateTicketCommentDto })
  comment(
    @Param('ticketId', ParseUUIDPipe) id: string,
    @Body() createTicketCommentDto: CreateTicketCommentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.ticketConversationService.addComment(id, createTicketCommentDto, request.user);
  }

  @Get('history')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  history(@Param('ticketId', ParseUUIDPipe) id: string, @Query() query: HistoryQueryDto, @Req() request: AuthenticatedRequest) {
    return this.ticketConversationService.history(id, query, request.user);
  }

  @Get('sla-pauses')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  pauses(@Param('ticketId', ParseUUIDPipe) id: string, @Query() query: PageQueryDto, @Req() request: AuthenticatedRequest) {
    return this.ticketConversationService.pauses(id, query, request.user);
  }

  @Get('attachments')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  attachments(@Param('ticketId', ParseUUIDPipe) id: string, @Query() query: PageQueryDto, @Req() request: AuthenticatedRequest) {
    return this.ticketConversationService.attachments(id, query, request.user);
  }

  @Post('attachments')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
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
    @Body() uploadTicketAttachmentDto: UploadTicketAttachmentDto,
    @UploadedFile() file: FilePayload | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.ticketConversationService.upload(id, uploadTicketAttachmentDto.commentId, file, request.user);
  }

  @Get('attachments/:attachmentId/download')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  async download(
    @Param('ticketId', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const file = await this.ticketConversationService.download(id, attachmentId, request.user);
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
