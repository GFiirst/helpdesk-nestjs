import { Check, Column, Entity } from 'typeorm';
import { TimestampedEntity } from 'src/database/base-entity';
import { TicketPriority } from 'src/tickets/enums/ticket-priority';

@Entity('sla_policy')
@Check('CHK_sla_policy_positive_duration', '"resolutionMinutes" > 0')
export class SlaPolicy extends TimestampedEntity {
  @Column({ length: 120, unique: true })
  name: string;

  @Column({ type: 'enum', enum: TicketPriority, enumName: 'ticket_priority' })
  priority: TicketPriority;

  @Column({ type: 'int' })
  resolutionMinutes: number;

  @Column({ default: true })
  isActive: boolean;
}
