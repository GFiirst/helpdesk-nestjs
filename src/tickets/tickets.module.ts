import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { UploadModule } from 'src/upload/upload.module';
import { TicketConversationController } from './ticket-conversation.controller';
import { TicketConversationService } from './ticket-conversation.service';
import { Module } from '@nestjs/common';
import { HelpdeskModule } from 'src/common/helpdesk.module';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketSlaService } from './ticket-sla.service';
import { TicketWorkflowService } from './ticket-workflow.service';
import { TicketAutoCloseService } from './ticket-auto-close.service';

@Module({
  imports: [
    HelpdeskModule,
    UploadModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ limits: { fileSize: config.getOrThrow<number>('FILE_MAX_BYTES'), files: 1, fields: 1 } }),
    }),
  ],
  controllers: [TicketsController, TicketConversationController],
  providers: [
    TicketConversationService,
    TicketsService,
    TicketEventsService,
    TicketSlaService,
    TicketWorkflowService,
    TicketAutoCloseService,
  ],
})
export class TicketsModule {}
