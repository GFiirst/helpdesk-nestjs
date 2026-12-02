import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, LessThanOrEqual } from 'typeorm';
import { Action } from 'src/casl/enums/casl-action';
import { HelpdeskAccessService } from 'src/common/helpdesk-access.service';
import { User } from 'src/users/entity/user.entity';
import { Ticket } from './entities/ticket.entity';
import { TicketComment } from './entities/ticket-comment.entity';
import { TicketStatus } from './enums/ticket-status';
import { TicketPendingReason } from './enums/ticket-pending-reason';
import { TicketEventType } from './enums/ticket-event-type';
import { SlaPauseReason } from './enums/sla-pause-reason';
import { WaitTicketDto } from './dto/ticket.dto';
import { TicketsService } from './tickets.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketSlaService } from './ticket-sla.service';

@Injectable()
export class TicketWorkflowService {
  constructor(
    private readonly tickets: TicketsService,
    private readonly access: HelpdeskAccessService,
    private readonly events: TicketEventsService,
    private readonly sla: TicketSlaService,
    private readonly config: ConfigService,
    private readonly source: DataSource,
  ) {}

  start(id: string, user: User) {
    return this.tickets.withTicket(id, user, async (manager, ticket) => {
      await this.access.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.OPEN]);
      await this.tickets.requireAssignment(manager, ticket);
      await this.events.status(manager, ticket, user.id, TicketStatus.IN_PROGRESS);
      await manager.save(ticket);
      return this.tickets.response(manager, ticket);
    });
  }

  wait(id: string, dto: WaitTicketDto, user: User) {
    return this.tickets.withTicket(id, user, async (manager, ticket) => {
      await this.access.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.IN_PROGRESS, TicketStatus.PENDING]);
      if (ticket.pendingReason === dto.pendingReason) return this.tickets.response(manager, ticket);
      const now = new Date();
      await this.sla.close(manager, ticket, user.id, now, true);
      const oldReason = ticket.pendingReason;
      await this.events.status(manager, ticket, user.id, TicketStatus.PENDING);
      ticket.pendingReason = dto.pendingReason;
      await this.events.record(
        manager,
        ticket,
        user.id,
        TicketEventType.STATUS_CHANGED,
        { pendingReason: oldReason },
        { pendingReason: ticket.pendingReason },
        dto.reason,
      );
      if (dto.pendingReason === TicketPendingReason.AWAITING_REQUESTER) {
        await this.sla.open(manager, ticket, user.id, SlaPauseReason.AWAITING_REQUESTER, now);
      }
      await manager.save(ticket);
      return this.tickets.response(manager, ticket);
    });
  }

  resume(id: string, user: User) {
    return this.tickets.withTicket(id, user, async (manager, ticket) => {
      await this.access.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.PENDING]);
      await this.resumeInTransaction(manager, ticket, user.id);
      return this.tickets.response(manager, ticket);
    });
  }

  async resumeInTransaction(manager: EntityManager, ticket: Ticket, actorId: string) {
    await this.tickets.requireAssignment(manager, ticket);
    await this.sla.close(manager, ticket, actorId, new Date(), true);
    ticket.pendingReason = null;
    await this.events.status(manager, ticket, actorId, TicketStatus.IN_PROGRESS);
    await manager.save(ticket);
  }

  resolve(id: string, resolution: string, user: User) {
    return this.tickets.withTicket(id, user, async (manager, ticket) => {
      await this.access.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.IN_PROGRESS, TicketStatus.PENDING]);
      const now = new Date();
      await this.sla.close(manager, ticket, user.id, now, true);
      ticket.pendingReason = null;
      ticket.resolution = resolution;
      ticket.resolvedAt = now;
      const hours = this.config.get<number>('TICKET_AUTO_CLOSE_HOURS', 0);
      ticket.autoCloseAt = hours > 0 ? new Date(now.getTime() + hours * 3600000) : null;
      await this.events.status(manager, ticket, user.id, TicketStatus.RESOLVED);
      await manager.save(
        TicketComment,
        manager.create(TicketComment, { ticketId: ticket.id, authorId: user.id, content: resolution, isInternal: false }),
      );
      await this.events.record(
        manager,
        ticket,
        user.id,
        TicketEventType.RESOLVED,
        null,
        { resolution, resolvedAt: now, autoCloseAt: ticket.autoCloseAt },
        null,
        false,
      );
      await this.sla.open(manager, ticket, user.id, SlaPauseReason.AWAITING_CLOSURE, now);
      await manager.save(ticket);
      return this.tickets.response(manager, ticket);
    });
  }

  reopen(id: string, reason: string, user: User) {
    this.access.require(user, Action.Update, 'ticket');
    return this.tickets.withTicket(id, user, async (manager, ticket) => {
      if (ticket.requesterId !== user.id) await this.access.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.RESOLVED]);
      await this.tickets.requireAssignment(manager, ticket);
      await this.sla.close(manager, ticket, user.id, new Date(), true);
      await this.events.record(
        manager,
        ticket,
        user.id,
        TicketEventType.REOPENED,
        { resolution: ticket.resolution, resolvedAt: ticket.resolvedAt, autoCloseAt: ticket.autoCloseAt },
        null,
        reason,
        false,
      );
      ticket.resolution = null;
      ticket.resolvedAt = null;
      ticket.autoCloseAt = null;
      await this.events.status(manager, ticket, user.id, TicketStatus.IN_PROGRESS);
      await manager.save(ticket);
      return this.tickets.response(manager, ticket);
    });
  }

  close(id: string, user: User) {
    this.access.require(user, Action.Update, 'ticket');
    return this.tickets.withTicket(id, user, async (manager, ticket) => {
      if (ticket.requesterId !== user.id) throw new ForbiddenException('Only the requester can confirm the solution');
      this.requireStatus(ticket, [TicketStatus.RESOLVED]);
      await this.closeInTransaction(manager, ticket, user.id, new Date());
      return this.tickets.response(manager, ticket);
    });
  }

  cancel(id: string, reason: string, user: User) {
    this.access.require(user, Action.Update, 'ticket');
    return this.tickets.withTicket(id, user, async (manager, ticket) => {
      if (ticket.requesterId !== user.id) await this.access.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.OPEN, TicketStatus.IN_PROGRESS, TicketStatus.PENDING]);
      const now = new Date();
      await this.sla.close(manager, ticket, user.id, now, false);
      ticket.pendingReason = null;
      ticket.cancellationReason = reason;
      ticket.cancelledAt = now;
      await this.events.status(manager, ticket, user.id, TicketStatus.CANCELLED);
      await this.events.record(manager, ticket, user.id, TicketEventType.CANCELLED, null, { cancelledAt: now }, reason, false);
      await manager.save(ticket);
      return this.tickets.response(manager, ticket);
    });
  }

  async autoClose(): Promise<void> {
    const now = new Date();
    const due = await this.source.getRepository(Ticket).find({
      where: { status: TicketStatus.RESOLVED, autoCloseAt: LessThanOrEqual(now) },
      select: { id: true },
      order: { autoCloseAt: 'ASC' },
      take: 100,
    });
    for (const { id } of due) {
      await this.source.transaction(async (manager) => {
        const ticket = await manager.findOne(Ticket, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (ticket?.status === TicketStatus.RESOLVED && ticket.autoCloseAt && ticket.autoCloseAt <= now) {
          await this.closeInTransaction(manager, ticket, null, now);
        }
      });
    }
  }

  private async closeInTransaction(manager: EntityManager, ticket: Ticket, actorId: string | null, now: Date) {
    await this.sla.close(manager, ticket, actorId, now, false);
    ticket.closedAt = now;
    await this.events.status(manager, ticket, actorId, TicketStatus.CLOSED);
    await this.events.record(manager, ticket, actorId, TicketEventType.CLOSED, null, { closedAt: now }, null, false);
    await manager.save(ticket);
  }

  private requireStatus(ticket: Ticket, allowed: TicketStatus[]) {
    if (!allowed.includes(ticket.status)) throw new ConflictException(`Operation is not allowed in ${ticket.status}`);
  }
}
