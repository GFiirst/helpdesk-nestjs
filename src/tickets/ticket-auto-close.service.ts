import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThanOrEqual, Repository } from 'typeorm';
import { BaseScheduledService } from 'src/common/scheduling/base-scheduled.service';
import { Ticket } from './entities/ticket.entity';
import { TicketStatus } from './enums/ticket-status';
import { TicketClosureService } from './ticket-closure.service';

@Injectable()
export class TicketAutoCloseService extends BaseScheduledService {
  protected readonly intervalMs = 60000;
  protected readonly taskName = 'Ticket automatic closure';

  constructor(
    @InjectRepository(Ticket) private readonly ticketsRepository: Repository<Ticket>,
    private readonly dataSource: DataSource,
    private readonly ticketClosureService: TicketClosureService,
  ) {
    super();
  }

  protected execute(): Promise<void> {
    return this.autoClose();
  }

  async autoClose(): Promise<void> {
    const now = new Date();
    const due = await this.ticketsRepository.find({
      where: { status: TicketStatus.RESOLVED, autoCloseAt: LessThanOrEqual(now) },
      select: { id: true },
      order: { autoCloseAt: 'ASC' },
      take: 100,
    });
    for (const { id } of due) {
      await this.dataSource.transaction(async (manager) => {
        const ticket = await manager.findOne(Ticket, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (ticket?.status === TicketStatus.RESOLVED && ticket.autoCloseAt && ticket.autoCloseAt <= now) {
          await this.ticketClosureService.close(manager, ticket, null, now);
        }
      });
    }
  }
}
