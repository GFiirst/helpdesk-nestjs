import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';
import { User } from 'src/users/entity/user.entity';
import {
  CreateTicketDto,
  UpdateTicketDto,
  TicketQueryDto,
  TicketAssignmentDto,
  ChangeTicketPriorityDto,
  WaitTicketDto,
  ResolveTicketDto,
  ReasonDto,
} from './dto/ticket.dto';
import { TicketsService } from './tickets.service';
import { TicketWorkflowService } from './ticket-workflow.service';

@ApiTags('Tickets')
@ApiCookieAuth()
@Controller('tickets')
export class TicketsController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly workflow: TicketWorkflowService,
  ) {}

  @Get()
  list(@Query() query: TicketQueryDto, @CurrentUser() user: User) {
    return this.tickets.list(query, user);
  }

  @Post()
  create(@Body() dto: CreateTicketDto, @CurrentUser() user: User) {
    return this.tickets.create(dto, user);
  }

  @Get(':ticketId')
  get(@Param('ticketId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.tickets.get(id, user);
  }

  @Patch(':ticketId')
  update(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: UpdateTicketDto, @CurrentUser() user: User) {
    return this.tickets.update(id, dto, user);
  }

  @Patch(':ticketId/assignment')
  assign(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: TicketAssignmentDto, @CurrentUser() user: User) {
    return this.tickets.assign(id, dto, user);
  }

  @Post(':ticketId/priority')
  @HttpCode(200)
  priority(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: ChangeTicketPriorityDto, @CurrentUser() user: User) {
    return this.tickets.priority(id, dto, user);
  }

  @Post(':ticketId/start')
  @HttpCode(200)
  start(@Param('ticketId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.workflow.start(id, user);
  }

  @Post(':ticketId/wait')
  @HttpCode(200)
  wait(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: WaitTicketDto, @CurrentUser() user: User) {
    return this.workflow.wait(id, dto, user);
  }

  @Post(':ticketId/resume')
  @HttpCode(200)
  resume(@Param('ticketId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.workflow.resume(id, user);
  }

  @Post(':ticketId/resolve')
  @HttpCode(200)
  resolve(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: ResolveTicketDto, @CurrentUser() user: User) {
    return this.workflow.resolve(id, dto.resolution, user);
  }

  @Post(':ticketId/reopen')
  @HttpCode(200)
  reopen(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() user: User) {
    return this.workflow.reopen(id, dto.reason, user);
  }

  @Post(':ticketId/close')
  @HttpCode(200)
  close(@Param('ticketId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.workflow.close(id, user);
  }

  @Post(':ticketId/cancel')
  @HttpCode(200)
  cancel(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() user: User) {
    return this.workflow.cancel(id, dto.reason, user);
  }
}
