import { Injectable } from '@nestjs/common';
import { BaseScheduledService } from 'src/common/scheduling/base-scheduled.service';
import { TicketWorkflowService } from './ticket-workflow.service';

@Injectable()
export class TicketAutoCloseService extends BaseScheduledService {
  protected readonly intervalMs = 60000;
  protected readonly taskName = 'Ticket automatic closure';

  constructor(private readonly ticketWorkflowService: TicketWorkflowService) {
    super();
  }

  protected execute(): Promise<void> {
    return this.ticketWorkflowService.autoClose();
  }
}
