import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CaslModule } from 'src/casl/casl.module';
import { SlaPolicy } from './entities/sla-policy.entity';
import { SlaPoliciesController } from './sla-policies.controller';
import { SlaPoliciesService } from './sla-policies.service';

@Module({
  imports: [TypeOrmModule.forFeature([SlaPolicy]), CaslModule],
  controllers: [SlaPoliciesController],
  providers: [SlaPoliciesService],
})
export class SlaModule {}
