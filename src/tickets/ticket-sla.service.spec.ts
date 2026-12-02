import { slaIndicators } from './ticket-sla.service';
import { Ticket } from './entities/ticket.entity';
import { TicketSlaPause } from './entities/ticket-sla-pause.entity';
import { TicketStatus } from './enums/ticket-status';

describe('SLA indicators', () => {
  const due = new Date('2026-12-01T17:00:00Z');
  const now = new Date('2026-12-01T20:00:00Z');
  const ticket = { slaPolicyId: 'policy', slaDueAt: due, status: TicketStatus.IN_PROGRESS } as Ticket;

  it('preserves lateness when a pause starts after the target', () => {
    expect(slaIndicators(ticket, { startedAt: new Date('2026-12-01T18:00:00Z') } as TicketSlaPause, now)).toEqual({
      isSlaPaused: true,
      isOverdue: true,
    });
  });

  it('freezes the indicator at pause start rather than the current time', () => {
    expect(slaIndicators(ticket, { startedAt: new Date('2026-12-01T16:00:00Z') } as TicketSlaPause, now)).toEqual({
      isSlaPaused: true,
      isOverdue: false,
    });
    expect(slaIndicators(ticket, null, now).isOverdue).toBe(true);
  });

  it.each([TicketStatus.RESOLVED, TicketStatus.CLOSED])('uses resolution time for %s', (status) => {
    expect(slaIndicators({ ...ticket, status, resolvedAt: new Date('2026-12-01T16:00:00Z') }, null, now).isOverdue).toBe(false);
    expect(slaIndicators({ ...ticket, status, resolvedAt: new Date('2026-12-01T18:00:00Z') }, null, now).isOverdue).toBe(true);
  });

  it('never marks cancelled tickets or tickets without SLA overdue', () => {
    expect(slaIndicators({ ...ticket, status: TicketStatus.CANCELLED }, null, now).isOverdue).toBe(false);
    expect(slaIndicators({ ...ticket, slaPolicyId: null, slaDueAt: null }, null, now)).toEqual({ isSlaPaused: false, isOverdue: false });
  });
});
