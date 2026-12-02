import { InjectRepository } from '@nestjs/typeorm';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Brackets, DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { Action } from 'src/casl/enums/casl-action';
import { TicketAccessService } from 'src/tickets/ticket-access.service';
import { PagedResponseDto } from 'src/common/dto/paged-response.dto';
import { Branches } from 'src/branches/branches.entity';
import { SupportTeam } from 'src/support-teams/entities/support-team.entity';
import { SupportTeamMember } from 'src/support-teams/entities/support-team-member.entity';
import { SlaPolicy } from 'src/sla/entities/sla-policy.entity';
import { User } from 'src/users/entity/user.entity';
import { Ticket } from './entities/ticket.entity';
import { TicketCategory } from './entities/ticket-category.entity';
import { TicketSlaPause } from './entities/ticket-sla-pause.entity';
import { TicketStatus } from './enums/ticket-status';
import { TicketPriority } from './enums/ticket-priority';
import { TicketEventType } from './enums/ticket-event-type';
import { CreateTicketDto } from './dto/create-ticket.dto';
import { UpdateTicketDto } from './dto/update-ticket.dto';
import { TicketQueryDto } from './dto/ticket-query.dto';
import { TicketAssignmentDto } from './dto/ticket-assignment.dto';
import { ChangeTicketPriorityDto } from './dto/change-ticket-priority.dto';
import { TicketEventsService } from './ticket-events.service';
import { TicketSlaService, overdueExpression, slaIndicators } from './ticket-sla.service';

@Injectable()
export class TicketsService {
  constructor(
    @InjectRepository(Ticket)
    private readonly ticketsRepository: Repository<Ticket>,
    private readonly dataSource: DataSource,
    private readonly ticketAccessService: TicketAccessService,
    private readonly ticketEventsService: TicketEventsService,
    private readonly ticketSlaService: TicketSlaService,
  ) {}

  async create(createTicketDto: CreateTicketDto, user: User) {
    return this.dataSource.transaction(async (manager) => {
      const requesterId = createTicketDto.requesterId ?? user.id;
      if (requesterId !== user.id) this.ticketAccessService.require(user, Action.Create, 'ticket_on_behalf');
      await this.ticketAccessService.requireBranch(manager, user, createTicketDto.branchId);
      if (!(await manager.existsBy(Branches, { id: createTicketDto.branchId }))) throw new NotFoundException('Branch not found');
      const requester = await manager.findOne(User, { where: { id: requesterId }, relations: { branches: true } });
      if (!requester) throw new NotFoundException('Requester not found');
      if (!this.ticketAccessService.isAdmin(user) && !requester.branches.some((branch) => branch.id === createTicketDto.branchId)) {
        throw new ConflictException('Requester does not belong to this branch');
      }
      const category = createTicketDto.categoryId ? await this.category(manager, createTicketDto.categoryId) : null;
      let teamId = createTicketDto.teamId ?? null;
      if (!teamId && category?.defaultTeamId) {
        const defaultTeam = await manager.findOneBy(SupportTeam, { id: category.defaultTeamId, isActive: true });
        teamId = defaultTeam?.id ?? null;
      }
      if (teamId) await this.team(manager, teamId, true);
      if (createTicketDto.relatedTicketId) {
        const related = await this.find(manager, createTicketDto.relatedTicketId);
        await this.ticketAccessService.requireTicket(manager, user, related);
      }
      const priority = createTicketDto.priority ?? TicketPriority.MEDIUM;
      let policy: SlaPolicy | null = null;
      if (createTicketDto.slaPolicyId) {
        policy = await manager.findOne(SlaPolicy, { where: { id: createTicketDto.slaPolicyId }, lock: { mode: 'pessimistic_read' } });
        if (!policy) throw new NotFoundException('SLA policy not found');
        if (!policy.isActive || policy.priority !== priority)
          throw new ConflictException('SLA policy must be active and match the priority');
      }
      const now = new Date();
      const ticket = manager.create(Ticket, {
        title: createTicketDto.title,
        description: createTicketDto.description,
        branchId: createTicketDto.branchId,
        requesterId,
        teamId,
        assignedToId: null,
        categoryId: category?.id ?? null,
        relatedTicketId: createTicketDto.relatedTicketId ?? null,
        priority,
        status: TicketStatus.OPEN,
        pendingReason: null,
        createdAt: now,
        slaPolicyId: policy?.id ?? null,
        slaResolutionMinutes: policy?.resolutionMinutes ?? null,
        slaDueAt: policy ? new Date(now.getTime() + policy.resolutionMinutes * 60000) : null,
        resolution: null,
        cancellationReason: null,
        resolvedAt: null,
        autoCloseAt: null,
        closedAt: null,
        cancelledAt: null,
      });
      await manager.save(ticket);
      await this.ticketEventsService.record(
        manager,
        ticket,
        user.id,
        TicketEventType.CREATED,
        null,
        { status: ticket.status },
        null,
        false,
      );
      if (policy)
        await this.ticketEventsService.record(manager, ticket, user.id, TicketEventType.SLA_APPLIED, null, {
          slaPolicyId: policy.id,
          slaResolutionMinutes: ticket.slaResolutionMinutes,
          slaDueAt: ticket.slaDueAt,
        });
      return this.response(manager, ticket);
    });
  }

  async findAll(query: TicketQueryDto, user: User) {
    if (query.createdFrom && query.createdTo && new Date(query.createdFrom) > new Date(query.createdTo)) {
      throw new BadRequestException('createdFrom must be before createdTo');
    }
    const now = new Date();
    const builder = this.dataSource
      .getRepository(Ticket)
      .createQueryBuilder('ticket')
      .leftJoinAndSelect('ticket.slaPauses', 'pause', 'pause."endedAt" IS NULL')
      .setParameter('now', now);
    if (!this.ticketAccessService.isAdmin(user)) {
      const scope = await this.ticketAccessService.scope(this.dataSource.manager, user);
      builder.andWhere(
        new Brackets((where) => {
          where.where('ticket.requesterId = :actorId', { actorId: user.id });
          if (this.ticketAccessService.can(user, Action.Read, 'ticket_support') && scope.branches.length) {
            if (this.ticketAccessService.can(user, Action.Manage, 'ticket_support')) {
              where.orWhere('ticket.branchId IN (:...branches)', { branches: scope.branches });
            } else if (scope.teams.length) {
              where.orWhere('(ticket.branchId IN (:...branches) AND ticket.teamId IN (:...teams))', {
                branches: scope.branches,
                teams: scope.teams,
              });
            }
          }
        }),
      );
    }
    for (const field of ['status', 'priority', 'teamId', 'assignedToId', 'requesterId', 'branchId', 'categoryId'] as const) {
      if (query[field] !== undefined) builder.andWhere(`ticket.${field} = :${field}`, { [field]: query[field] });
    }
    if (query.unassigned !== undefined) builder.andWhere(`ticket.assignedToId IS ${query.unassigned ? '' : 'NOT '}NULL`);
    if (query.search)
      builder.andWhere('(ticket.title ILIKE :search OR ticket.description ILIKE :search OR CAST(ticket.number AS TEXT) ILIKE :search)', {
        search: `%${query.search}%`,
      });
    if (query.createdFrom) builder.andWhere('ticket.createdAt >= :createdFrom', { createdFrom: query.createdFrom });
    if (query.createdTo) builder.andWhere('ticket.createdAt <= :createdTo', { createdTo: query.createdTo });
    if (query.isOverdue !== undefined) builder.andWhere(`(${overdueExpression}) = :isOverdue`, { isOverdue: query.isOverdue });
    const [tickets, total] = await builder
      .orderBy('ticket.createdAt', 'DESC')
      .addOrderBy('ticket.id', 'DESC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return new PagedResponseDto(
      tickets.map((ticket) => this.serialize(ticket, ticket.slaPauses[0] ?? null, now)),
      query.page,
      query.pageSize,
      total,
    );
  }

  findOne(id: string, user: User) {
    return this.withTicket(id, user, (manager, ticket) => this.response(manager, ticket), false);
  }

  update(id: string, updateTicketDto: UpdateTicketDto, user: User) {
    this.requireChanges(updateTicketDto);
    return this.withTicket(id, user, async (manager, ticket) => {
      this.requireMutable(ticket);
      if (ticket.requesterId !== user.id || ticket.status !== TicketStatus.OPEN)
        await this.ticketAccessService.requireSupport(manager, user, ticket);
      if (updateTicketDto.categoryId) await this.category(manager, updateTicketDto.categoryId);
      const previousCategory = ticket.categoryId;
      if (updateTicketDto.title !== undefined) ticket.title = updateTicketDto.title;
      if (updateTicketDto.description !== undefined) ticket.description = updateTicketDto.description;
      if (updateTicketDto.categoryId !== undefined) ticket.categoryId = updateTicketDto.categoryId;
      await manager.save(ticket);
      if (ticket.categoryId !== previousCategory)
        await this.ticketEventsService.record(
          manager,
          ticket,
          user.id,
          TicketEventType.CATEGORY_CHANGED,
          { categoryId: previousCategory },
          { categoryId: ticket.categoryId },
        );
      return this.response(manager, ticket);
    });
  }

  assign(id: string, ticketAssignmentDto: TicketAssignmentDto, user: User) {
    this.requireChanges(ticketAssignmentDto);
    return this.withTicket(id, user, async (manager, ticket) => {
      await this.ticketAccessService.requireSupport(manager, user, ticket);
      this.requireMutable(ticket);
      const oldTeamId = ticket.teamId;
      const oldAssigneeId = ticket.assignedToId;
      const teamId = ticketAssignmentDto.teamId !== undefined ? ticketAssignmentDto.teamId : ticket.teamId;
      if (teamId) await this.team(manager, teamId, true);
      let assignedToId = ticketAssignmentDto.assignedToId !== undefined ? ticketAssignmentDto.assignedToId : ticket.assignedToId;
      if (ticketAssignmentDto.assignedToId === undefined && teamId !== ticket.teamId && assignedToId) {
        if (!teamId || !(await manager.existsBy(SupportTeamMember, { teamId, userId: assignedToId }))) assignedToId = null;
      }
      if (assignedToId) await this.requireMember(manager, teamId, assignedToId);
      ticket.teamId = teamId;
      ticket.assignedToId = assignedToId;
      if (!assignedToId && [TicketStatus.IN_PROGRESS, TicketStatus.PENDING].includes(ticket.status)) {
        await this.ticketSlaService.close(manager, ticket, user.id, new Date(), true);
        ticket.pendingReason = null;
        await this.ticketEventsService.status(manager, ticket, user.id, TicketStatus.OPEN);
      }
      if (oldTeamId !== teamId)
        await this.ticketEventsService.record(manager, ticket, user.id, TicketEventType.TEAM_CHANGED, { teamId: oldTeamId }, { teamId });
      if (oldAssigneeId !== assignedToId)
        await this.ticketEventsService.record(
          manager,
          ticket,
          user.id,
          TicketEventType.ASSIGNEE_CHANGED,
          { assignedToId: oldAssigneeId },
          { assignedToId },
        );
      await manager.save(ticket);
      return this.response(manager, ticket);
    });
  }

  priority(id: string, changeTicketPriorityDto: ChangeTicketPriorityDto, user: User) {
    return this.withTicket(id, user, async (manager, ticket) => {
      await this.ticketAccessService.requireSupport(manager, user, ticket);
      this.requireMutable(ticket);
      const previous = ticket.priority;
      ticket.priority = changeTicketPriorityDto.priority;
      if (previous !== ticket.priority) {
        await manager.save(ticket);
        await this.ticketEventsService.record(
          manager,
          ticket,
          user.id,
          TicketEventType.PRIORITY_CHANGED,
          { priority: previous },
          { priority: ticket.priority },
          changeTicketPriorityDto.reason,
        );
      }
      return this.response(manager, ticket);
    });
  }

  async withTicket<T>(id: string, user: User, operation: (manager: EntityManager, ticket: Ticket) => Promise<T>, lock = true): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      const ticket = await this.find(manager, id, lock);
      await this.ticketAccessService.requireTicket(manager, user, ticket);
      return operation(manager, ticket);
    });
  }

  async find(manager: EntityManager, id: string, lock = false): Promise<Ticket> {
    const ticket = await manager.findOne(Ticket, { where: { id }, ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}) });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return ticket;
  }

  requireMutable(ticket: Ticket): void {
    if ([TicketStatus.CLOSED, TicketStatus.CANCELLED].includes(ticket.status)) throw new ConflictException('Ticket is read-only');
  }

  async requireAssignment(manager: EntityManager, ticket: Ticket) {
    if (!ticket.teamId || !ticket.assignedToId) throw new ConflictException('Ticket requires a team and assignee');
    await this.team(manager, ticket.teamId);
    await this.requireMember(manager, ticket.teamId, ticket.assignedToId);
  }

  async response(manager: EntityManager, ticket: Ticket) {
    const pause = ticket.slaPolicyId ? await manager.findOneBy(TicketSlaPause, { ticketId: ticket.id, endedAt: IsNull() }) : null;
    return this.serialize(ticket, pause);
  }

  private serialize(ticket: Ticket, pause: TicketSlaPause | null, now = new Date()) {
    return {
      id: ticket.id,
      number: ticket.number,
      title: ticket.title,
      description: ticket.description,
      requesterId: ticket.requesterId,
      branchId: ticket.branchId,
      teamId: ticket.teamId,
      assignedToId: ticket.assignedToId,
      categoryId: ticket.categoryId,
      relatedTicketId: ticket.relatedTicketId,
      status: ticket.status,
      pendingReason: ticket.pendingReason,
      priority: ticket.priority,
      resolution: ticket.resolution,
      cancellationReason: ticket.cancellationReason,
      resolvedAt: ticket.resolvedAt,
      autoCloseAt: ticket.autoCloseAt,
      closedAt: ticket.closedAt,
      cancelledAt: ticket.cancelledAt,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
      slaPolicyId: ticket.slaPolicyId,
      slaResolutionMinutes: ticket.slaResolutionMinutes,
      slaDueAt: ticket.slaDueAt,
      ...slaIndicators(ticket, pause, now),
    };
  }

  private async category(manager: EntityManager, id: string) {
    const category = await manager.findOne(TicketCategory, { where: { id }, lock: { mode: 'pessimistic_read' } });
    if (!category) throw new NotFoundException('Category not found');
    if (!category.isActive) throw new ConflictException('Category is inactive');
    return category;
  }

  private async team(manager: EntityManager, id: string, requireActive = false) {
    const team = await manager.findOne(SupportTeam, { where: { id }, lock: { mode: 'pessimistic_read' } });
    if (!team) throw new NotFoundException('Team not found');
    if (requireActive && !team.isActive) throw new ConflictException('Team is inactive');
    return team;
  }

  private async requireMember(manager: EntityManager, teamId: string | null, userId: string) {
    if (!teamId || !(await manager.existsBy(SupportTeamMember, { teamId, userId })) || !(await manager.existsBy(User, { id: userId }))) {
      throw new ConflictException('Assignee must be an active user belonging to the team');
    }
  }

  private requireChanges(dto: object) {
    if (!Object.values(dto).some((value) => value !== undefined)) throw new BadRequestException('At least one field is required');
  }
}
