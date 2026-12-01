import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from 'src/users/entity/user.entity';
import { TicketEventType } from '../enums/ticket-event-type';
import { Ticket } from './ticket.entity';

@Entity('ticket_history')
@Index('IDX_ticket_history_ticket_created', ['ticketId', 'createdAt'])
export class TicketHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  ticketId: string;

  @ManyToOne(() => Ticket, (ticket) => ticket.history, { nullable: false })
  @JoinColumn({ name: 'ticketId' })
  ticket: Ticket;

  @Column({ type: 'uuid', nullable: true })
  actorId: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'actorId' })
  actor: User | null;

  @Column({ type: 'enum', enum: TicketEventType, enumName: 'ticket_event_type' })
  eventType: TicketEventType;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ default: true })
  isInternal: boolean;

  @Column({ type: 'jsonb', nullable: true })
  oldValue: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  newValue: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
