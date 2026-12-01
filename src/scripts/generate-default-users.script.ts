import { AppDataSource } from 'src/database/data-source';
import { UserRoles } from 'src/roles/enums/user-roles';
import { Roles } from 'src/roles/roles.entity';
import { Credential } from 'src/auth/entities/credential.entity';
import { User } from 'src/users/entity/user.entity';
import * as bcrypt from 'bcrypt';
import { Branches } from 'src/branches/branches.entity';
import { ConfigService } from '@nestjs/config';
import { FieldEncryptionService } from 'src/security/field-encryption.service';
import { Repository } from 'typeorm';

const fieldEncryptionService = new FieldEncryptionService(new ConfigService(process.env));

async function generateDefaultUsers() {
  await AppDataSource.initialize();

  const credentialRepository = AppDataSource.getRepository(Credential);
  const roleRepository = AppDataSource.getRepository(Roles);
  const userRepository = AppDataSource.getRepository(User);
  const branchRepository = AppDataSource.getRepository(Branches);

  const existsAdminUser = await credentialRepository.findOne({
    where: {
      emailHash: fieldEncryptionService.hashEmail(process.env.ADMIN_EMAIL!),
    },
  });

  if (!existsAdminUser) {
    await adminUser(roleRepository, credentialRepository, userRepository, branchRepository);
  }
}

async function adminUser(
  roleRepository: Repository<Roles>,
  credentialRepository: Repository<Credential>,
  userRepository: Repository<User>,
  branchRepository: Repository<Branches>,
) {
  const adminBranch = await branchRepository.findOne({
    where: {
      name: process.env.ADMIN_BRANCH!,
    },
  });

  if (!adminBranch) {
    throw new Error('Admin branch not found. Please run the generate-default-branches script first.');
  }

  const adminRole = await roleRepository.findOne({
    where: {
      role: UserRoles.ADMIN,
    },
  });

  if (!adminRole) {
    throw new Error('Admin role not found. Please run the generate-default-roles script first.');
  }

  const credential = new Credential();
  const normalizedEmail = fieldEncryptionService.normalizeEmail(process.env.ADMIN_EMAIL!);
  credential.emailEncrypted = fieldEncryptionService.encrypt(normalizedEmail);
  credential.emailHash = fieldEncryptionService.hashEmail(normalizedEmail);
  credential.password = await bcrypt.hash(process.env.ADMIN_PASSWORD!, +process.env.BCRYPT_SALT!);

  await credentialRepository.save(credential);

  const user = new User();
  user.name = process.env.ADMIN_NAME?.trim() || 'Admin';
  user.credential = credential;
  user.roles = [adminRole];
  user.branches = [adminBranch];
  await userRepository.save(user);
}

void generateDefaultUsers()
  .then(() => {
    console.log('Default users created successfully');
  })
  .catch((error) => {
    console.error('Error creating default users: ');
    console.error(error);
  })
  .finally(async () => {
    await AppDataSource.destroy();
  });
