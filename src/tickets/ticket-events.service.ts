import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { TicketHistory } from './entities/ticket-history.entity';
import { Ticket } from './entities/ticket.entity';
import { TicketEventType } from './enums/ticket-event-type';
import { TicketStatus } from './enums/ticket-status';

@Injectable()
export class TicketEventsService {
  async record(
    manager: EntityManager,
    ticket: Ticket,
    actorId: string | null,
    eventType: TicketEventType,
    oldValue: Record<string, unknown> | null = null,
    newValue: Record<string, unknown> | null = null,
    reason: string | null = null,
    isInternal = true,
  ) {
    await manager.save(
      TicketHistory,
      manager.create(TicketHistory, { ticketId: ticket.id, actorId, eventType, oldValue, newValue, reason, isInternal }),
    );
  }

  async status(manager: EntityManager, ticket: Ticket, actorId: string | null, status: TicketStatus) {
    if (ticket.status === status) return;
    const previous = ticket.status;
    ticket.status = status;
    await this.record(manager, ticket, actorId, TicketEventType.STATUS_CHANGED, { status: previous }, { status }, null, false);
  }
}
