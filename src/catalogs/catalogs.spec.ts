import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource, EntityManager } from 'typeorm';
import { HelpdeskAccessService } from 'src/common/helpdesk-access.service';
import { CatalogQueryDto } from 'src/common/dto/page-query.dto';
import { User } from 'src/users/entity/user.entity';
import { SupportTeam } from 'src/support-teams/entities/support-team.entity';
import { CatalogsService } from './catalogs.service';
import { CreateSlaPolicyDto, UpdateSupportTeamDto, UpdateTicketCategoryDto } from './dto/catalog.dto';

describe('Catalog validation', () => {
  it('parses false explicitly and rejects invalid booleans and pagination', async () => {
    const query = plainToInstance(CatalogQueryDto, { isActive: 'false', page: '2', pageSize: '5' });
    expect(await validate(query)).toHaveLength(0);
    expect(query.isActive).toBe(false);
    expect(query.skip).toBe(5);
    for (const value of [{ isActive: 'no' }, { page: '0' }, { pageSize: '101' }]) {
      expect((await validate(plainToInstance(CatalogQueryDto, value))).length).toBeGreaterThan(0);
    }
  });

  it('allows clearing nullable fields but rejects null names and inactive flags', async () => {
    expect(
      await validate(plainToInstance(UpdateTicketCategoryDto, { parentId: null, defaultTeamId: null, description: null })),
    ).toHaveLength(0);
    expect((await validate(plainToInstance(UpdateSupportTeamDto, { name: null, isActive: null }))).length).toBeGreaterThan(0);
    expect(
      (await validate(plainToInstance(CreateSlaPolicyDto, { name: 'SLA', priority: 'high', resolutionMinutes: 0 }))).length,
    ).toBeGreaterThan(0);
  });
});

describe('Catalog rules', () => {
  const user = { id: 'actor' } as User;
  let service: CatalogsService;
  const findOne = jest.fn();
  const exists = jest.fn();
  const findOneBy = jest.fn();
  const save = jest.fn();
  const manager = {
    getRepository: () => ({ findOne }),
    findOne,
    findOneBy,
    exists,
    save,
    query: jest.fn().mockResolvedValue([]),
  } as unknown as EntityManager;
  const can = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    can.mockReturnValue(true);
    service = new CatalogsService(
      { manager, transaction: (operation: (manager: EntityManager) => Promise<unknown>) => operation(manager) } as unknown as DataSource,
      { require: jest.fn(), can } as unknown as HelpdeskAccessService,
    );
  });

  it('rejects empty updates', () => {
    expect(() => service.updateTeam('team', {}, user)).toThrow(BadRequestException);
  });

  it('rejects a hierarchy cycle before saving', async () => {
    findOne
      .mockResolvedValueOnce({ id: 'child', isActive: true })
      .mockResolvedValueOnce({ id: 'parent', parentId: 'child', isActive: true });
    await expect(service.updateCategory('child', { parentId: 'parent' }, user)).rejects.toThrow(ConflictException);
    expect(save).not.toHaveBeenCalled();
  });

  it('does not expose inactive catalogs without administrative permission', async () => {
    can.mockReturnValue(false);
    await expect(service.list(SupportTeam, 'support_team', plainToInstance(CatalogQueryDto, { isActive: false }), user)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('keeps a member while nonterminal tickets are assigned', async () => {
    findOne.mockResolvedValue({ id: 'team', isActive: true });
    exists.mockResolvedValue(true);
    await expect(service.removeMember('team', 'agent', user)).rejects.toThrow(ConflictException);
  });

  it('adding an existing member succeeds without inserting a duplicate', async () => {
    findOne.mockResolvedValueOnce({ id: 'team', isActive: true }).mockResolvedValueOnce({ id: 'agent', name: 'Agent' });
    findOneBy.mockResolvedValue({ teamId: 'team', userId: 'agent' });
    await expect(service.addMember('team', 'agent', user)).resolves.toEqual({ teamId: 'team', userId: 'agent', name: 'Agent' });
    expect(save).not.toHaveBeenCalled();
  });
});
