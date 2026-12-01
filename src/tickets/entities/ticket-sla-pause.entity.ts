import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { SlaPauseReason } from '../enums/sla-pause-reason';
import { Ticket } from './ticket.entity';

@Entity('ticket_sla_pause')
@Index('IDX_ticket_sla_pause_ticket_started', ['ticketId', 'startedAt'])
@Index('UQ_ticket_sla_pause_open', ['ticketId'], { unique: true, where: '"endedAt" IS NULL' })
@Check('CHK_ticket_sla_pause_interval', '"endedAt" IS NULL OR "endedAt" >= "startedAt"')
export class TicketSlaPause {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  ticketId: string;

  @ManyToOne(() => Ticket, (ticket) => ticket.slaPauses, { nullable: false })
  @JoinColumn({ name: 'ticketId' })
  ticket: Ticket;

  @Column({ type: 'enum', enum: SlaPauseReason, enumName: 'sla_pause_reason' })
  reason: SlaPauseReason;

  @Column({ type: 'timestamptz' })
  startedAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  endedAt: Date | null;
}
