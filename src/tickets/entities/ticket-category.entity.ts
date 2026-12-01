import { Check, Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import { TimestampedEntity } from 'src/database/base-entity';
import { SupportTeam } from 'src/support-teams/entities/support-team.entity';

@Entity('ticket_category')
@Check('CHK_ticket_category_not_self_parent', '"parentId" IS NULL OR "parentId" <> "id"')
export class TicketCategory extends TimestampedEntity {
  @Column({ length: 120, unique: true })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'uuid', nullable: true })
  parentId: string | null;

  @ManyToOne(() => TicketCategory, (category) => category.children, { nullable: true })
  @JoinColumn({ name: 'parentId' })
  parent: TicketCategory | null;

  @OneToMany(() => TicketCategory, (category) => category.parent)
  children: TicketCategory[];

  @Column({ type: 'uuid', nullable: true })
  defaultTeamId: string | null;

  @ManyToOne(() => SupportTeam, { nullable: true })
  @JoinColumn({ name: 'defaultTeamId' })
  defaultTeam: SupportTeam | null;

  @Column({ default: true })
  isActive: boolean;
}
