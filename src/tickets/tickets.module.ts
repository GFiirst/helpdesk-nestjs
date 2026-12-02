import { Module } from '@nestjs/common';
import { HelpdeskModule } from 'src/common/helpdesk.module';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketSlaService } from './ticket-sla.service';
import { TicketWorkflowService } from './ticket-workflow.service';
import { TicketAutoCloseService } from './ticket-auto-close.service';

@Module({
  imports: [HelpdeskModule],
  controllers: [TicketsController],
  providers: [TicketsService, TicketEventsService, TicketSlaService, TicketWorkflowService, TicketAutoCloseService],
})
export class TicketsModule {}
