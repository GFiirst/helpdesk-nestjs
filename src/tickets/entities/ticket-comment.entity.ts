import { Column, Entity, Index, JoinColumn, ManyToOne, Unique } from 'typeorm';
import { BaseEntity } from 'src/database/base-entity';
import { User } from 'src/users/entity/user.entity';
import { Ticket } from './ticket.entity';

@Entity('ticket_comment')
@Index('IDX_ticket_comment_ticket_created', ['ticketId', 'createdAt'])
@Unique('UQ_ticket_comment_id_ticket', ['id', 'ticketId'])
export class TicketComment extends BaseEntity {
  @Column({ type: 'uuid' })
  ticketId: string;

  @ManyToOne(() => Ticket, (ticket) => ticket.comments, { nullable: false })
  @JoinColumn({ name: 'ticketId' })
  ticket: Ticket;

  @Column({ type: 'uuid' })
  authorId: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'authorId' })
  author: User;

  @Column({ type: 'text' })
  content: string;

  @Column({ default: false })
  isInternal: boolean;
}
