import { AppAbility, CheckPolicies } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Req, Patch, Post, Query } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from 'src/auth/interfaces/auth-request.interface';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { UpdateTicketDto } from './dto/update-ticket.dto';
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
  findAll(@Query() query: TicketQueryDto, @Req() request: AuthenticatedRequest) {
    return this.ticketsService.findAll(query, request.user);
  }

  @Post()
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Create, 'ticket'))
  @ApiBody({ type: CreateTicketDto })
  create(@Body() createTicketDto: CreateTicketDto, @Req() request: AuthenticatedRequest) {
    return this.ticketsService.create(createTicketDto, request.user);
  }

  @Get(':ticketId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Read, 'ticket'))
  findOne(@Param('ticketId', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.ticketsService.findOne(id, request.user);
  }

  @Patch(':ticketId')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @ApiBody({ type: UpdateTicketDto })
  update(@Param('ticketId', ParseUUIDPipe) id: string, @Body() updateTicketDto: UpdateTicketDto, @Req() request: AuthenticatedRequest) {
    return this.ticketsService.update(id, updateTicketDto, request.user);
  }

  @Patch(':ticketId/assignment')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_assignment'))
  @ApiBody({ type: TicketAssignmentDto })
  assign(
    @Param('ticketId', ParseUUIDPipe) id: string,
    @Body() ticketAssignmentDto: TicketAssignmentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.ticketsService.assign(id, ticketAssignmentDto, request.user);
  }

  @Post(':ticketId/priority')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_priority'))
  @HttpCode(200)
  @ApiBody({ type: ChangeTicketPriorityDto })
  priority(
    @Param('ticketId', ParseUUIDPipe) id: string,
    @Body() changeTicketPriorityDto: ChangeTicketPriorityDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.ticketsService.priority(id, changeTicketPriorityDto, request.user);
  }

  @Post(':ticketId/start')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  start(@Param('ticketId', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.ticketWorkflowService.start(id, request.user);
  }

  @Post(':ticketId/wait')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  @ApiBody({ type: WaitTicketDto })
  wait(@Param('ticketId', ParseUUIDPipe) id: string, @Body() waitTicketDto: WaitTicketDto, @Req() request: AuthenticatedRequest) {
    return this.ticketWorkflowService.wait(id, waitTicketDto, request.user);
  }

  @Post(':ticketId/resume')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  resume(@Param('ticketId', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.ticketWorkflowService.resume(id, request.user);
  }

  @Post(':ticketId/resolve')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket_support'))
  @HttpCode(200)
  @ApiBody({ type: ResolveTicketDto })
  resolve(@Param('ticketId', ParseUUIDPipe) id: string, @Body() resolveTicketDto: ResolveTicketDto, @Req() request: AuthenticatedRequest) {
    return this.ticketWorkflowService.resolve(id, resolveTicketDto.resolution, request.user);
  }

  @Post(':ticketId/reopen')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @HttpCode(200)
  @ApiBody({ type: ReasonDto })
  reopen(@Param('ticketId', ParseUUIDPipe) id: string, @Body() reasonDto: ReasonDto, @Req() request: AuthenticatedRequest) {
    return this.ticketWorkflowService.reopen(id, reasonDto.reason, request.user);
  }

  @Post(':ticketId/close')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @HttpCode(200)
  close(@Param('ticketId', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.ticketWorkflowService.close(id, request.user);
  }

  @Post(':ticketId/cancel')
  @CheckPolicies((ability: AppAbility) => ability.can(Action.Update, 'ticket'))
  @HttpCode(200)
  @ApiBody({ type: ReasonDto })
  cancel(@Param('ticketId', ParseUUIDPipe) id: string, @Body() reasonDto: ReasonDto, @Req() request: AuthenticatedRequest) {
    return this.ticketWorkflowService.cancel(id, reasonDto.reason, request.user);
  }
}
