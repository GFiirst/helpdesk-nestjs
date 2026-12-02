import { Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Ticket } from './entities/ticket.entity';
import { TicketStatus } from './enums/ticket-status';
import { TicketEventType } from './enums/ticket-event-type';
import { TicketEventsService } from './ticket-events.service';
import { TicketSlaService } from './ticket-sla.service';

@Injectable()
export class TicketClosureService {
  constructor(
    private readonly ticketEventsService: TicketEventsService,
    private readonly ticketSlaService: TicketSlaService,
  ) {}

  async close(manager: EntityManager, ticket: Ticket, actorId: string | null, now: Date) {
    await this.ticketSlaService.close(manager, ticket, actorId, now, false);
    ticket.closedAt = now;
    await this.ticketEventsService.status(manager, ticket, actorId, TicketStatus.CLOSED);
    await this.ticketEventsService.record(manager, ticket, actorId, TicketEventType.CLOSED, null, { closedAt: now }, null, false);
    await manager.save(ticket);
  }
}
