import { InjectRepository } from '@nestjs/typeorm';
import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, LessThanOrEqual, Repository } from 'typeorm';
import { TicketAccessService } from 'src/tickets/ticket-access.service';
import { User } from 'src/users/entity/user.entity';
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
    @InjectRepository(Ticket)
    private readonly ticketsRepository: Repository<Ticket>,
    private readonly ticketsService: TicketsService,
    private readonly ticketAccessService: TicketAccessService,
    private readonly ticketEventsService: TicketEventsService,
    private readonly ticketSlaService: TicketSlaService,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {}

  start(id: string, user: User) {
    return this.ticketsService.withTicket(id, user, async (manager, ticket) => {
      await this.ticketAccessService.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.OPEN]);
      await this.ticketsService.requireAssignment(manager, ticket);
      await this.ticketEventsService.status(manager, ticket, user.id, TicketStatus.IN_PROGRESS);
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  wait(id: string, waitTicketDto: WaitTicketDto, user: User) {
    return this.ticketsService.withTicket(id, user, async (manager, ticket) => {
      await this.ticketAccessService.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.IN_PROGRESS, TicketStatus.PENDING]);
      if (ticket.pendingReason === waitTicketDto.pendingReason) return this.ticketsService.response(manager, ticket);
      const now = new Date();
      await this.ticketSlaService.close(manager, ticket, user.id, now, true);
      const oldReason = ticket.pendingReason;
      await this.ticketEventsService.status(manager, ticket, user.id, TicketStatus.PENDING);
      ticket.pendingReason = waitTicketDto.pendingReason;
      await this.ticketEventsService.record(
        manager,
        ticket,
        user.id,
        TicketEventType.STATUS_CHANGED,
        { pendingReason: oldReason },
        { pendingReason: ticket.pendingReason },
        waitTicketDto.reason,
      );
      if (waitTicketDto.pendingReason === TicketPendingReason.AWAITING_REQUESTER) {
        await this.ticketSlaService.open(manager, ticket, user.id, SlaPauseReason.AWAITING_REQUESTER, now);
      }
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  resume(id: string, user: User) {
    return this.ticketsService.withTicket(id, user, async (manager, ticket) => {
      await this.ticketAccessService.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.PENDING]);
      await this.resumeInTransaction(manager, ticket, user.id);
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

  resolve(id: string, resolution: string, user: User) {
    return this.ticketsService.withTicket(id, user, async (manager, ticket) => {
      await this.ticketAccessService.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.IN_PROGRESS, TicketStatus.PENDING]);
      const now = new Date();
      await this.ticketSlaService.close(manager, ticket, user.id, now, true);
      ticket.pendingReason = null;
      ticket.resolution = resolution;
      ticket.resolvedAt = now;
      const hours = this.configService.get<number>('TICKET_AUTO_CLOSE_HOURS', 0);
      ticket.autoCloseAt = hours > 0 ? new Date(now.getTime() + hours * 3600000) : null;
      await this.ticketEventsService.status(manager, ticket, user.id, TicketStatus.RESOLVED);
      await manager.save(
        TicketComment,
        manager.create(TicketComment, { ticketId: ticket.id, authorId: user.id, content: resolution, isInternal: false }),
      );
      await this.ticketEventsService.record(
        manager,
        ticket,
        user.id,
        TicketEventType.RESOLVED,
        null,
        { resolution, resolvedAt: now, autoCloseAt: ticket.autoCloseAt },
        null,
        false,
      );
      await this.ticketSlaService.open(manager, ticket, user.id, SlaPauseReason.AWAITING_CLOSURE, now);
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  reopen(id: string, reason: string, user: User) {
    return this.ticketsService.withTicket(id, user, async (manager, ticket) => {
      if (ticket.requesterId !== user.id) await this.ticketAccessService.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.RESOLVED]);
      await this.ticketsService.requireAssignment(manager, ticket);
      await this.ticketSlaService.close(manager, ticket, user.id, new Date(), true);
      await this.ticketEventsService.record(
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
      await this.ticketEventsService.status(manager, ticket, user.id, TicketStatus.IN_PROGRESS);
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  close(id: string, user: User) {
    return this.ticketsService.withTicket(id, user, async (manager, ticket) => {
      if (ticket.requesterId !== user.id) throw new ForbiddenException('Only the requester can confirm the solution');
      this.requireStatus(ticket, [TicketStatus.RESOLVED]);
      await this.closeInTransaction(manager, ticket, user.id, new Date());
      return this.ticketsService.response(manager, ticket);
    });
  }

  cancel(id: string, reason: string, user: User) {
    return this.ticketsService.withTicket(id, user, async (manager, ticket) => {
      if (ticket.requesterId !== user.id) await this.ticketAccessService.requireSupport(manager, user, ticket);
      this.requireStatus(ticket, [TicketStatus.OPEN, TicketStatus.IN_PROGRESS, TicketStatus.PENDING]);
      const now = new Date();
      await this.ticketSlaService.close(manager, ticket, user.id, now, false);
      ticket.pendingReason = null;
      ticket.cancellationReason = reason;
      ticket.cancelledAt = now;
      await this.ticketEventsService.status(manager, ticket, user.id, TicketStatus.CANCELLED);
      await this.ticketEventsService.record(manager, ticket, user.id, TicketEventType.CANCELLED, null, { cancelledAt: now }, reason, false);
      await manager.save(ticket);
      return this.ticketsService.response(manager, ticket);
    });
  }

  async autoClose(): Promise<void> {
    const now = new Date();
    const due = await this.ticketsRepository.find({
      where: { status: TicketStatus.RESOLVED, autoCloseAt: LessThanOrEqual(now) },
      select: { id: true },
      order: { autoCloseAt: 'ASC' },
      take: 100,
    });
    for (const { id } of due) {
      await this.dataSource.transaction(async (manager) => {
        const ticket = await manager.findOne(Ticket, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (ticket?.status === TicketStatus.RESOLVED && ticket.autoCloseAt && ticket.autoCloseAt <= now) {
          await this.closeInTransaction(manager, ticket, null, now);
        }
      });
    }
  }

  private async closeInTransaction(manager: EntityManager, ticket: Ticket, actorId: string | null, now: Date) {
    await this.ticketSlaService.close(manager, ticket, actorId, now, false);
    ticket.closedAt = now;
    await this.ticketEventsService.status(manager, ticket, actorId, TicketStatus.CLOSED);
    await this.ticketEventsService.record(manager, ticket, actorId, TicketEventType.CLOSED, null, { closedAt: now }, null, false);
    await manager.save(ticket);
  }

  private requireStatus(ticket: Ticket, allowed: TicketStatus[]) {
    if (!allowed.includes(ticket.status)) throw new ConflictException(`Operation is not allowed in ${ticket.status}`);
  }
}
