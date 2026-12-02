import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, EntityTarget, FindOptionsWhere, In, Not, QueryFailedError } from 'typeorm';
import { Action } from 'src/casl/enums/casl-action';
import { Subjects } from 'src/casl/enums/casl-subject';
import { CatalogQueryDto, PageQueryDto } from 'src/common/dto/page-query.dto';
import { PagedResponseDto } from 'src/common/dto/paged-response.dto';
import { HelpdeskAccessService } from 'src/common/helpdesk-access.service';
import { SupportTeam } from 'src/support-teams/entities/support-team.entity';
import { SupportTeamMember } from 'src/support-teams/entities/support-team-member.entity';
import { TicketCategory } from 'src/tickets/entities/ticket-category.entity';
import { Ticket } from 'src/tickets/entities/ticket.entity';
import { TicketStatus } from 'src/tickets/enums/ticket-status';
import { SlaPolicy } from 'src/sla/entities/sla-policy.entity';
import { User } from 'src/users/entity/user.entity';
import {
  CreateSupportTeamDto,
  UpdateSupportTeamDto,
  CreateTicketCategoryDto,
  UpdateTicketCategoryDto,
  CreateSlaPolicyDto,
  UpdateSlaPolicyDto,
  SlaPolicyQueryDto,
} from './dto/catalog.dto';

type Catalog = SupportTeam | TicketCategory | SlaPolicy;

@Injectable()
export class CatalogsService {
  constructor(
    private readonly source: DataSource,
    private readonly access: HelpdeskAccessService,
  ) {}

  async list<T extends Catalog>(
    target: EntityTarget<T>,
    subject: Subjects,
    query: CatalogQueryDto,
    user: User,
    extra: FindOptionsWhere<T> = {},
  ) {
    this.access.require(user, Action.Read, subject);
    const administrative = this.access.can(user, Action.Update, subject);
    if (query.isActive === false && !administrative) throw new ForbiddenException('Inactive records require administration');
    const isActive = administrative ? query.isActive : true;
    const repository = this.source.getRepository(target);
    const where = { ...extra, ...(isActive !== undefined ? { isActive } : {}) } as FindOptionsWhere<T>;
    const [items, total] = await repository.findAndCount({
      where,
      order: { name: 'ASC', id: 'ASC' } as never,
      skip: query.skip,
      take: query.pageSize,
    });
    return new PagedResponseDto(
      items.map((item) => this.response(item)),
      query.page,
      query.pageSize,
      total,
    );
  }

  listPolicies(query: SlaPolicyQueryDto, user: User) {
    return this.list(SlaPolicy, 'sla_policy', query, user, query.priority === undefined ? {} : { priority: query.priority });
  }

  async get<T extends Catalog>(target: EntityTarget<T>, subject: Subjects, id: string, user: User) {
    this.access.require(user, Action.Read, subject);
    const entity = await this.find(this.source.manager, target, id);
    if (!entity.isActive && !this.access.can(user, Action.Update, subject))
      throw new ForbiddenException('Inactive records require administration');
    return this.response(entity);
  }

  createTeam(dto: CreateSupportTeamDto, user: User) {
    this.access.require(user, Action.Create, 'support_team');
    return this.write(async (manager) => this.response(await manager.save(SupportTeam, manager.create(SupportTeam, dto))));
  }

  updateTeam(id: string, dto: UpdateSupportTeamDto, user: User) {
    this.access.require(user, Action.Update, 'support_team');
    this.requireChanges(dto);
    return this.write(async (manager) => {
      const entity = await this.find(manager, SupportTeam, id, true);
      Object.assign(entity, dto);
      return this.response(await manager.save(entity));
    });
  }

  createCategory(dto: CreateTicketCategoryDto, user: User) {
    this.access.require(user, Action.Create, 'ticket_category');
    return this.write(async (manager) => {
      await this.categoryReferences(manager, dto);
      return this.response(await manager.save(TicketCategory, manager.create(TicketCategory, dto)));
    });
  }

  updateCategory(id: string, dto: UpdateTicketCategoryDto, user: User) {
    this.access.require(user, Action.Update, 'ticket_category');
    this.requireChanges(dto);
    return this.write(async (manager) => {
      // Serialize hierarchy changes so concurrent moves cannot introduce a cycle.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['ticket-category-hierarchy']);
      const entity = await this.find(manager, TicketCategory, id, true);
      await this.categoryReferences(manager, dto, id);
      Object.assign(entity, dto);
      return this.response(await manager.save(entity));
    });
  }

  createPolicy(dto: CreateSlaPolicyDto, user: User) {
    this.access.require(user, Action.Create, 'sla_policy');
    return this.write(async (manager) => this.response(await manager.save(SlaPolicy, manager.create(SlaPolicy, dto))));
  }

  updatePolicy(id: string, dto: UpdateSlaPolicyDto, user: User) {
    this.access.require(user, Action.Update, 'sla_policy');
    this.requireChanges(dto);
    return this.write(async (manager) => {
      const entity = await this.find(manager, SlaPolicy, id, true);
      Object.assign(entity, dto);
      return this.response(await manager.save(entity));
    });
  }

  async members(teamId: string, query: PageQueryDto, user: User) {
    await this.get(SupportTeam, 'support_team', teamId, user);
    const [items, total] = await this.source
      .getRepository(SupportTeamMember)
      .createQueryBuilder('member')
      .innerJoinAndSelect('member.user', 'user')
      .where('member.teamId = :teamId', { teamId })
      .orderBy('user.name', 'ASC')
      .addOrderBy('member.userId', 'ASC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return new PagedResponseDto(
      items.map((member) => ({ teamId, userId: member.userId, name: member.user.name })),
      query.page,
      query.pageSize,
      total,
    );
  }

  addMember(teamId: string, userId: string, user: User) {
    this.access.require(user, Action.Update, 'support_team');
    return this.write(async (manager) => {
      const team = await this.find(manager, SupportTeam, teamId, true);
      if (!team.isActive) throw new ConflictException('Team is inactive');
      const member = await manager.findOne(User, { where: { id: userId } });
      if (!member) throw new NotFoundException('User not found');
      const existing = await manager.findOneBy(SupportTeamMember, { teamId, userId });
      if (!existing) await manager.save(SupportTeamMember, manager.create(SupportTeamMember, { teamId, userId }));
      return { teamId, userId, name: member.name };
    });
  }

  removeMember(teamId: string, userId: string, user: User) {
    this.access.require(user, Action.Delete, 'support_team');
    return this.write(async (manager) => {
      await this.find(manager, SupportTeam, teamId, true);
      const assigned = await manager.exists(Ticket, {
        where: { teamId, assignedToId: userId, status: Not(In([TicketStatus.CLOSED, TicketStatus.CANCELLED])) },
      });
      if (assigned) throw new ConflictException('Transfer assigned tickets before removing this member');
      const member = await manager.findOneBy(SupportTeamMember, { teamId, userId });
      if (member) await manager.remove(member);
    });
  }

  private async categoryReferences(manager: EntityManager, dto: UpdateTicketCategoryDto, id?: string) {
    if (dto.defaultTeamId) {
      const team = await this.find(manager, SupportTeam, dto.defaultTeamId);
      if (!team.isActive) throw new ConflictException('Default team is inactive');
    }
    let parentId = dto.parentId;
    const visited = new Set(id ? [id] : []);
    let first = true;
    while (parentId) {
      if (visited.has(parentId)) throw new ConflictException('Category hierarchy cannot contain cycles');
      visited.add(parentId);
      const parent = await this.find(manager, TicketCategory, parentId);
      if (first && !parent.isActive) throw new ConflictException('Parent category is inactive');
      first = false;
      parentId = parent.parentId;
    }
  }

  private async find<T extends Catalog>(manager: EntityManager, target: EntityTarget<T>, id: string, lock = false): Promise<T> {
    const entity = await manager
      .getRepository(target)
      .findOne({ where: { id } as FindOptionsWhere<T>, ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}) });
    if (!entity) throw new NotFoundException('Catalog record not found');
    return entity;
  }

  private response<T extends Catalog>(entity: T): Omit<T, 'deletedAt'> {
    const response = { ...entity };
    delete (response as Partial<T>).deletedAt;
    return response;
  }

  private requireChanges(dto: object): void {
    if (!Object.values(dto).some((value) => value !== undefined)) throw new BadRequestException('At least one field is required');
  }

  private async write<T>(operation: (manager: EntityManager) => Promise<T>): Promise<T> {
    try {
      return await this.source.transaction(operation);
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('A catalog record with this name already exists');
      }
      throw error;
    }
  }
}
