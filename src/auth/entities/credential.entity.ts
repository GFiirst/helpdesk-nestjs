import { BaseEntity } from 'src/database/base-entity';
import { RefreshToken } from 'src/auth/entities/refresh-token.entity';
import { Column, Entity, Index, OneToMany, OneToOne } from 'typeorm';
import { User } from 'src/users/entity/user.entity';

@Entity()
@Index('credential_email_hash_unique_active', ['emailHash'], {
  unique: true,
  where: '"deletedAt" IS NULL',
})
export class Credential extends BaseEntity {
  @Column({ length: 512 })
  emailEncrypted: string;

  @Column({ length: 64 })
  emailHash: string;

  @Column({ length: 255 })
  password: string;

  @Column({ default: 0 })
  authVersion: number;

  @OneToOne(() => User, (user) => user.credential)
  user: User;

  @OneToMany(() => RefreshToken, (token) => token.credential)
  refreshTokens: RefreshToken[];
}
