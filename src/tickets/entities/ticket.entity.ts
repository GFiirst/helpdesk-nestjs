import { Check, Column, Entity, Generated, Index, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { BaseEntity } from 'src/database/base-entity';
import { User } from 'src/users/entity/user.entity';
import { Branches } from 'src/branches/branches.entity';
import { SupportTeam } from 'src/support-teams/entities/support-team.entity';
import { SlaPolicy } from 'src/sla/entities/sla-policy.entity';
import { TicketStatus } from '../enums/ticket-status';
import { TicketPriority } from '../enums/ticket-priority';
import { TicketPendingReason } from '../enums/ticket-pending-reason';
import { TicketCategory } from './ticket-category.entity';
import { TicketComment } from './ticket-comment.entity';
import { TicketAttachment } from './ticket-attachment.entity';
import { TicketHistory } from './ticket-history.entity';
import { TicketSlaPause } from './ticket-sla-pause.entity';

@Entity('ticket')
@Index('IDX_ticket_status_due', ['status', 'slaDueAt'])
@Index('IDX_ticket_team_status_created', ['teamId', 'status', 'createdAt'])
@Index('IDX_ticket_status_priority_created', ['status', 'priority', 'createdAt'])
@Check(
  'CHK_ticket_sla_fields',
  '("slaPolicyId" IS NULL AND "slaResolutionMinutes" IS NULL AND "slaDueAt" IS NULL) OR ("slaPolicyId" IS NOT NULL AND "slaResolutionMinutes" IS NOT NULL AND "slaResolutionMinutes" > 0 AND "slaDueAt" IS NOT NULL)',
)
@Check(
  'CHK_ticket_pending_reason',
  '("status" = \'pending\' AND "pendingReason" IS NOT NULL) OR ("status" <> \'pending\' AND "pendingReason" IS NULL)',
)
@Check('CHK_ticket_not_self_related', '"relatedTicketId" IS NULL OR "relatedTicketId" <> "id"')
export class Ticket extends BaseEntity {
  @Column({ type: 'bigint', unique: true })
  @Generated('increment')
  number: string;

  @Column({ length: 200 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Index()
  @Column({ type: 'uuid' })
  requesterId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'requesterId' })
  requester: User;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  teamId: string | null;

  @ManyToOne(() => SupportTeam, { nullable: true })
  @JoinColumn({ name: 'teamId' })
  team: SupportTeam | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  assignedToId: string | null;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'assignedToId' })
  assignedTo: User | null;

  @Index()
  @Column({ type: 'uuid' })
  branchId: string;

  @ManyToOne(() => Branches, { nullable: false })
  @JoinColumn({ name: 'branchId' })
  branch: Branches;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  categoryId: string | null;

  @ManyToOne(() => TicketCategory, { nullable: true })
  @JoinColumn({ name: 'categoryId' })
  category: TicketCategory | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  slaPolicyId: string | null;

  @ManyToOne(() => SlaPolicy, { nullable: true })
  @JoinColumn({ name: 'slaPolicyId' })
  slaPolicy: SlaPolicy | null;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  relatedTicketId: string | null;

  @ManyToOne(() => Ticket, { nullable: true })
  @JoinColumn({ name: 'relatedTicketId' })
  relatedTicket: Ticket | null;

  @Column({ type: 'int', nullable: true })
  slaResolutionMinutes: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  slaDueAt: Date | null;

  @Column({ type: 'enum', enum: TicketStatus, enumName: 'ticket_status', default: TicketStatus.OPEN })
  status: TicketStatus;

  @Column({ type: 'enum', enum: TicketPendingReason, enumName: 'ticket_pending_reason', nullable: true })
  pendingReason: TicketPendingReason | null;

  @Column({ type: 'enum', enum: TicketPriority, enumName: 'ticket_priority', default: TicketPriority.MEDIUM })
  priority: TicketPriority;

  @Column({ type: 'text', nullable: true })
  resolution: string | null;

  @Column({ type: 'text', nullable: true })
  cancellationReason: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  autoCloseAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @OneToMany(() => TicketComment, (item) => item.ticket)
  comments: TicketComment[];

  @OneToMany(() => TicketAttachment, (item) => item.ticket)
  attachments: TicketAttachment[];

  @OneToMany(() => TicketHistory, (item) => item.ticket)
  history: TicketHistory[];

  @OneToMany(() => TicketSlaPause, (item) => item.ticket)
  slaPauses: TicketSlaPause[];
}
