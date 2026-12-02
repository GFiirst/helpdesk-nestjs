import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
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
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  list(@Query() query: TicketQueryDto, @CurrentUser() user: User) {
    return this.tickets.list(query, user);
  }

  @Post()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'ticket'))
  create(@Body() dto: CreateTicketDto, @CurrentUser() user: User) {
    return this.tickets.create(dto, user);
  }

  @Get(':ticketId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  get(@Param('ticketId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.tickets.get(id, user);
  }

  @Patch(':ticketId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  update(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: UpdateTicketDto, @CurrentUser() user: User) {
    return this.tickets.update(id, dto, user);
  }

  @Patch(':ticketId/assignment')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_assignment'))
  assign(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: TicketAssignmentDto, @CurrentUser() user: User) {
    return this.tickets.assign(id, dto, user);
  }

  @Post(':ticketId/priority')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_priority'))
  @HttpCode(200)
  priority(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: ChangeTicketPriorityDto, @CurrentUser() user: User) {
    return this.tickets.priority(id, dto, user);
  }

  @Post(':ticketId/start')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  start(@Param('ticketId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.workflow.start(id, user);
  }

  @Post(':ticketId/wait')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  wait(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: WaitTicketDto, @CurrentUser() user: User) {
    return this.workflow.wait(id, dto, user);
  }

  @Post(':ticketId/resume')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  resume(@Param('ticketId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.workflow.resume(id, user);
  }

  @Post(':ticketId/resolve')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  resolve(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: ResolveTicketDto, @CurrentUser() user: User) {
    return this.workflow.resolve(id, dto.resolution, user);
  }

  @Post(':ticketId/reopen')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @HttpCode(200)
  reopen(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() user: User) {
    return this.workflow.reopen(id, dto.reason, user);
  }

  @Post(':ticketId/close')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @HttpCode(200)
  close(@Param('ticketId', ParseUUIDPipe) id: string, @CurrentUser() user: User) {
    return this.workflow.close(id, user);
  }

  @Post(':ticketId/cancel')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @HttpCode(200)
  cancel(@Param('ticketId', ParseUUIDPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() user: User) {
    return this.workflow.cancel(id, dto.reason, user);
  }
}
