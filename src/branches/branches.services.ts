import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Not, QueryFailedError, Repository } from 'typeorm';
import { User } from 'src/users/entity/user.entity';
import { Branches } from './branches.entity';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';

@Injectable()
export class BranchesService {
  constructor(
    @InjectRepository(Branches) private readonly branchesRepository: Repository<Branches>,
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

  private async requireAdministration(user: User) {
    const actor = await this.userRepository.findOne({ where: { id: user.id }, relations: { branches: true } });
    if (!actor?.branches.some((branch) => branch.name === process.env.ADMIN_BRANCH && !!process.env.ADMIN_BRANCH)) {
      throw new ForbiddenException('Administrative branch membership is required');
    }
  }

  async createBranch(dto: CreateBranchDto, user: User) {
    await this.requireAdministration(user);
    try {
      return await this.branchesRepository.save(this.branchesRepository.create(dto));
    } catch (error) {
      this.handleConflict(error);
    }
  }

  async updateBranch(id: string, dto: UpdateBranchDto, user: User) {
    await this.requireAdministration(user);
    if (!Object.values(dto).some((value) => value !== undefined)) throw new BadRequestException('At least one field is required');
    try {
      return await this.dataSource.transaction(async (manager) => {
        const branch = await manager.findOne(Branches, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!branch) throw new NotFoundException('Branch not found');
        if (dto.name !== undefined && dto.name !== branch.name && branch.name === process.env.ADMIN_BRANCH) {
          throw new ConflictException('The administrative branch cannot be renamed');
        }
        if (dto.name !== undefined) branch.name = dto.name;
        if (dto.address !== undefined) branch.address = dto.address;
        return manager.save(branch);
      });
    } catch (error) {
      this.handleConflict(error);
    }
  }

  listBranches() {
    return this.branchesRepository.find({
      where: { name: Not(process.env.ADMIN_BRANCH!) },
      select: { id: true, name: true, address: true },
    });
  }

  async listAllBranches(user: User) {
    await this.requireAdministration(user);
    return this.branchesRepository.find({ select: { id: true, name: true, address: true } });
  }

  private handleConflict(error: unknown): never {
    if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
      throw new ConflictException('Branch name already exists');
    }
    throw error;
  }
}
