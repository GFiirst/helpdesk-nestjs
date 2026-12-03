import { CaslModule } from 'src/casl/casl.module';
import { CurrentUserModule } from 'src/auth/current-user/current-user.module';
import { UserOptionsService } from './user-options.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Credential } from '../auth/entities/credential.entity';
import { Roles } from 'src/roles/roles.entity';
import { UsersController, UserProvisioningController } from './users.controller';
import { UsersService } from './users.service';
import { User } from './entity/user.entity';
import { Branches } from 'src/branches/branches.entity';

@Module({
  imports: [TypeOrmModule.forFeature([User, Roles, Credential, Branches]), CurrentUserModule, CaslModule],
  controllers: [UsersController, UserProvisioningController],
  providers: [UsersService, UserOptionsService],
  exports: [UsersService, UserOptionsService],
})
export class UsersModule {}
