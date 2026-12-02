import { TicketClosureService } from './ticket-closure.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Ticket } from './entities/ticket.entity';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { UploadModule } from 'src/upload/upload.module';
import { TicketConversationController } from './ticket-conversation.controller';
import { TicketConversationService } from './ticket-conversation.service';
import { Module } from '@nestjs/common';
import { CurrentUserModule } from 'src/auth/current-user/current-user.module';
import { TicketVisibilityService } from './ticket-visibility.service';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';
import { TicketEventsService } from './ticket-events.service';
import { TicketSlaService } from './ticket-sla.service';
import { TicketWorkflowService } from './ticket-workflow.service';
import { TicketAutoCloseService } from './ticket-auto-close.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Ticket]),
    CurrentUserModule,
    UploadModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ limits: { fileSize: config.getOrThrow<number>('FILE_MAX_BYTES'), files: 1, fields: 1 } }),
    }),
  ],
  controllers: [TicketsController, TicketConversationController],
  providers: [
    TicketClosureService,
    TicketVisibilityService,
    TicketConversationService,
    TicketsService,
    TicketEventsService,
    TicketSlaService,
    TicketWorkflowService,
    TicketAutoCloseService,
  ],
})
export class TicketsModule {}
