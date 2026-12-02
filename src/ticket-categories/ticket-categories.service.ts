import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, QueryFailedError, Repository } from 'typeorm';
import { CaslAbilityFactory } from 'src/casl/casl-ability.factory';
import { Action } from 'src/casl/enums/casl-action';
import { CatalogQueryDto } from 'src/common/dto/page-query.dto';
import { PagedResponseDto } from 'src/common/dto/paged-response.dto';
import { SupportTeam } from 'src/support-teams/entities/support-team.entity';
import { TicketCategory } from 'src/tickets/entities/ticket-category.entity';
import { User } from 'src/users/entity/user.entity';
import { CreateTicketCategoryDto } from './dto/create-ticket-category.dto';
import { UpdateTicketCategoryDto } from './dto/update-ticket-category.dto';

@Injectable()
export class TicketCategoriesService {
  constructor(
    @InjectRepository(TicketCategory)
    private readonly ticketCategoriesRepository: Repository<TicketCategory>,
    private readonly dataSource: DataSource,
    private readonly caslAbilityFactory: CaslAbilityFactory,
  ) {}

  async findAll(query: CatalogQueryDto, user: User) {
    const ability = this.caslAbilityFactory.createForUser(user);
    const canManage = ability.can(Action.Manage, 'manage') || ability.can(Action.Update, 'ticket_category');
    if (query.isActive === false && !canManage) throw new ForbiddenException('Inactive categories require administration');
    const isActive = canManage ? query.isActive : true;
    const [categories, total] = await this.ticketCategoriesRepository.findAndCount({
      where: isActive === undefined ? {} : { isActive },
      order: { name: 'ASC', id: 'ASC' },
      skip: query.skip,
      take: query.pageSize,
    });
    return new PagedResponseDto(
      categories.map((category) => this.toResponse(category)),
      query.page,
      query.pageSize,
      total,
    );
  }

  async findOne(id: string, user: User) {
    const category = await this.ticketCategoriesRepository.findOneBy({ id });
    if (!category) throw new NotFoundException('Category not found');
    const ability = this.caslAbilityFactory.createForUser(user);
    if (!category.isActive && !ability.can(Action.Manage, 'manage') && !ability.can(Action.Update, 'ticket_category')) {
      throw new ForbiddenException('Inactive categories require administration');
    }
    return this.toResponse(category);
  }

  async create(createTicketCategoryDto: CreateTicketCategoryDto) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.validateReferences(manager, createTicketCategoryDto);
        const category = new TicketCategory();
        category.name = createTicketCategoryDto.name;
        category.description = createTicketCategoryDto.description ?? null;
        category.parentId = createTicketCategoryDto.parentId ?? null;
        category.defaultTeamId = createTicketCategoryDto.defaultTeamId ?? null;
        category.isActive = createTicketCategoryDto.isActive ?? true;
        return this.toResponse(await manager.save(category));
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('Category name already exists');
      }
      throw error;
    }
  }

  async update(id: string, updateTicketCategoryDto: UpdateTicketCategoryDto) {
    if (!Object.values(updateTicketCategoryDto).some((value) => value !== undefined))
      throw new BadRequestException('At least one field is required');
    try {
      return await this.dataSource.transaction(async (manager) => {
        // Concurrent parent changes must not introduce a hierarchy cycle.
        await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['ticket-category-hierarchy']);
        const category = await manager.findOne(TicketCategory, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!category) throw new NotFoundException('Category not found');
        await this.validateReferences(manager, updateTicketCategoryDto, id);
        if (updateTicketCategoryDto.name !== undefined) category.name = updateTicketCategoryDto.name;
        if (updateTicketCategoryDto.description !== undefined) category.description = updateTicketCategoryDto.description;
        if (updateTicketCategoryDto.parentId !== undefined) category.parentId = updateTicketCategoryDto.parentId;
        if (updateTicketCategoryDto.defaultTeamId !== undefined) category.defaultTeamId = updateTicketCategoryDto.defaultTeamId;
        if (updateTicketCategoryDto.isActive !== undefined) category.isActive = updateTicketCategoryDto.isActive;
        return this.toResponse(await manager.save(category));
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('Category name already exists');
      }
      throw error;
    }
  }

  private async validateReferences(manager: EntityManager, updateTicketCategoryDto: UpdateTicketCategoryDto, id?: string) {
    if (updateTicketCategoryDto.defaultTeamId) {
      const team = await manager.findOneBy(SupportTeam, { id: updateTicketCategoryDto.defaultTeamId });
      if (!team) throw new NotFoundException('Default team not found');
      if (!team.isActive) throw new ConflictException('Default team is inactive');
    }
    let parentId = updateTicketCategoryDto.parentId;
    const visited = new Set(id ? [id] : []);
    let firstParent = true;
    while (parentId) {
      if (visited.has(parentId)) throw new ConflictException('Category hierarchy cannot contain cycles');
      visited.add(parentId);
      const parent = await manager.findOneBy(TicketCategory, { id: parentId });
      if (!parent) throw new NotFoundException('Parent category not found');
      if (firstParent && !parent.isActive) throw new ConflictException('Parent category is inactive');
      firstParent = false;
      parentId = parent.parentId;
    }
  }

  private toResponse(category: TicketCategory) {
    return {
      id: category.id,
      name: category.name,
      description: category.description,
      parentId: category.parentId,
      defaultTeamId: category.defaultTeamId,
      isActive: category.isActive,
      createdAt: category.createdAt,
      updatedAt: category.updatedAt,
    };
  }
}
