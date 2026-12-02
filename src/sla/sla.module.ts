import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CurrentUserModule } from 'src/auth/current-user/current-user.module';
import { SlaPolicy } from './entities/sla-policy.entity';
import { SlaPoliciesController } from './sla-policies.controller';
import { SlaPoliciesService } from './sla-policies.service';

@Module({
  imports: [TypeOrmModule.forFeature([SlaPolicy]), CurrentUserModule],
  controllers: [SlaPoliciesController],
  providers: [SlaPoliciesService],
})
export class SlaModule {}
