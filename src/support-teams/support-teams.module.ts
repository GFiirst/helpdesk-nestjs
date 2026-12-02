import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CaslModule } from 'src/casl/casl.module';
import { SupportTeam } from './entities/support-team.entity';
import { SupportTeamMember } from './entities/support-team-member.entity';
import { SupportTeamsController } from './support-teams.controller';
import { SupportTeamsService } from './support-teams.service';

@Module({
  imports: [TypeOrmModule.forFeature([SupportTeam, SupportTeamMember]), CaslModule],
  controllers: [SupportTeamsController],
  providers: [SupportTeamsService],
})
export class SupportTeamsModule {}
