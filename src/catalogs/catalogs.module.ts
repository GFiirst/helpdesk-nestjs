import { Module } from '@nestjs/common';
import { HelpdeskModule } from 'src/common/helpdesk.module';
import { CatalogsService } from './catalogs.service';
import { SupportTeamsController } from './support-teams.controller';
import { TicketCategoriesController } from './ticket-categories.controller';
import { SlaPoliciesController } from './sla-policies.controller';

@Module({
  imports: [HelpdeskModule],
  controllers: [SupportTeamsController, TicketCategoriesController, SlaPoliciesController],
  providers: [CatalogsService],
})
export class CatalogsModule {}
