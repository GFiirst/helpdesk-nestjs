import { BaseEntity } from 'src/database/base-entity';
import { User } from 'src/users/entity/user.entity';
import { Column, Entity, JoinTable, ManyToMany } from 'typeorm';

@Entity()
export class Branches extends BaseEntity {
  @Column({
    unique: true,
    length: 200,
  })
  name: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  address: string | null;

  @ManyToMany(() => User, (user) => user.branches)
  @JoinTable({ name: 'user_branch', joinColumn: { name: 'branchId' }, inverseJoinColumn: { name: 'userId' } })
  users: User[];
}
