import { UserOptionsService } from 'src/users/user-options.service';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { CurrentUserService } from 'src/auth/current-user/current-user.service';
import { CatalogQueryDto } from 'src/common/dto/page-query.dto';
import { SupportTeam } from './entities/support-team.entity';
import { SupportTeamMember } from './entities/support-team-member.entity';
import { SupportTeamsService } from './support-teams.service';

describe('Support team rules', () => {
  let service: SupportTeamsService;
  const findOne = jest.fn();
  const findOneBy = jest.fn();
  const exists = jest.fn();
  const save = jest.fn();
  const can = jest.fn();
  const loadEligibleMember = jest.fn();
  const manager = { findOne, findOneBy, exists, save } as unknown as EntityManager;

  beforeEach(() => {
    jest.clearAllMocks();
    can.mockReturnValue(true);
    service = new SupportTeamsService(
      {} as Repository<SupportTeam>,
      {} as Repository<SupportTeamMember>,
      { transaction: (operation: (manager: EntityManager) => Promise<unknown>) => operation(manager) } as unknown as DataSource,
      { can } as unknown as CurrentUserService,
      { loadEligibleMember } as unknown as UserOptionsService,
    );
  });

  it('rejects empty updates', async () => {
    await expect(service.update('team', {})).rejects.toThrow(BadRequestException);
  });

  it('does not expose inactive teams without administrative permission', async () => {
    can.mockReturnValue(false);
    await expect(service.findAll(plainToInstance(CatalogQueryDto, { isActive: false }))).rejects.toThrow(ForbiddenException);
  });

  it('keeps a member while nonterminal tickets are assigned', async () => {
    findOne.mockResolvedValue({ id: 'team', isActive: true });
    exists.mockResolvedValue(true);
    await expect(service.removeMember('team', 'agent')).rejects.toThrow(ConflictException);
  });

  it('adding an existing member succeeds without inserting a duplicate', async () => {
    findOne.mockResolvedValue({ id: 'team', isActive: true });
    loadEligibleMember.mockResolvedValue({ id: 'agent', name: 'Agent' });
    findOneBy.mockResolvedValue({ teamId: 'team', userId: 'agent' });
    await expect(service.addMember('team', 'agent')).resolves.toEqual({ teamId: 'team', userId: 'agent', name: 'Agent' });
    expect(save).not.toHaveBeenCalled();
  });
});
