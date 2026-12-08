import { CurrentUserService } from 'src/auth/current-user/current-user.service';
import { Action } from 'src/casl/enums/casl-action';
import { UpdateSelfProfileDto } from './dto/update-self-profile.dto';
import { RefreshToken } from 'src/auth/entities/refresh-token.entity';
import { TokenStatus } from 'src/auth/enums/token-status';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  ForbiddenException,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Credential } from '../auth/entities/credential.entity';
import { DataSource, In, QueryFailedError, Repository } from 'typeorm';
import { CreateUserDto } from './dto/create-user.dto';
import * as bcrypt from 'bcrypt';
import { Roles } from 'src/roles/roles.entity';
import { UserRoles } from 'src/roles/enums/user-roles';
import { User } from './entity/user.entity';
import { Branches } from 'src/branches/branches.entity';
import { FieldEncryptionService } from 'src/security/field-encryption.service';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(Credential)
    private credentialRepository: Repository<Credential>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly fieldEncryptionService: FieldEncryptionService,
  ) {}

  async createUser(dto: CreateUserDto, roleName: UserRoles, actor: CurrentUserService) {
    actor.require(Action.Create, 'user');
    const isAdmin = actor.roles.includes(UserRoles.ADMIN);
    const isManager = actor.roles.includes(UserRoles.MANAGER);
    if (!isAdmin && (!isManager || ![UserRoles.USER, UserRoles.AGENT].includes(roleName))) {
      throw new ForbiddenException('You cannot provision this role');
    }
    if (!isAdmin && dto.branches.some((id) => !actor.branchIds.includes(id))) {
      throw new ForbiddenException('Branch is outside your scope');
    }
    this.logger.log('User creation started');
    try {
      const result = await this.dataSource.transaction(async (manager) => {
        const normalizedEmail = this.fieldEncryptionService.normalizeEmail(dto.email);
        const emailHash = this.fieldEncryptionService.hashEmail(normalizedEmail);
        const existingEmail = await manager.findOne(Credential, {
          where: { emailHash },
        });

        if (existingEmail) {
          this.logger.warn('User creation failed: Email already exists');
          throw new ConflictException('Email already exists');
        }

        const hashedPassword = await bcrypt.hash(dto.password, this.configService.getOrThrow<number>('BCRYPT_SALT'));

        const credential = manager.create(Credential, {
          emailEncrypted: this.fieldEncryptionService.encrypt(normalizedEmail),
          emailHash,
          password: hashedPassword,
        });

        await manager.save(credential);

        const role = await manager.findOne(Roles, {
          where: { role: roleName },
        });

        if (!role) {
          this.logger.error('User creation failed: Default role not found');
          throw new NotFoundException('Default role not found');
        }

        const branches = await manager.find(Branches, {
          where: { id: In(dto.branches) },
        });

        if (branches.length !== dto.branches.length) {
          this.logger.warn('User creation failed: One or more branches are invalid');
          throw new BadRequestException('One or more branches are invalid.');
        }

        const user = manager.create(User, {
          name: dto.name,
          credential,
          roles: [role],
          branches,
        });

        await manager.save(user);

        return { message: 'User created successfully' };
      });
      this.logger.log('User creation succeeded');
      return result;
    } catch (error) {
      this.handleEmailConflict(error);
    }
  }

  async updateSelf(userId: string, dto: UpdateSelfProfileDto, authenticatedAt?: number) {
    if (!Object.values(dto).some((value) => value !== undefined)) throw new BadRequestException('At least one field is required');
    try {
      return await this.dataSource.transaction(async (manager) => {
        const user = await manager.findOne(User, { where: { id: userId }, lock: { mode: 'pessimistic_write' } });
        if (!user) throw new UnauthorizedException();
        const credential = await manager.findOne(Credential, { where: { id: user.credentialId }, lock: { mode: 'pessimistic_write' } });
        if (!credential) throw new UnauthorizedException();
        const email = dto.email === undefined ? undefined : this.fieldEncryptionService.normalizeEmail(dto.email);
        const emailHash = email === undefined ? undefined : this.fieldEncryptionService.hashEmail(email);
        const reauthenticationRequired = (emailHash !== undefined && emailHash !== credential.emailHash) || dto.newPassword !== undefined;
        if (
          reauthenticationRequired &&
          (!authenticatedAt || authenticatedAt > Date.now() / 1000 || Date.now() / 1000 - authenticatedAt > 300)
        ) {
          throw new UnauthorizedException('Recent authentication required; sign in again');
        }
        if (emailHash !== undefined && emailHash !== credential.emailHash) {
          const existing = await manager.findOneBy(Credential, { emailHash });
          if (existing && existing.id !== credential.id) throw new ConflictException('Email already exists');
          credential.emailHash = emailHash;
          credential.emailEncrypted = this.fieldEncryptionService.encrypt(email!);
        }
        if (dto.newPassword !== undefined)
          credential.password = await bcrypt.hash(dto.newPassword, this.configService.getOrThrow<number>('BCRYPT_SALT'));
        if (dto.name !== undefined) user.name = dto.name;
        if (reauthenticationRequired) {
          credential.authVersion += 1;
          await manager.save(credential);
          await manager.update(
            RefreshToken,
            { credential: { id: credential.id }, status: TokenStatus.ACTIVE },
            { status: TokenStatus.REVOKED },
          );
        }
        await manager.save(user);
        const profileUser = await manager.findOneOrFail(User, { where: { id: userId }, relations: { credential: true, roles: true } });
        return { profile: this.toProfile(profileUser), reauthenticationRequired };
      });
    } catch (error) {
      this.handleEmailConflict(error);
    }
  }

  toProfile(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: this.fieldEncryptionService.decrypt(user.credential.emailEncrypted),
      roles: user.roles.map((role) => role.role),
    };
  }

  private handleEmailConflict(error: unknown): never {
    if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === '23505') {
      throw new ConflictException('Email already exists');
    }
    throw error;
  }

  async findByIdWithRolesAndPermissions(id: string) {
    const user = await this.userRepository.findOne({
      where: {
        id: id,
      },
      relations: {
        branches: true,
        teamMemberships: true,
        credential: true,
        roles: {
          permissions: true,
        },
      },
    });

    return user;
  }

  toResponse(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.credential?.emailEncrypted ? this.fieldEncryptionService.decrypt(user.credential.emailEncrypted) : undefined,
      roles: user.roles?.map((role) => role.role) ?? [],
    };
  }
}
