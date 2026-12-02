import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CurrentUserModule } from 'src/auth/current-user/current-user.module';
import { TicketCategory } from 'src/tickets/entities/ticket-category.entity';
import { TicketCategoriesController } from './ticket-categories.controller';
import { TicketCategoriesService } from './ticket-categories.service';

@Module({
  imports: [TypeOrmModule.forFeature([TicketCategory]), CurrentUserModule],
  controllers: [TicketCategoriesController],
  providers: [TicketCategoriesService],
})
export class TicketCategoriesModule {}
