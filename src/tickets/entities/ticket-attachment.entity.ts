import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { User } from 'src/users/entity/user.entity';
import { Ticket } from './ticket.entity';
import { TicketComment } from './ticket-comment.entity';

@Entity('ticket_attachment')
@Check('CHK_ticket_attachment_nonnegative_size', '"size" >= 0')
export class TicketAttachment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid' })
  ticketId: string;

  @ManyToOne(() => Ticket, (ticket) => ticket.attachments, { nullable: false })
  @JoinColumn({ name: 'ticketId' })
  ticket: Ticket;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  commentId: string | null;

  @ManyToOne(() => TicketComment, { nullable: true })
  @JoinColumn([
    { name: 'commentId', referencedColumnName: 'id' },
    { name: 'ticketId', referencedColumnName: 'ticketId' },
  ])
  comment: TicketComment | null;

  @Column({ type: 'uuid' })
  uploadedById: string;

  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'uploadedById' })
  uploadedBy: User;

  @Column({ length: 255 })
  originalName: string;

  @Column({ length: 500 })
  storageKey: string;

  @Column({ length: 150 })
  mimeType: string;

  @Column({ type: 'bigint' })
  size: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
