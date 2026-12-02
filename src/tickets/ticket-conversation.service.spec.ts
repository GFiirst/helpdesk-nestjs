import { EntityManager } from 'typeorm';
import { HelpdeskAccessService } from 'src/common/helpdesk-access.service';
import { FileStorageService } from 'src/upload/file-storage.service';
import { Ticket } from './entities/ticket.entity';
import { TicketConversationService } from './ticket-conversation.service';
import { TicketsService } from './tickets.service';
import { TicketWorkflowService } from './ticket-workflow.service';
import { User } from 'src/users/entity/user.entity';

describe('Attachment transaction failure', () => {
  it('removes a stored file if the metadata transaction cannot commit', async () => {
    const save = jest
      .fn()
      .mockResolvedValue({ storageName: 'temporary.enc', originalName: 'test.txt', mimeType: 'text/plain', extension: 'txt', size: 4 });
    const remove = jest.fn().mockResolvedValue(undefined);
    const manager = {
      create: (_target: unknown, data: unknown) => data,
      save: (entity: unknown) => Promise.resolve(entity),
    } as unknown as EntityManager;
    const ticket = { id: 'ticket' } as Ticket;
    const failure = new Error('Commit failed');
    const service = new TicketConversationService(
      {
        requireMutable: jest.fn(),
        withTicket: async (_id: string, _user: User, operation: (manager: EntityManager, ticket: Ticket) => Promise<unknown>) => {
          await operation(manager, ticket);
          throw failure;
        },
      } as unknown as TicketsService,
      { require: jest.fn() } as unknown as HelpdeskAccessService,
      {} as TicketWorkflowService,
      { save, remove } as unknown as FileStorageService,
    );
    await expect(
      service.upload('ticket', undefined, { originalname: 'test.txt', mimetype: 'text/plain', size: 4, buffer: Buffer.from('test') }, {
        id: 'actor',
      } as User),
    ).rejects.toThrow(failure);
    expect(save).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith('temporary.enc');
  });
});
