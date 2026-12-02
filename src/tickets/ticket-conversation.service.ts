import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EntityManager, FindOptionsWhere } from 'typeorm';
import { Action } from 'src/casl/enums/casl-action';
import { PageQueryDto } from 'src/common/dto/page-query.dto';
import { PagedResponseDto } from 'src/common/dto/paged-response.dto';
import { HelpdeskAccessService } from 'src/common/helpdesk-access.service';
import { User } from 'src/users/entity/user.entity';
import { FileStorageService } from 'src/upload/file-storage.service';
import { UploadedFile } from 'src/upload/uploaded-file.interface';
import { TicketComment } from './entities/ticket-comment.entity';
import { TicketAttachment } from './entities/ticket-attachment.entity';
import { TicketHistory } from './entities/ticket-history.entity';
import { TicketSlaPause } from './entities/ticket-sla-pause.entity';
import { Ticket } from './entities/ticket.entity';
import { TicketStatus } from './enums/ticket-status';
import { TicketPendingReason } from './enums/ticket-pending-reason';
import { TicketsService } from './tickets.service';
import { TicketWorkflowService } from './ticket-workflow.service';
import { CreateTicketCommentDto } from './dto/ticket-conversation.dto';
import { HistoryQueryDto } from './dto/ticket.dto';

@Injectable()
export class TicketConversationService {
  private readonly logger = new Logger(TicketConversationService.name);

  constructor(
    private readonly tickets: TicketsService,
    private readonly access: HelpdeskAccessService,
    private readonly workflow: TicketWorkflowService,
    private readonly storage: FileStorageService,
  ) {}

  comments(id: string, query: PageQueryDto, user: User) {
    return this.tickets.withTicket(
      id,
      user,
      async (manager, ticket) => {
        const internal = await this.canReadInternal(manager, user, ticket);
        const [items, total] = await manager.findAndCount(TicketComment, {
          where: { ticketId: id, ...(!internal ? { isInternal: false } : {}) },
          order: { createdAt: 'ASC', id: 'ASC' },
          skip: query.skip,
          take: query.pageSize,
        });
        return new PagedResponseDto(
          items.map((comment) => this.commentResponse(comment)),
          query.page,
          query.pageSize,
          total,
        );
      },
      false,
    );
  }

  addComment(id: string, dto: CreateTicketCommentDto, user: User) {
    this.access.require(user, Action.Update, 'ticket');
    return this.tickets.withTicket(id, user, async (manager, ticket) => {
      this.tickets.requireMutable(ticket);
      if (dto.isInternal) {
        this.access.require(user, Action.Create, 'ticket_internal');
        await this.access.requireSupport(manager, user, ticket);
      }
      const comment = await manager.save(
        TicketComment,
        manager.create(TicketComment, {
          ticketId: id,
          authorId: user.id,
          content: dto.content,
          isInternal: dto.isInternal ?? false,
        }),
      );
      if (
        !comment.isInternal &&
        user.id === ticket.requesterId &&
        ticket.status === TicketStatus.PENDING &&
        ticket.pendingReason === TicketPendingReason.AWAITING_REQUESTER
      ) {
        await this.workflow.resumeInTransaction(manager, ticket, user.id);
      }
      return this.commentResponse(comment);
    });
  }

  history(id: string, query: HistoryQueryDto, user: User) {
    return this.tickets.withTicket(
      id,
      user,
      async (manager, ticket) => {
        const internal = await this.canReadInternal(manager, user, ticket);
        const where: FindOptionsWhere<TicketHistory> = { ticketId: id, ...(!internal ? { isInternal: false } : {}) };
        if (query.eventType) where.eventType = query.eventType;
        const [items, total] = await manager.findAndCount(TicketHistory, {
          where,
          order: { createdAt: 'ASC', id: 'ASC' },
          skip: query.skip,
          take: query.pageSize,
        });
        return new PagedResponseDto(items, query.page, query.pageSize, total);
      },
      false,
    );
  }

  pauses(id: string, query: PageQueryDto, user: User) {
    return this.tickets.withTicket(
      id,
      user,
      async (manager) => {
        const [items, total] = await manager.findAndCount(TicketSlaPause, {
          where: { ticketId: id },
          order: { startedAt: 'ASC', id: 'ASC' },
          skip: query.skip,
          take: query.pageSize,
        });
        return new PagedResponseDto(items, query.page, query.pageSize, total);
      },
      false,
    );
  }

  attachments(id: string, query: PageQueryDto, user: User) {
    return this.tickets.withTicket(
      id,
      user,
      async (manager, ticket) => {
        const internal = await this.canReadInternal(manager, user, ticket);
        const builder = manager
          .getRepository(TicketAttachment)
          .createQueryBuilder('attachment')
          .leftJoin('attachment.comment', 'comment')
          .where('attachment.ticketId = :id', { id })
          .andWhere('(attachment.commentId IS NULL OR comment.id IS NOT NULL)');
        if (!internal) builder.andWhere('(attachment.commentId IS NULL OR comment.isInternal = false)');
        const [items, total] = await builder
          .orderBy('attachment.createdAt', 'ASC')
          .addOrderBy('attachment.id', 'ASC')
          .skip(query.skip)
          .take(query.pageSize)
          .getManyAndCount();
        return new PagedResponseDto(
          items.map((attachment) => this.attachmentResponse(attachment)),
          query.page,
          query.pageSize,
          total,
        );
      },
      false,
    );
  }

  async upload(id: string, commentId: string | undefined, file: UploadedFile | undefined, user: User) {
    this.access.require(user, Action.Update, 'ticket');
    if (!file) throw new BadRequestException('File is required');
    if (file.originalname.length > 255 || file.mimetype.length > 150) throw new BadRequestException('File metadata is too long');
    let storageName: string | undefined;
    try {
      return await this.tickets.withTicket(id, user, async (manager, ticket) => {
        this.tickets.requireMutable(ticket);
        if (commentId) await this.requireComment(manager, ticket, commentId, user);
        const stored = await this.storage.save(file);
        storageName = stored.storageName;
        const attachment = await manager.save(
          TicketAttachment,
          manager.create(TicketAttachment, {
            ticketId: id,
            commentId: commentId ?? null,
            uploadedById: user.id,
            originalName: stored.originalName,
            storageKey: stored.storageName,
            mimeType: stored.mimeType,
            extension: stored.extension,
            size: String(stored.size),
          }),
        );
        return this.attachmentResponse(attachment);
      });
    } catch (error) {
      if (storageName) {
        try {
          await this.storage.remove(storageName);
        } catch {
          this.logger.error('Could not remove an attachment after transaction rollback');
        }
      }
      throw error;
    }
  }

  download(id: string, attachmentId: string, user: User) {
    return this.tickets.withTicket(
      id,
      user,
      async (manager, ticket) => {
        const attachment = await manager.findOneBy(TicketAttachment, { id: attachmentId, ticketId: id });
        if (!attachment) throw new NotFoundException('Attachment not found');
        if (attachment.commentId) await this.requireComment(manager, ticket, attachment.commentId, user);
        try {
          return { content: await this.storage.read(attachment.storageKey), originalName: attachment.originalName };
        } catch (error) {
          if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
            throw new NotFoundException('Attachment file not found');
          throw error;
        }
      },
      false,
    );
  }

  private async requireComment(manager: EntityManager, ticket: Ticket, id: string, user: User) {
    const comment = await manager.findOneBy(TicketComment, { id, ticketId: ticket.id });
    if (!comment) throw new NotFoundException('Comment not found in this ticket');
    if (comment.isInternal && !(await this.canReadInternal(manager, user, ticket)))
      throw new ForbiddenException('Internal comment requires support access');
    return comment;
  }

  private async canReadInternal(manager: EntityManager, user: User, ticket: Ticket) {
    return this.access.can(user, Action.Read, 'ticket_internal') && (await this.access.isSupport(manager, user, ticket));
  }

  private commentResponse(comment: TicketComment) {
    return {
      id: comment.id,
      ticketId: comment.ticketId,
      authorId: comment.authorId,
      content: comment.content,
      isInternal: comment.isInternal,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    };
  }

  private attachmentResponse(attachment: TicketAttachment) {
    return {
      id: attachment.id,
      ticketId: attachment.ticketId,
      commentId: attachment.commentId,
      uploadedById: attachment.uploadedById,
      originalName: attachment.originalName,
      mimeType: attachment.mimeType,
      extension: attachment.extension,
      size: attachment.size,
      createdAt: attachment.createdAt,
      updatedAt: attachment.updatedAt,
      deletedAt: attachment.deletedAt,
    };
  }
}
