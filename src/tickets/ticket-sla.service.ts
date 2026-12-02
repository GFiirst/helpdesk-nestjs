import { Injectable } from '@nestjs/common';
import { EntityManager, IsNull } from 'typeorm';
import { Ticket } from './entities/ticket.entity';
import { TicketSlaPause } from './entities/ticket-sla-pause.entity';
import { SlaPauseReason } from './enums/sla-pause-reason';
import { TicketEventType } from './enums/ticket-event-type';
import { TicketStatus } from './enums/ticket-status';
import { TicketEventsService } from './ticket-events.service';

@Injectable()
export class TicketSlaService {
  constructor(private readonly ticketEventsService: TicketEventsService) {}

  async open(manager: EntityManager, ticket: Ticket, actorId: string | null, reason: SlaPauseReason, now: Date) {
    if (!ticket.slaPolicyId) return;
    const existing = await manager.findOneBy(TicketSlaPause, { ticketId: ticket.id, endedAt: IsNull() });
    if (existing) return;
    await manager.save(TicketSlaPause, manager.create(TicketSlaPause, { ticketId: ticket.id, reason, startedAt: now, endedAt: null }));
    await this.ticketEventsService.record(manager, ticket, actorId, TicketEventType.SLA_PAUSED, null, { reason, startedAt: now });
  }

  async close(manager: EntityManager, ticket: Ticket, actorId: string | null, now: Date, compensate: boolean) {
    if (!ticket.slaPolicyId) return;
    const pause = await manager.findOneBy(TicketSlaPause, { ticketId: ticket.id, endedAt: IsNull() });
    if (!pause) return;
    const oldDueAt = ticket.slaDueAt;
    pause.endedAt = new Date(Math.max(now.getTime(), pause.startedAt.getTime()));
    if (compensate && ticket.slaDueAt) {
      ticket.slaDueAt = new Date(ticket.slaDueAt.getTime() + pause.endedAt.getTime() - pause.startedAt.getTime());
    }
    await manager.save(pause);
    await this.ticketEventsService.record(
      manager,
      ticket,
      actorId,
      TicketEventType.SLA_RESUMED,
      { slaDueAt: oldDueAt },
      { slaDueAt: ticket.slaDueAt, endedAt: pause.endedAt, compensated: compensate },
    );
  }
}

export function slaIndicators(ticket: Ticket, pause: TicketSlaPause | null, now = new Date()) {
  const isSlaPaused = Boolean(ticket.slaPolicyId && pause);
  if (!ticket.slaDueAt || ticket.status === TicketStatus.CANCELLED) return { isSlaPaused, isOverdue: false };
  const reference = [TicketStatus.RESOLVED, TicketStatus.CLOSED].includes(ticket.status) ? ticket.resolvedAt : (pause?.startedAt ?? now);
  return { isSlaPaused, isOverdue: Boolean(reference && reference.getTime() > ticket.slaDueAt.getTime()) };
}

// The same calculation runs in SQL before pagination, including paused tickets already overdue.
export const overdueExpression = `COALESCE(ticket."slaDueAt" IS NOT NULL AND ticket.status <> 'cancelled' AND
  (CASE WHEN ticket.status IN ('resolved', 'closed') THEN ticket."resolvedAt"
    ELSE COALESCE(pause."startedAt", :now) END) > ticket."slaDueAt", false)`;
