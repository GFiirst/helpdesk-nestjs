import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, FindOptionsWhere, QueryFailedError, Repository } from 'typeorm';
import { CaslAbilityFactory } from 'src/casl/casl-ability.factory';
import { Action } from 'src/casl/enums/casl-action';
import { PagedResponseDto } from 'src/common/dto/paged-response.dto';
import { User } from 'src/users/entity/user.entity';
import { SlaPolicy } from './entities/sla-policy.entity';
import { CreateSlaPolicyDto } from './dto/create-sla-policy.dto';
import { UpdateSlaPolicyDto } from './dto/update-sla-policy.dto';
import { SlaPolicyQueryDto } from './dto/sla-policy-query.dto';

@Injectable()
export class SlaPoliciesService {
  constructor(
    @InjectRepository(SlaPolicy)
    private readonly slaPoliciesRepository: Repository<SlaPolicy>,
    private readonly dataSource: DataSource,
    private readonly caslAbilityFactory: CaslAbilityFactory,
  ) {}

  async findAll(query: SlaPolicyQueryDto, user: User) {
    const ability = this.caslAbilityFactory.createForUser(user);
    const canManage = ability.can(Action.Manage, 'manage') || ability.can(Action.Update, 'sla_policy');
    if (query.isActive === false && !canManage) throw new ForbiddenException('Inactive SLA policies require administration');
    const where: FindOptionsWhere<SlaPolicy> = {};
    const isActive = canManage ? query.isActive : true;
    if (isActive !== undefined) where.isActive = isActive;
    if (query.priority !== undefined) where.priority = query.priority;
    const [policies, total] = await this.slaPoliciesRepository.findAndCount({
      where,
      order: { name: 'ASC', id: 'ASC' },
      skip: query.skip,
      take: query.pageSize,
    });
    return new PagedResponseDto(
      policies.map((policy) => this.toResponse(policy)),
      query.page,
      query.pageSize,
      total,
    );
  }

  async findOne(id: string, user: User) {
    const policy = await this.slaPoliciesRepository.findOneBy({ id });
    if (!policy) throw new NotFoundException('SLA policy not found');
    const ability = this.caslAbilityFactory.createForUser(user);
    if (!policy.isActive && !ability.can(Action.Manage, 'manage') && !ability.can(Action.Update, 'sla_policy')) {
      throw new ForbiddenException('Inactive SLA policies require administration');
    }
    return this.toResponse(policy);
  }

  async create(createSlaPolicyDto: CreateSlaPolicyDto) {
    const existingPolicy = await this.slaPoliciesRepository.findOneBy({ name: createSlaPolicyDto.name });
    if (existingPolicy) throw new ConflictException('SLA policy name already exists');
    const policy = new SlaPolicy();
    policy.name = createSlaPolicyDto.name;
    policy.priority = createSlaPolicyDto.priority;
    policy.resolutionMinutes = createSlaPolicyDto.resolutionMinutes;
    policy.isActive = createSlaPolicyDto.isActive ?? true;
    try {
      return this.toResponse(await this.slaPoliciesRepository.save(policy));
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('SLA policy name already exists');
      }
      throw error;
    }
  }

  async update(id: string, updateSlaPolicyDto: UpdateSlaPolicyDto) {
    if (!Object.values(updateSlaPolicyDto).some((value) => value !== undefined))
      throw new BadRequestException('At least one field is required');
    try {
      return await this.dataSource.transaction(async (manager) => {
        const policy = await manager.findOne(SlaPolicy, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!policy) throw new NotFoundException('SLA policy not found');
        if (updateSlaPolicyDto.name !== undefined) policy.name = updateSlaPolicyDto.name;
        if (updateSlaPolicyDto.priority !== undefined) policy.priority = updateSlaPolicyDto.priority;
        if (updateSlaPolicyDto.resolutionMinutes !== undefined) policy.resolutionMinutes = updateSlaPolicyDto.resolutionMinutes;
        if (updateSlaPolicyDto.isActive !== undefined) policy.isActive = updateSlaPolicyDto.isActive;
        return this.toResponse(await manager.save(policy));
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('SLA policy name already exists');
      }
      throw error;
    }
  }

  private toResponse(policy: SlaPolicy) {
    return {
      id: policy.id,
      name: policy.name,
      priority: policy.priority,
      resolutionMinutes: policy.resolutionMinutes,
      isActive: policy.isActive,
      createdAt: policy.createdAt,
      updatedAt: policy.updatedAt,
    };
  }
}
