import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { getStorageToken } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import { createHash, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { Credential } from '../src/auth/entities/credential.entity';
import { RefreshToken } from '../src/auth/entities/refresh-token.entity';
import { TokenStatus } from '../src/auth/enums/token-status';
import { Branches } from '../src/branches/branches.entity';
import { PERMISSIONS } from '../src/permissions/permissions.map';
import { Permissions } from '../src/permissions/permissions.entity';
import { Roles } from '../src/roles/roles.entity';
import { UserRoles } from '../src/roles/enums/user-roles';
import { Action } from '../src/casl/enums/casl-action';
import { Subjects } from '../src/casl/enums/casl-subject';
import { User } from '../src/users/entity/user.entity';
import { UserOptionsService } from '../src/users/user-options.service';
import { FieldEncryptionService } from '../src/security/field-encryption.service';
import { SupportTeam } from '../src/support-teams/entities/support-team.entity';
import { SupportTeamMember } from '../src/support-teams/entities/support-team-member.entity';
import { Ticket } from '../src/tickets/entities/ticket.entity';
import { TicketStatus } from '../src/tickets/enums/ticket-status';
import { TicketPendingReason } from '../src/tickets/enums/ticket-pending-reason';

interface Account {
  user: User;
  credential: Credential;
  email: string;
  cookie: string;
}
interface Option {
  id: string;
  name: string;
  email: string;
  roles: string[];
}
interface Page<T> {
  items: T[];
  totalItems: number;
  totalPages: number;
}
interface ProfileResult {
  profile: Option;
  reauthenticationRequired: boolean;
}
const cookies = (response: request.Response): string[] =>
  (response.headers['set-cookie'] as unknown as string[]).map((value) => value.split(';')[0]);

describe('Frontend integration contracts (e2e)', () => {
  let app: INestApplication;
  let http: App;
  let source: DataSource;
  let jwt: JwtService;
  let encryption: FieldEncryptionService;
  let branch: Branches;
  let otherBranch: Branches;
  let adminBranch: Branches;
  let admin: Account;
  let manager: Account;
  let agent: Account;
  let requester: Account;
  let foreignAgent: Account;
  let team: SupportTeam;
  const label = randomUUID();

  const token = (account: Account, authenticatedAt = Math.floor(Date.now() / 1000)) =>
    `access_token=${jwt.sign({ sub: account.user.id, authVersion: account.credential.authVersion, authenticatedAt })}`;

  async function account(roleName: UserRoles, branches: Branches[] = [branch], name = `Person ${label}`): Promise<Account> {
    const email = `${randomUUID()}@example.com`;
    const credential = await source.manager.save(
      Credential,
      source.manager.create(Credential, {
        emailHash: encryption.hashEmail(email),
        emailEncrypted: encryption.encrypt(email),
        password: await bcrypt.hash('test-password', 4),
      }),
    );
    const role = await source.manager.findOneByOrFail(Roles, { role: roleName });
    const user = await source.manager.save(User, source.manager.create(User, { name, credential, roles: [role], branches }));
    const result = { user, credential, email, cookie: '' };
    result.cookie = token(result);
    return result;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getStorageToken())
      .useValue({ increment: () => Promise.resolve({ totalHits: 1, timeToExpire: 60, isBlocked: false, timeToBlockExpire: 0 }) })
      .compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
    http = app.getHttpServer() as App;
    source = app.get(DataSource);
    jwt = app.get(JwtService);
    encryption = app.get(FieldEncryptionService);
    for (const roleName of Object.values(UserRoles)) {
      const role = (await source.manager.findOneBy(Roles, { role: roleName })) ?? source.manager.create(Roles, { role: roleName });
      role.permissions = [];
      for (const definition of Object.values(PERMISSIONS).flat()) {
        if (!(definition.roles as readonly UserRoles[]).includes(roleName)) continue;
        const [subject, action] = definition.permissions.split('.') as [Subjects, Action];
        const permission =
          (await source.manager.findOneBy(Permissions, { subject, action })) ??
          (await source.manager.save(Permissions, source.manager.create(Permissions, { subject, action })));
        role.permissions.push(permission);
      }
      await source.manager.save(role);
    }
    branch = await source.manager.save(Branches, source.manager.create(Branches, { name: `Integration ${label}` }));
    otherBranch = await source.manager.save(Branches, source.manager.create(Branches, { name: `Foreign ${label}` }));
    const administrativeName = app.get(ConfigService).getOrThrow<string>('ADMIN_BRANCH');
    adminBranch =
      (await source.manager.findOneBy(Branches, { name: administrativeName })) ??
      (await source.manager.save(Branches, source.manager.create(Branches, { name: administrativeName })));
    admin = await account(UserRoles.ADMIN, [branch, adminBranch]);
    manager = await account(UserRoles.MANAGER);
    agent = await account(UserRoles.AGENT);
    requester = await account(UserRoles.USER);
    foreignAgent = await account(UserRoles.AGENT, [otherBranch]);
    team = await source.manager.save(SupportTeam, source.manager.create(SupportTeam, { name: `Integration ${label}` }));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('publishes profile responses, required provisioning branches and validation limits in Swagger', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Helpdesk').setVersion('1.1').build());
    const schemas = document.components!.schemas!;
    expect((schemas.CreateUserDto as { required: string[] }).required.slice().sort()).toEqual(['branches', 'email', 'name', 'password']);
    expect((schemas.CreateBranchDto as { required: string[] }).required.slice().sort()).toEqual(['address', 'name']);
    expect(schemas.CreateUserDto).toMatchObject({
      properties: { branches: { uniqueItems: true, minItems: 1 } },
    });
    expect(schemas.CreateBranchDto).toMatchObject({
      properties: { address: { maxLength: 500 } },
    });
    expect(schemas.CreateTicketDto).toMatchObject({ properties: { description: { maxLength: 5000 } } });
    expect(schemas.UpdateSupportTeamDto).toMatchObject({ properties: { description: { maxLength: 1000, nullable: true } } });
    expect(document.paths['/users/me'].patch!.responses['200']).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/SelfProfileUpdateResultDto' },
        },
      },
    });
    expect(document.paths['/support-teams/{teamId}/available-users'].get!.responses['200']).toMatchObject({
      content: {
        'application/json': { schema: { $ref: '#/components/schemas/UserOptionsPageDto' } },
      },
    });
  });

  it('enforces the role and branch provisioning matrix and rejects body-supplied roles', async () => {
    for (const [route, role] of [
      ['requester', UserRoles.USER],
      ['agent', UserRoles.AGENT],
      ['manager', UserRoles.MANAGER],
      ['admin', UserRoles.ADMIN],
    ] as const) {
      for (const [actor, allowed] of [
        [admin, true],
        [manager, role === UserRoles.USER || role === UserRoles.AGENT],
        [agent, false],
        [requester, false],
      ] as const) {
        const email = `${randomUUID()}@example.com`;
        const body = { name: ' New account ', email, password: 'test-password', branches: [branch.id] };
        await request(http)
          .post(`/user/${route}`)
          .set('Cookie', actor.cookie)
          .send(body)
          .expect(allowed ? 201 : 403);
        const stored = await source.manager.findOne(User, {
          where: { credential: { emailHash: encryption.hashEmail(email) } },
          relations: { roles: true, branches: true },
        });
        if (allowed) expect(stored).toMatchObject({ name: 'New account', roles: [{ role }], branches: [{ id: branch.id }] });
        else expect(stored).toBeNull();
      }
    }
    const body = { name: 'Restricted', email: `${randomUUID()}@example.com`, password: 'test-password', branches: [otherBranch.id] };
    for (const route of ['/user/requester', '/user/agent', '/auth/sign-up']) {
      await request(http).post(route).set('Cookie', manager.cookie).send(body).expect(403);
    }
    await request(http)
      .post('/user/agent')
      .set('Cookie', admin.cookie)
      .send({ ...body, roles: ['admin'] })
      .expect(400);
    await request(http)
      .post('/user/agent')
      .set('Cookie', admin.cookie)
      .send({ ...body, role: 'admin' })
      .expect(400);
    await request(http)
      .post('/user/requester')
      .set('Cookie', admin.cookie)
      .send({ ...body, branches: [randomUUID()] })
      .expect(400);
    expect(await source.manager.findOneBy(Credential, { emailHash: encryption.hashEmail(body.email) })).toBeNull();
    await request(http).post('/auth/sign-up').set('Cookie', admin.cookie).send(body).expect(201);
    const stored = await source.manager.findOneOrFail(User, {
      where: { credential: { emailHash: encryption.hashEmail(body.email) } },
      relations: { roles: true },
    });
    expect(stored.roles.map((role) => role.role)).toEqual(['user']);
  });

  it('returns 409 for concurrent duplicate emails without orphan credentials', async () => {
    const body = { name: 'Duplicate', email: `${randomUUID()}@example.com`, password: 'test-password', branches: [branch.id] };
    const responses = await Promise.all([1, 2].map(() => request(http).post('/user/agent').set('Cookie', admin.cookie).send(body)));
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await source.manager.countBy(Credential, { emailHash: encryption.hashEmail(body.email) })).toBe(1);
  });

  it('searches encrypted email before pagination, excludes members and revalidates eligibility on add', async () => {
    const candidate = await account(UserRoles.AGENT, [branch], `Same name ${label}`);
    const candidate2 = await account(UserRoles.AGENT, [branch], candidate.user.name);
    const deleted = await account(UserRoles.AGENT, [branch], candidate.user.name);
    await source.manager.softDelete(User, deleted.user.id);
    const deletedCredential = await account(UserRoles.AGENT, [branch], candidate.user.name);
    await source.manager.softDelete(Credential, deletedCredential.credential.id);
    const path = `/support-teams/${team.id}/available-users`;
    await request(http).get(path).expect(401);
    await request(http).get(path).set('Cookie', requester.cookie).expect(403);
    await request(http)
      .get(`${path}?search=${'x'.repeat(201)}`)
      .set('Cookie', manager.cookie)
      .expect(400);
    const page = await request(http)
      .get(path)
      .query({ search: candidate.user.name.toUpperCase(), pageSize: 1 })
      .set('Cookie', manager.cookie)
      .expect(200);
    expect(page.body as Page<Option>).toMatchObject({ totalItems: 2, totalPages: 2 });
    const second = await request(http)
      .get(path)
      .query({ search: candidate.user.name, pageSize: 1, page: 2 })
      .set('Cookie', manager.cookie)
      .expect(200);
    expect((page.body as Page<Option>).items[0].id).not.toBe((second.body as Page<Option>).items[0].id);
    const match = await request(http)
      .get(path)
      .query({ search: candidate.email.toUpperCase(), pageSize: 1 })
      .set('Cookie', manager.cookie)
      .expect(200);
    expect((match.body as Page<Option>).items).toEqual([
      { id: candidate.user.id, name: candidate.user.name, email: candidate.email, roles: ['agent'] },
    ]);
    await request(http).put(`/support-teams/${team.id}/members/${candidate.user.id}`).set('Cookie', manager.cookie).expect(200);
    const excluded = await request(http).get(path).query({ search: candidate.email }).set('Cookie', manager.cookie).expect(200);
    expect((excluded.body as Page<Option>).totalItems).toBe(0);
    await request(http).put(`/support-teams/${team.id}/members/${requester.user.id}`).set('Cookie', manager.cookie).expect(403);
    await request(http).put(`/support-teams/${team.id}/members/${foreignAgent.user.id}`).set('Cookie', manager.cookie).expect(403);
    candidate2.user.branches = [otherBranch];
    await source.manager.save(candidate2.user);
    await request(http).put(`/support-teams/${team.id}/members/${candidate2.user.id}`).set('Cookie', manager.cookie).expect(403);
    const noResults = await request(http).get(path).query({ search: randomUUID() }).set('Cookie', manager.cookie).expect(200);
    expect(noResults.body as Page<Option>).toMatchObject({ items: [], totalItems: 0, totalPages: 0 });
  });

  it('restricts requester search to the chosen authorized branch', async () => {
    const path = '/users/requesters';
    await request(http).get(path).query({ branchId: branch.id }).set('Cookie', agent.cookie).expect(403);
    await request(http).get(path).query({ branchId: otherBranch.id }).set('Cookie', manager.cookie).expect(403);
    await request(http).get(path).query({ branchId: 'invalid' }).set('Cookie', manager.cookie).expect(400);
    const response = await request(http)
      .get(path)
      .query({ branchId: branch.id, search: requester.email.toUpperCase() })
      .set('Cookie', manager.cookie)
      .expect(200);
    expect((response.body as Page<Option>).items).toEqual([
      { id: requester.user.id, name: requester.user.name, email: requester.email, roles: ['user'] },
    ]);
    const foreign = await request(http)
      .get(path)
      .query({ branchId: branch.id, search: foreignAgent.email })
      .set('Cookie', admin.cookie)
      .expect(200);
    expect((foreign.body as Page<Option>).items).toEqual([]);
  });

  it('returns an explicit error when authorized directory scanning exceeds the cap', async () => {
    const original = UserOptionsService.MAX_CANDIDATES;
    Object.defineProperty(UserOptionsService, 'MAX_CANDIDATES', { value: 1, configurable: true });
    try {
      await request(http).get('/users/requesters').query({ branchId: branch.id }).set('Cookie', manager.cookie).expect(422);
    } finally {
      Object.defineProperty(UserOptionsService, 'MAX_CANDIDATES', { value: original, configurable: true });
    }
  });

  it('filters personal assignments and support scope before counting and pagination', async () => {
    await source.manager.save(SupportTeamMember, source.manager.create(SupportTeamMember, { teamId: team.id, userId: agent.user.id }));
    const expected: Ticket[] = [];
    const time = new Date();
    for (const status of Object.values(TicketStatus)) {
      const saved = await source.manager.save(
        Ticket,
        source.manager.create(Ticket, {
          title: `Queue ${label}`,
          description: 'Details',
          requesterId: requester.user.id,
          assignedToId: agent.user.id,
          branchId: branch.id,
          teamId: team.id,
          status,
          pendingReason: status === TicketStatus.PENDING ? TicketPendingReason.AWAITING_REQUESTER : null,
          createdAt: time,
        }),
      );
      if ([TicketStatus.OPEN, TicketStatus.IN_PROGRESS, TicketStatus.PENDING].includes(status)) expected.push(saved);
    }
    for (const fields of [
      { assignedToId: null },
      { assignedToId: foreignAgent.user.id },
      { branchId: otherBranch.id, requesterId: agent.user.id },
      { teamId: null, requesterId: agent.user.id },
    ]) {
      await source.manager.save(
        Ticket,
        source.manager.create(Ticket, {
          title: 'Excluded',
          description: 'Details',
          requesterId: agent.user.id,
          branchId: branch.id,
          teamId: team.id,
          assignedToId: agent.user.id,
          ...fields,
        }),
      );
    }
    const first = await request(http).get('/tickets/my-pending?pageSize=1').set('Cookie', agent.cookie).expect(200);
    expect(first.body as Page<Ticket>).toMatchObject({ totalItems: 3, totalPages: 3 });
    expected.sort((a, b) => b.id.localeCompare(a.id));
    expect((first.body as Page<Ticket>).items[0].id).toBe(expected[0].id);
    const second = await request(http).get('/tickets/my-pending?pageSize=1&page=2').set('Cookie', agent.cookie).expect(200);
    expect((second.body as Page<Ticket>).items[0].id).toBe(expected[1].id);
    await request(http).get('/tickets/my-pending').set('Cookie', requester.cookie).expect(403);
    await request(http).get(`/tickets/my-pending?assignedToId=${agent.user.id}`).set('Cookie', agent.cookie).expect(400);
    const managers = await request(http).get('/tickets/my-pending').set('Cookie', manager.cookie).expect(200);
    expect((managers.body as Page<Ticket>).totalItems).toBe(0);
    await source.manager.delete(SupportTeamMember, { teamId: team.id, userId: agent.user.id });
    const lostScope = await request(http).get('/tickets/my-pending').set('Cookie', agent.cookie).expect(200);
    expect((lostScope.body as Page<Ticket>).totalItems).toBe(0);
  });

  it('enforces description boundaries on create/update while preserving nullable catalog descriptions', async () => {
    for (const path of ['/support-teams', '/ticket-categories']) {
      const created = await request(http)
        .post(path)
        .set('Cookie', manager.cookie)
        .send({ name: `${path} ${label}`, description: 'x'.repeat(1000) })
        .expect(201);
      const id = (created.body as { id: string }).id;
      await request(http)
        .post(path)
        .set('Cookie', manager.cookie)
        .send({ name: randomUUID(), description: 'x'.repeat(1001) })
        .expect(400);
      await request(http)
        .patch(`${path}/${id}`)
        .set('Cookie', manager.cookie)
        .send({ description: 'x'.repeat(1001) })
        .expect(400);
      await request(http)
        .patch(`${path}/${id}`)
        .set('Cookie', manager.cookie)
        .send({ description: 'x'.repeat(1000) })
        .expect(200);
      const cleared = await request(http).patch(`${path}/${id}`).set('Cookie', manager.cookie).send({ description: null }).expect(200);
      expect(cleared.body as { description: null }).toHaveProperty('description', null);
    }
    const body = { title: 'Boundaries', description: 'x'.repeat(5000), branchId: branch.id };
    const created = await request(http).post('/tickets').set('Cookie', requester.cookie).send(body).expect(201);
    const id = (created.body as { id: string }).id;
    await request(http)
      .post('/tickets')
      .set('Cookie', requester.cookie)
      .send({ ...body, description: 'x'.repeat(5001) })
      .expect(400);
    await request(http)
      .patch(`/tickets/${id}`)
      .set('Cookie', requester.cookie)
      .send({ description: 'x'.repeat(5001) })
      .expect(400);
    await request(http)
      .patch(`/tickets/${id}`)
      .set('Cookie', requester.cookie)
      .send({ description: 'x'.repeat(5000) })
      .expect(200);
    await request(http).patch(`/tickets/${id}`).set('Cookie', requester.cookie).send({ description: '   ' }).expect(400);
  });

  it('creates and edits branch addresses without changing IDs or legacy relationships', async () => {
    const body = { name: ` Address ${label} `, address: ' 100 Main Street, Springfield ' };
    for (const invalid of [{ name: body.name }, { ...body, address: ' ' }, { ...body, address: 'x'.repeat(501) }]) {
      await request(http).post('/branches/create').set('Cookie', admin.cookie).send(invalid).expect(400);
    }
    await request(http).post('/branches/create').set('Cookie', manager.cookie).send(body).expect(403);
    const noAdminBranch = await account(UserRoles.ADMIN);
    await request(http).post('/branches/create').set('Cookie', noAdminBranch.cookie).send(body).expect(403);
    const created = await request(http).post('/branches/create').set('Cookie', admin.cookie).send(body).expect(201);
    const id = (created.body as Branches).id;
    expect(created.body as Branches).toMatchObject({ name: body.name.trim(), address: body.address.trim() });
    await request(http).patch(`/branches/${id}`).set('Cookie', admin.cookie).send({ name: body.name }).expect(200);
    await request(http).patch(`/branches/${id}`).set('Cookie', admin.cookie).send({ name: branch.name }).expect(409);
    await request(http).patch(`/branches/${randomUUID()}`).set('Cookie', admin.cookie).send({ address: 'New' }).expect(404);
    for (const invalid of [{}, { name: null }, { address: null }, { name: ' ' }, { address: 'x'.repeat(501) }, { roles: [] }]) {
      await request(http).patch(`/branches/${id}`).set('Cookie', admin.cookie).send(invalid).expect(400);
    }
    await request(http).patch(`/branches/${adminBranch.id}`).set('Cookie', admin.cookie).send({ name: 'Renamed' }).expect(409);
    await request(http)
      .patch(`/branches/${adminBranch.id}`)
      .set('Cookie', admin.cookie)
      .send({ address: 'Administrative address' })
      .expect(200);
    const legacy = await request(http).patch(`/branches/${branch.id}`).set('Cookie', admin.cookie).send({ name: branch.name }).expect(200);
    expect(legacy.body as Branches).toMatchObject({ id: branch.id, address: null });
    const user = await source.manager.findOneOrFail(User, { where: { id: requester.user.id }, relations: { branches: true } });
    expect(user.branches.map((value) => value.id)).toContain(branch.id);
    const updated = await request(http)
      .patch(`/branches/${id}`)
      .set('Cookie', admin.cookie)
      .send({ address: 'x'.repeat(500) })
      .expect(200);
    expect(updated.body as Branches).toMatchObject({ id, address: 'x'.repeat(500) });
    for (const path of ['/branches', '/branches/all']) {
      const list = await request(http).get(path).set('Cookie', admin.cookie).expect(200);
      expect((list.body as Branches[]).find((value) => value.id === id)?.address).toBe('x'.repeat(500));
    }
  });

  it('serves self profiles for all roles and rejects privilege fields and empty/null updates', async () => {
    for (const actor of [admin, manager, agent, requester]) {
      const response = await request(http).get('/users/me').set('Cookie', actor.cookie).expect(200);
      expect(Object.keys(response.body as object).sort()).toEqual(['email', 'id', 'name', 'roles']);
      expect(response.body as Option).toMatchObject({ id: actor.user.id, email: actor.email });
    }
    for (const invalid of [
      {},
      { name: null },
      { name: ' ' },
      { email: null },
      { newPassword: '' },
      { newPassword: '1234' },
      { roles: ['admin'] },
      { id: admin.user.id },
      { branches: [] },
      { confirmPassword: 'password' },
    ]) {
      await request(http).patch('/users/me').set('Cookie', requester.cookie).send(invalid).expect(400);
    }
    const result = await request(http)
      .patch('/users/me')
      .set('Cookie', requester.cookie)
      .send({ name: ' Updated name ', email: ` ${requester.email.toUpperCase()} ` })
      .expect(200);
    expect(result.body as ProfileResult).toMatchObject({
      profile: { name: 'Updated name', email: requester.email },
      reauthenticationRequired: false,
    });
    expect(result.headers['set-cookie']).toBeUndefined();
    await request(http).get('/users/me').set('Cookie', requester.cookie).expect(200);
  });

  it('rolls back name and password when a profile email conflicts', async () => {
    const before = await source.manager.findOneByOrFail(Credential, { id: requester.credential.id });
    await request(http)
      .patch('/users/me')
      .set('Cookie', requester.cookie)
      .send({ name: 'Must roll back', email: manager.email, newPassword: 'changed-password' })
      .expect(409);
    const user = await source.manager.findOneByOrFail(User, { id: requester.user.id });
    const after = await source.manager.findOneByOrFail(Credential, { id: requester.credential.id });
    expect(user.name).toBe('Updated name');
    expect(after).toMatchObject({ password: before.password, emailHash: before.emailHash, authVersion: before.authVersion });
  });

  it('preserves original login time through refresh and requires recent authentication for credential changes', async () => {
    const actor = await account(UserRoles.USER);
    const login = await request(http).post('/auth/login').send({ email: actor.email, password: 'test-password' }).expect(201);
    const refreshCookie = cookies(login).find((value) => value.startsWith('refresh_token='))!;
    const payload = jwt.decode<{ sub: string; tokenId: string; authVersion: number; authenticatedAt: number }>(
      refreshCookie.slice('refresh_token='.length),
    );
    const oldAuthenticatedAt = Math.floor(Date.now() / 1000) - 301;
    const staleRefresh = jwt.sign(
      { sub: payload.sub, tokenId: payload.tokenId, authVersion: payload.authVersion, authenticatedAt: oldAuthenticatedAt },
      { secret: app.get(ConfigService).getOrThrow<string>('JWT_REFRESH_SECRET'), expiresIn: 3600 },
    );
    await source.manager.update(RefreshToken, payload.tokenId, { tokenHash: createHash('sha256').update(staleRefresh).digest('hex') });
    const refreshed = await request(http).post('/auth/refresh').set('Cookie', `refresh_token=${staleRefresh}`).expect(201);
    const accessCookie = cookies(refreshed)[0];
    expect(jwt.decode<{ authenticatedAt: number }>(accessCookie.slice('access_token='.length)).authenticatedAt).toBe(oldAuthenticatedAt);
    await request(http).patch('/users/me').set('Cookie', accessCookie).send({ newPassword: 'changed-password' }).expect(401);
    await request(http).patch('/users/me').set('Cookie', accessCookie).send({ name: 'Name only' }).expect(200);
    await request(http)
      .get('/users/me')
      .set('Cookie', `access_token=${jwt.sign({ sub: actor.user.id })}`)
      .expect(401);
  });

  it.each(Object.values(UserRoles))('invalidates all access and refresh sessions after %s credential changes', async (role) => {
    const actor = await account(role);
    const login = () => request(http).post('/auth/login').send({ email: actor.email, password: 'test-password' }).expect(201);
    const first = cookies(await login());
    const second = cookies(await login());
    const newEmail = `${randomUUID()}@example.com`;
    const updated = await request(http)
      .patch('/users/me')
      .set('Cookie', first)
      .send({ email: ` ${newEmail.toUpperCase()} `, newPassword: '  new-password  ' })
      .expect(200);
    expect(updated.body as ProfileResult).toMatchObject({ profile: { email: newEmail }, reauthenticationRequired: true });
    expect(cookies(updated)).toEqual(['access_token=', 'refresh_token=']);
    expect(JSON.stringify(updated.body)).not.toMatch(/password|hash|Encrypted/);
    for (const session of [first, second]) {
      await request(http).get('/users/me').set('Cookie', session).expect(401);
      await request(http).post('/auth/refresh').set('Cookie', session).expect(401);
    }
    const credential = await source.manager.findOneByOrFail(Credential, { id: actor.credential.id });
    expect(credential.authVersion).toBe(actor.credential.authVersion + 1);
    expect(encryption.decrypt(credential.emailEncrypted)).toBe(newEmail);
    expect(credential.emailHash).toBe(encryption.hashEmail(newEmail));
    expect(await bcrypt.compare('  new-password  ', credential.password)).toBe(true);
    expect(await source.manager.countBy(RefreshToken, { credential: { id: credential.id }, status: TokenStatus.ACTIVE })).toBe(0);
    await request(http).post('/auth/login').send({ email: newEmail, password: '  new-password  ' }).expect(201);
  });

  it('invalidates a previously issued reset token when the email changes', async () => {
    const actor = await account(UserRoles.USER);
    const reset = jwt.sign(
      {
        sub: actor.user.id,
        purpose: 'password-reset',
        authVersion: actor.credential.authVersion,
        passwordVersion: createHash('sha256').update(actor.credential.password).digest('hex'),
      },
      { secret: app.get(ConfigService).getOrThrow<string>('JWT_RESET_SECRET'), expiresIn: 60 },
    );
    await request(http)
      .patch('/users/me')
      .set('Cookie', actor.cookie)
      .send({ email: `${randomUUID()}@example.com` })
      .expect(200);
    await request(http).post('/auth/reset-password').send({ token: reset, newPassword: 'reset-password' }).expect(401);
  });

  it('also invalidates access tokens on password reset', async () => {
    const actor = await account(UserRoles.USER);
    const reset = jwt.sign(
      {
        sub: actor.user.id,
        purpose: 'password-reset',
        authVersion: actor.credential.authVersion,
        passwordVersion: createHash('sha256').update(actor.credential.password).digest('hex'),
      },
      { secret: app.get(ConfigService).getOrThrow<string>('JWT_RESET_SECRET'), expiresIn: 60 },
    );
    await request(http).post('/auth/reset-password').send({ token: reset, newPassword: 'reset-password' }).expect(201);
    await request(http).get('/users/me').set('Cookie', actor.cookie).expect(401);
  });
});
