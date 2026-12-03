import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { PageQueryDto } from 'src/common/dto/page-query.dto';
import { TicketQueryDto } from './dto/ticket-query.dto';
import { TicketAssignmentDto } from './dto/ticket-assignment.dto';
import { ChangeTicketPriorityDto } from './dto/change-ticket-priority.dto';
import { WaitTicketDto } from './dto/wait-ticket.dto';
import { ResolveTicketDto } from './dto/resolve-ticket.dto';
import { ReasonDto } from './dto/reason.dto';
import { TicketsService } from './tickets.service';
import { TicketWorkflowService } from './ticket-workflow.service';

@ApiTags('Tickets')
@ApiCookieAuth()
@Controller('tickets')
export class TicketsController {
  constructor(
    private readonly ticketsService: TicketsService,
    private readonly ticketWorkflowService: TicketWorkflowService,
  ) {}

  @Get()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  findAll(@Query() query: TicketQueryDto) {
    return this.ticketsService.findAll(query);
  }

  @Get('my-pending')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  findMyPending(@Query() query: PageQueryDto) {
    return this.ticketsService.findMyPending(query);
  }

  @Post()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'ticket'))
  @ApiBody({ type: CreateTicketDto })
  create(@Body() createTicketDto: CreateTicketDto) {
    return this.ticketsService.create(createTicketDto);
  }

  @Get(':ticketId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  findOne(@Param('ticketId', ParseUUIDPipe) id: string) {
    return this.ticketsService.findOne(id);
  }

  @Patch(':ticketId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @ApiBody({ type: UpdateTicketDto })
  update(@Param('ticketId', ParseUUIDPipe) id: string, @Body() updateTicketDto: UpdateTicketDto) {
    return this.ticketsService.update(id, updateTicketDto);
  }

  @Patch(':ticketId/assignment')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_assignment'))
  @ApiBody({ type: TicketAssignmentDto })
  assign(@Param('ticketId', ParseUUIDPipe) id: string, @Body() ticketAssignmentDto: TicketAssignmentDto) {
    return this.ticketsService.assign(id, ticketAssignmentDto);
  }

  @Post(':ticketId/priority')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_priority'))
  @HttpCode(200)
  @ApiBody({ type: ChangeTicketPriorityDto })
  priority(@Param('ticketId', ParseUUIDPipe) id: string, @Body() changeTicketPriorityDto: ChangeTicketPriorityDto) {
    return this.ticketsService.priority(id, changeTicketPriorityDto);
  }

  @Post(':ticketId/start')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  start(@Param('ticketId', ParseUUIDPipe) id: string) {
    return this.ticketWorkflowService.start(id);
  }

  @Post(':ticketId/wait')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  @ApiBody({ type: WaitTicketDto })
  wait(@Param('ticketId', ParseUUIDPipe) id: string, @Body() waitTicketDto: WaitTicketDto) {
    return this.ticketWorkflowService.wait(id, waitTicketDto);
  }

  @Post(':ticketId/resume')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  resume(@Param('ticketId', ParseUUIDPipe) id: string) {
    return this.ticketWorkflowService.resume(id);
  }

  @Post(':ticketId/resolve')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  @ApiBody({ type: ResolveTicketDto })
  resolve(@Param('ticketId', ParseUUIDPipe) id: string, @Body() resolveTicketDto: ResolveTicketDto) {
    return this.ticketWorkflowService.resolve(id, resolveTicketDto.resolution);
  }

  @Post(':ticketId/reopen')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @HttpCode(200)
  @ApiBody({ type: ReasonDto })
  reopen(@Param('ticketId', ParseUUIDPipe) id: string, @Body() reasonDto: ReasonDto) {
    return this.ticketWorkflowService.reopen(id, reasonDto.reason);
  }

  @Post(':ticketId/close')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @HttpCode(200)
  close(@Param('ticketId', ParseUUIDPipe) id: string) {
    return this.ticketWorkflowService.close(id);
  }

  @Post(':ticketId/cancel')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @HttpCode(200)
  @ApiBody({ type: ReasonDto })
  cancel(@Param('ticketId', ParseUUIDPipe) id: string, @Body() reasonDto: ReasonDto) {
    return this.ticketWorkflowService.cancel(id, reasonDto.reason);
  }
}
