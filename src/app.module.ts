import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthGuard } from './auth/guards/auth.guard';
import { APP_GUARD } from '@nestjs/core';
import { PoliciesGuard } from './casl/guards/policies.guard';
import { AuthModule } from './auth/auth.module';
import { CaslModule } from './casl/casl.module';
import { JwtModule } from '@nestjs/jwt';
import { UsersModule } from './users/users.module';
import 'dotenv/config';
import { entities } from './database/entities';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { BranchesModule } from './branches/branches.module';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { validateEnvironment } from './config/environment';
import { HealthModule } from './health/health.module';
import { AuditModule } from './audit/audit.module';
import { UploadModule } from './upload/upload.module';
import { SecurityModule } from './security/security.module';
import { LoggingModule } from './common/observability/logging.module';
import { DatabaseSeederService } from './database/database-seeder.service';
import { TicketsModule } from './tickets/tickets.module';
import { SupportTeamsModule } from './support-teams/support-teams.module';
import { TicketCategoriesModule } from './ticket-categories/ticket-categories.module';
import { SlaModule } from './sla/sla.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    LoggingModule,
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.getOrThrow<string>('DB_HOST'),
        port: config.getOrThrow<number>('DB_PORT'),
        username: config.getOrThrow<string>('DB_USERNAME'),
        password: config.getOrThrow<string>('DB_PASSWORD'),
        database: config.getOrThrow<string>('DB_NAME'),
        entities,
        synchronize: config.getOrThrow<boolean>('DB_SYNC'),
        migrations: [__dirname + '/database/migrations/*{.ts,.js}'],
        migrationsRun: config.getOrThrow<boolean>('APPLY_MIGRATIONS_ON_STARTUP'),
      }),
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 5,
      },
    ]),
    AuthModule,
    CaslModule,
    UsersModule,
    BranchesModule,
    SupportTeamsModule,
    TicketCategoriesModule,
    SlaModule,
    TicketsModule,
    HealthModule,
    AuditModule,
    UploadModule,
    SecurityModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [],
  providers: [
    DatabaseSeederService,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PoliciesGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
