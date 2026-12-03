import { ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { CurrentUserService } from 'src/auth/current-user/current-user.service';
import { CaslAbilityFactory } from 'src/casl/casl-ability.factory';
import { Action } from 'src/casl/enums/casl-action';
import { PagedResponseDto } from 'src/common/dto/paged-response.dto';
import { FieldEncryptionService } from 'src/security/field-encryption.service';
import { Branches } from 'src/branches/branches.entity';
import { SupportTeamMember } from 'src/support-teams/entities/support-team-member.entity';
import { User } from './entity/user.entity';
import { RequestersQueryDto, UserOptionsQueryDto } from './dto/user-options-query.dto';

@Injectable()
export class UserOptionsService {
  static readonly MAX_CANDIDATES = 10000;

  constructor(
    private readonly dataSource: DataSource,
    private readonly encryption: FieldEncryptionService,
    private readonly abilityFactory: CaslAbilityFactory,
  ) {}

  async requesters(query: RequestersQueryDto, actor: CurrentUserService) {
    actor.require(Action.Create, 'ticket_on_behalf');
    if (!actor.isAdmin && !actor.branchIds.includes(query.branchId)) throw new ForbiddenException('Branch is outside your scope');
    if (!(await this.dataSource.manager.existsBy(Branches, { id: query.branchId }))) throw new NotFoundException('Branch not found');
    return this.search(query, actor, undefined, query.branchId);
  }

  async availableUsers(teamId: string, query: UserOptionsQueryDto, actor: CurrentUserService) {
    actor.require(Action.Update, 'support_team');
    return this.search(query, actor, teamId);
  }

  requireEligibleMember(user: User, actor: CurrentUserService) {
    actor.require(Action.Update, 'support_team');
    const ability = this.abilityFactory.createForUser(user);
    const support = ability.can(Action.Manage, 'manage') || ability.can(Action.Update, 'ticket_support');
    if (!support || (!actor.isAdmin && !user.branches.some((branch) => actor.branchIds.includes(branch.id)))) {
      throw new ForbiddenException('User is outside your scope or is not eligible for support');
    }
  }

  private async search(query: UserOptionsQueryDto, actor: CurrentUserService, teamId?: string, branchId?: string) {
    const builder = this.dataSource.manager
      .createQueryBuilder(User, 'user')
      .innerJoinAndSelect('user.credential', 'credential')
      .leftJoinAndSelect('user.roles', 'role')
      .select(['user.id', 'user.name', 'credential.id', 'credential.emailEncrypted', 'role.id', 'role.role']);
    if (branchId || !actor.isAdmin) {
      const branchIds = branchId ? [branchId] : actor.branchIds;
      if (!branchIds.length) return new PagedResponseDto([], query.page, query.pageSize, 0);
      builder.innerJoin('user.branches', 'branch', 'branch.id IN (:...branchIds)', { branchIds });
    }
    if (teamId) {
      builder.andWhere(
        (qb) => {
          const member = qb
            .subQuery()
            .select('1')
            .from(SupportTeamMember, 'member')
            .where('member.userId = user.id')
            .andWhere('member.teamId = :teamId')
            .getQuery();
          return `NOT EXISTS ${member}`;
        },
        { teamId },
      );
      builder
        .innerJoin('user.roles', 'eligibleRole')
        .innerJoin('eligibleRole.permissions', 'permission')
        .andWhere(
          '((permission.subject = :support AND permission.action IN (:...supportActions)) OR (permission.subject = :global AND permission.action = :manage))',
          {
            support: 'ticket_support',
            supportActions: [Action.Update, Action.Manage],
            global: 'manage',
            manage: Action.Manage,
          },
        );
    }
    const candidates = await builder
      .orderBy('user.name', 'ASC')
      .addOrderBy('user.id', 'ASC')
      .take(UserOptionsService.MAX_CANDIDATES + 1)
      .getMany();
    if (candidates.length > UserOptionsService.MAX_CANDIDATES) {
      throw new UnprocessableEntityException('The authorized directory exceeds 10000 users; an indexed search is required');
    }
    const search = query.search?.toLowerCase() ?? '';
    const matches = candidates
      .map((user) => ({
        id: user.id,
        name: user.name,
        email: this.encryption.decrypt(user.credential.emailEncrypted),
        roles: user.roles.map((role) => role.role),
      }))
      .filter((user) => user.name.toLowerCase().includes(search) || user.email.toLowerCase().includes(search));
    return new PagedResponseDto(matches.slice(query.skip, query.skip + query.pageSize), query.page, query.pageSize, matches.length);
  }

  async loadEligibleMember(manager: EntityManager, userId: string, actor: CurrentUserService) {
    const user = await manager.findOne(User, {
      where: { id: userId },
      relations: { branches: true, roles: { permissions: true }, credential: true },
    });
    if (!user?.credential) throw new NotFoundException('User not found');
    this.requireEligibleMember(user, actor);
    return user;
  }
}
