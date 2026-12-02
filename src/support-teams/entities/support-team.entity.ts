import { Column, Entity, OneToMany } from 'typeorm';
import { BaseEntity } from 'src/database/base-entity';
import { SupportTeamMember } from './support-team-member.entity';

@Entity('support_team')
export class SupportTeam extends BaseEntity {
  @Column({ length: 120, unique: true })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ default: true })
  isActive: boolean;

  @OneToMany(() => SupportTeamMember, (member) => member.team)
  members: SupportTeamMember[];
}
