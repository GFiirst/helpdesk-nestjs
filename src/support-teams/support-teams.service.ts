import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Not, QueryFailedError, Repository } from 'typeorm';
import { CurrentUserService } from 'src/auth/current-user/current-user.service';
import { Action } from 'src/casl/enums/casl-action';
import { CatalogQueryDto, PageQueryDto } from 'src/common/dto/page-query.dto';
import { PagedResponseDto } from 'src/common/dto/paged-response.dto';
import { Ticket } from 'src/tickets/entities/ticket.entity';
import { TicketStatus } from 'src/tickets/enums/ticket-status';
import { UserOptionsService } from 'src/users/user-options.service';
import { UserOptionsQueryDto } from 'src/users/dto/user-options-query.dto';
import { SupportTeam } from './entities/support-team.entity';
import { SupportTeamMember } from './entities/support-team-member.entity';
import { CreateSupportTeamDto } from './dto/create-support-team.dto';
import { UpdateSupportTeamDto } from './dto/update-support-team.dto';

@Injectable()
export class SupportTeamsService {
  constructor(
    @InjectRepository(SupportTeam)
    private readonly supportTeamsRepository: Repository<SupportTeam>,
    @InjectRepository(SupportTeamMember)
    private readonly supportTeamMembersRepository: Repository<SupportTeamMember>,
    private readonly dataSource: DataSource,
    private readonly currentUserService: CurrentUserService,
    private readonly userOptionsService: UserOptionsService,
  ) {}

  async findAll(query: CatalogQueryDto) {
    const canManage = this.currentUserService.can(Action.Update, 'support_team');
    if (query.isActive === false && !canManage) throw new ForbiddenException('Inactive teams require administration');
    const isActive = canManage ? query.isActive : true;
    const [teams, total] = await this.supportTeamsRepository.findAndCount({
      where: isActive === undefined ? {} : { isActive },
      order: { name: 'ASC', id: 'ASC' },
      skip: query.skip,
      take: query.pageSize,
    });
    return new PagedResponseDto(
      teams.map((team) => this.toResponse(team)),
      query.page,
      query.pageSize,
      total,
    );
  }

  async findOne(id: string) {
    const team = await this.supportTeamsRepository.findOneBy({ id });
    if (!team) throw new NotFoundException('Team not found');
    if (!team.isActive && !this.currentUserService.can(Action.Update, 'support_team')) {
      throw new ForbiddenException('Inactive teams require administration');
    }
    return this.toResponse(team);
  }

  async create(createSupportTeamDto: CreateSupportTeamDto) {
    const existingTeam = await this.supportTeamsRepository.findOneBy({ name: createSupportTeamDto.name });
    if (existingTeam) throw new ConflictException('Team name already exists');
    const team = new SupportTeam();
    team.name = createSupportTeamDto.name;
    team.description = createSupportTeamDto.description ?? null;
    team.isActive = createSupportTeamDto.isActive ?? true;
    try {
      return this.toResponse(await this.supportTeamsRepository.save(team));
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('Team name already exists');
      }
      throw error;
    }
  }

  async update(id: string, updateSupportTeamDto: UpdateSupportTeamDto) {
    if (!Object.values(updateSupportTeamDto).some((value) => value !== undefined))
      throw new BadRequestException('At least one field is required');
    try {
      return await this.dataSource.transaction(async (manager) => {
        const team = await manager.findOne(SupportTeam, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!team) throw new NotFoundException('Team not found');
        if (updateSupportTeamDto.name !== undefined) team.name = updateSupportTeamDto.name;
        if (updateSupportTeamDto.description !== undefined) team.description = updateSupportTeamDto.description;
        if (updateSupportTeamDto.isActive !== undefined) team.isActive = updateSupportTeamDto.isActive;
        return this.toResponse(await manager.save(team));
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
        throw new ConflictException('Team name already exists');
      }
      throw error;
    }
  }

  async findMembers(teamId: string, query: PageQueryDto) {
    await this.findOne(teamId);
    const [members, total] = await this.supportTeamMembersRepository
      .createQueryBuilder('member')
      .innerJoinAndSelect('member.user', 'user')
      .where('member.teamId = :teamId', { teamId })
      .orderBy('user.name', 'ASC')
      .addOrderBy('member.userId', 'ASC')
      .skip(query.skip)
      .take(query.pageSize)
      .getManyAndCount();
    return new PagedResponseDto(
      members.map((member) => ({ teamId, userId: member.userId, name: member.user.name })),
      query.page,
      query.pageSize,
      total,
    );
  }

  async availableUsers(teamId: string, query: UserOptionsQueryDto) {
    this.currentUserService.require(Action.Update, 'support_team');
    const team = await this.findOne(teamId);
    if (!team.isActive) throw new ConflictException('Team is inactive');
    return this.userOptionsService.availableUsers(teamId, query, this.currentUserService);
  }

  async addMember(teamId: string, userId: string) {
    return this.dataSource.transaction(async (manager) => {
      const team = await manager.findOne(SupportTeam, { where: { id: teamId }, lock: { mode: 'pessimistic_write' } });
      if (!team) throw new NotFoundException('Team not found');
      if (!team.isActive) throw new ConflictException('Team is inactive');
      const user = await this.userOptionsService.loadEligibleMember(manager, userId, this.currentUserService);
      const existingMember = await manager.findOneBy(SupportTeamMember, { teamId, userId });
      if (!existingMember) {
        const member = new SupportTeamMember();
        member.teamId = teamId;
        member.userId = userId;
        await manager.save(member);
      }
      return { teamId, userId, name: user.name };
    });
  }

  async removeMember(teamId: string, userId: string) {
    return this.dataSource.transaction(async (manager) => {
      const team = await manager.findOne(SupportTeam, { where: { id: teamId }, lock: { mode: 'pessimistic_write' } });
      if (!team) throw new NotFoundException('Team not found');
      const hasAssignedTickets = await manager.exists(Ticket, {
        where: { teamId, assignedToId: userId, status: Not(In([TicketStatus.CLOSED, TicketStatus.CANCELLED])) },
      });
      if (hasAssignedTickets) throw new ConflictException('Transfer assigned tickets before removing this member');
      const member = await manager.findOneBy(SupportTeamMember, { teamId, userId });
      if (member) await manager.remove(member);
    });
  }

  private toResponse(team: SupportTeam) {
    return {
      id: team.id,
      name: team.name,
      description: team.description,
      isActive: team.isActive,
      createdAt: team.createdAt,
      updatedAt: team.updatedAt,
    };
  }
}
