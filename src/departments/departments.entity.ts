import { Column, Entity, OneToMany } from 'typeorm';
import { TimestampedEntity } from 'src/database/base-entity';
import { User } from 'src/users/entity/user.entity';

@Entity('department')
export class Department extends TimestampedEntity {
  @Column({ length: 120, unique: true })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ default: true })
  isActive: boolean;

  @OneToMany(() => User, (user) => user.department)
  users: User[];
}
