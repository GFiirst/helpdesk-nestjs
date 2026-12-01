import { Column, Entity, JoinColumn, JoinTable, ManyToMany, ManyToOne, OneToMany, OneToOne } from 'typeorm';
import { Credential } from 'src/auth/entities/credential.entity';
import { Branches } from 'src/branches/branches.entity';
import { BaseEntity } from 'src/database/base-entity';
import { Department } from 'src/departments/departments.entity';
import { Roles } from 'src/roles/roles.entity';
import { SupportTeamMember } from 'src/support-teams/entities/support-team-member.entity';

@Entity()
export class User extends BaseEntity {
  @Column({ type: 'uuid', unique: true })
  credentialId: string;

  @OneToOne(() => Credential, (credential) => credential.user, { nullable: false })
  @JoinColumn({ name: 'credentialId' })
  credential: Credential;

  @Column({ length: 200 })
  name: string;

  @Column({ type: 'varchar', nullable: true })
  phone: string | null;

  @Column({ type: 'uuid', nullable: true })
  departmentId: string | null;

  @ManyToOne(() => Department, (department) => department.users, { nullable: true })
  @JoinColumn({ name: 'departmentId' })
  department: Department | null;

  @Column({ type: 'varchar', nullable: true })
  remoteAccess: string | null;

  @Column({ default: true })
  isAvailable: boolean;

  @ManyToMany(() => Roles, (role) => role.users)
  @JoinTable({ name: 'user_role', joinColumn: { name: 'userId' }, inverseJoinColumn: { name: 'roleId' } })
  roles: Roles[];

  @ManyToMany(() => Branches, (branch) => branch.users)
  branches: Branches[];

  @OneToMany(() => SupportTeamMember, (member) => member.user)
  teamMemberships: SupportTeamMember[];
}
