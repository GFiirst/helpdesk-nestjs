import { TicketClosureService } from './ticket-closure.service';
import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EntityManager } from 'typeorm';
import { CurrentUserService } from 'src/auth/current-user/current-user.service';
import { TicketVisibilityService } from './ticket-visibility.service';
import { Ticket } from './entities/ticket.entity';
import { TicketComment } from './entities/ticket-comment.entity';
import { TicketStatus } from './enums/ticket-status';
import { TicketPendingReason } from './enums/ticket-pending-reason';
import { TicketEventType } from './enums/ticket-event-type';
import { SlaPauseReason } from './enums/sla-pause-reason';
import { WaitTicketDto } from './dto/wait-ticket.dto';
import { TicketsService } from './tickets.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketSlaService } from './ticket-sla.service';

@Injectable()
export class TicketWorkflowService {
  constructor(
    private readonly ticketsService: TicketsService,
    private readonly currentUserService: CurrentUserService,
    private readonly ticketVisibilityService: TicketVisibilityService,
    private readonly ticketEventsService: TicketEventsService,
    private readonly ticketSlaService: TicketSlaService,
    private readonly configService: ConfigService,
    private readonly ticketClosureService: TicketClosureService,
  ) {}

  start(id: string) {
    return this.ticketsService.withTicket(id, async (manager, ticket) => {
      this.ticketVisibilityService.requireSupport(ticket);
      this.requireStatus(ticket, [TicketStatus.OPEN]);
      await this.ticketsService.requireAssignment(manager, ticket);
      await this.ticketEventsService.status(manager, ticket, this.currentUserService.userId, TicketStatus.IN_PROGRESS);
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  wait(id: string, waitTicketDto: WaitTicketDto) {
    return this.ticketsService.withTicket(id, async (manager, ticket) => {
      this.ticketVisibilityService.requireSupport(ticket);
      this.requireStatus(ticket, [TicketStatus.IN_PROGRESS, TicketStatus.PENDING]);
      if (ticket.pendingReason === waitTicketDto.pendingReason) return this.ticketsService.response(manager, ticket);
      const now = new Date();
      await this.ticketSlaService.close(manager, ticket, this.currentUserService.userId, now, true);
      const oldReason = ticket.pendingReason;
      await this.ticketEventsService.status(manager, ticket, this.currentUserService.userId, TicketStatus.PENDING);
      ticket.pendingReason = waitTicketDto.pendingReason;
      await this.ticketEventsService.record(
        manager,
        ticket,
        this.currentUserService.userId,
        TicketEventType.STATUS_CHANGED,
        { pendingReason: oldReason },
        { pendingReason: ticket.pendingReason },
        waitTicketDto.reason,
      );
      if (waitTicketDto.pendingReason === TicketPendingReason.AWAITING_REQUESTER) {
        await this.ticketSlaService.open(manager, ticket, this.currentUserService.userId, SlaPauseReason.AWAITING_REQUESTER, now);
      }
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  resume(id: string) {
    return this.ticketsService.withTicket(id, async (manager, ticket) => {
      this.ticketVisibilityService.requireSupport(ticket);
      this.requireStatus(ticket, [TicketStatus.PENDING]);
      await this.resumeInTransaction(manager, ticket, this.currentUserService.userId);
      return this.ticketsService.response(manager, ticket);
    });
  }

  async resumeInTransaction(manager: EntityManager, ticket: Ticket, actorId: string) {
    await this.ticketsService.requireAssignment(manager, ticket);
    await this.ticketSlaService.close(manager, ticket, actorId, new Date(), true);
    ticket.pendingReason = null;
    await this.ticketEventsService.status(manager, ticket, actorId, TicketStatus.IN_PROGRESS);
    await manager.save(ticket);
  }

  resolve(id: string, resolution: string) {
    return this.ticketsService.withTicket(id, async (manager, ticket) => {
      this.ticketVisibilityService.requireSupport(ticket);
      this.requireStatus(ticket, [TicketStatus.IN_PROGRESS, TicketStatus.PENDING]);
      const now = new Date();
      await this.ticketSlaService.close(manager, ticket, this.currentUserService.userId, now, true);
      ticket.pendingReason = null;
      ticket.resolution = resolution;
      ticket.resolvedAt = now;
      const hours = this.configService.get<number>('TICKET_AUTO_CLOSE_HOURS', 0);
      ticket.autoCloseAt = hours > 0 ? new Date(now.getTime() + hours * 3600000) : null;
      await this.ticketEventsService.status(manager, ticket, this.currentUserService.userId, TicketStatus.RESOLVED);
      await manager.save(
        TicketComment,
        manager.create(TicketComment, {
          ticketId: ticket.id,
          authorId: this.currentUserService.userId,
          content: resolution,
          isInternal: false,
        }),
      );
      await this.ticketEventsService.record(
        manager,
        ticket,
        this.currentUserService.userId,
        TicketEventType.RESOLVED,
        null,
        { resolution, resolvedAt: now, autoCloseAt: ticket.autoCloseAt },
        null,
        false,
      );
      await this.ticketSlaService.open(manager, ticket, this.currentUserService.userId, SlaPauseReason.AWAITING_CLOSURE, now);
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  reopen(id: string, reason: string) {
    return this.ticketsService.withTicket(id, async (manager, ticket) => {
      if (ticket.requesterId !== this.currentUserService.userId) this.ticketVisibilityService.requireSupport(ticket);
      this.requireStatus(ticket, [TicketStatus.RESOLVED]);
      await this.ticketsService.requireAssignment(manager, ticket);
      await this.ticketSlaService.close(manager, ticket, this.currentUserService.userId, new Date(), true);
      await this.ticketEventsService.record(
        manager,
        ticket,
        this.currentUserService.userId,
        TicketEventType.REOPENED,
        { resolution: ticket.resolution, resolvedAt: ticket.resolvedAt, autoCloseAt: ticket.autoCloseAt },
        null,
        reason,
        false,
      );
      ticket.resolution = null;
      ticket.resolvedAt = null;
      ticket.autoCloseAt = null;
      await this.ticketEventsService.status(manager, ticket, this.currentUserService.userId, TicketStatus.IN_PROGRESS);
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  close(id: string) {
    return this.ticketsService.withTicket(id, async (manager, ticket) => {
      if (ticket.requesterId !== this.currentUserService.userId)
        throw new ForbiddenException('Only the requester can confirm the solution');
      this.requireStatus(ticket, [TicketStatus.RESOLVED]);
      await this.ticketClosureService.close(manager, ticket, this.currentUserService.userId, new Date());
      return this.ticketsService.response(manager, ticket);
    });
  }

  cancel(id: string, reason: string) {
    return this.ticketsService.withTicket(id, async (manager, ticket) => {
      if (ticket.requesterId !== this.currentUserService.userId) this.ticketVisibilityService.requireSupport(ticket);
      this.requireStatus(ticket, [TicketStatus.OPEN, TicketStatus.IN_PROGRESS, TicketStatus.PENDING]);
      const now = new Date();
      await this.ticketSlaService.close(manager, ticket, this.currentUserService.userId, now, false);
      ticket.pendingReason = null;
      ticket.cancellationReason = reason;
      ticket.cancelledAt = now;
      await this.ticketEventsService.status(manager, ticket, this.currentUserService.userId, TicketStatus.CANCELLED);
      await this.ticketEventsService.record(
        manager,
        ticket,
        this.currentUserService.userId,
        TicketEventType.CANCELLED,
        null,
        { cancelledAt: now },
        reason,
        false,
      );
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  private requireStatus(ticket: Ticket, allowed: TicketStatus[]) {
    if (!allowed.includes(ticket.status)) throw new ConflictException(`Operation is not allowed in ${ticket.status}`);
  }
}
