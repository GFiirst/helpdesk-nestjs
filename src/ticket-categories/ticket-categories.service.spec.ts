import { ConflictException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { CurrentUserService } from 'src/auth/current-user/current-user.service';
import { CatalogQueryDto } from 'src/common/dto/page-query.dto';
import { TicketCategory } from 'src/tickets/entities/ticket-category.entity';
import { CreateSlaPolicyDto } from 'src/sla/dto/create-sla-policy.dto';
import { UpdateSupportTeamDto } from 'src/support-teams/dto/update-support-team.dto';
import { UpdateTicketCategoryDto } from './dto/update-ticket-category.dto';
import { TicketCategoriesService } from './ticket-categories.service';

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

describe('Category hierarchy', () => {
  it('rejects a hierarchy cycle before saving', async () => {
    const save = jest.fn();
    const manager = {
      query: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue({ id: 'child', isActive: true }),
      findOneBy: jest.fn().mockResolvedValue({ id: 'parent', parentId: 'child', isActive: true }),
      save,
    } as unknown as EntityManager;
    const service = new TicketCategoriesService(
      {} as Repository<TicketCategory>,
      { transaction: (operation: (manager: EntityManager) => Promise<unknown>) => operation(manager) } as unknown as DataSource,
      {} as CurrentUserService,
    );
    await expect(service.update('child', { parentId: 'parent' })).rejects.toThrow(ConflictException);
    expect(save).not.toHaveBeenCalled();
  });
});
