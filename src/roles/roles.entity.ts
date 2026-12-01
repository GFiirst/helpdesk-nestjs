import { Column, Entity, JoinTable, ManyToMany } from 'typeorm';
import { UserRoles } from './enums/user-roles';
import { Permissions } from 'src/permissions/permissions.entity';
import { BaseEntity } from 'src/database/base-entity';
import { User } from 'src/users/entity/user.entity';

@Entity()
export class Roles extends BaseEntity {
  @Column({
    type: 'enum',
    enum: UserRoles,
    unique: true,
    default: UserRoles.USER,
  })
  role: UserRoles;

  @ManyToMany(() => User, (user) => user.roles)
  users: User[];

  @ManyToMany(() => Permissions, (permission) => permission.roles)
  @JoinTable({ name: 'role_permission', joinColumn: { name: 'roleId' }, inverseJoinColumn: { name: 'permissionId' } })
  permissions: Permissions[];
}
