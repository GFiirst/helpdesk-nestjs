import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { getOptionsToken } from '@nestjs/throttler';
import { DataSource } from 'typeorm';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { App } from 'supertest/types';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { Credential } from '../src/auth/entities/credential.entity';
import { Branches } from '../src/branches/branches.entity';
import { PERMISSIONS } from '../src/permissions/permissions.map';
import { Permissions } from '../src/permissions/permissions.entity';
import { Roles } from '../src/roles/roles.entity';
import { UserRoles } from '../src/roles/enums/user-roles';
import { Action } from '../src/casl/enums/casl-action';
import { Subjects } from '../src/casl/enums/casl-subject';
import { User } from '../src/users/entity/user.entity';
import { Ticket } from '../src/tickets/entities/ticket.entity';
import { TicketSlaPause } from '../src/tickets/entities/ticket-sla-pause.entity';
import { TicketHistory } from '../src/tickets/entities/ticket-history.entity';
import { TicketWorkflowService } from '../src/tickets/ticket-workflow.service';

interface TicketResponse {
  id: string;
  status: string;
  teamId: string | null;
  assignedToId: string | null;
  priority: string;
  resolution: string | null;
  slaDueAt: string | null;
  slaResolutionMinutes: number | null;
  isSlaPaused: boolean;
  isOverdue: boolean;
}
interface Page<T> {
  items: T[];
  totalItems: number;
  totalPages: number;
}
interface CatalogResponse {
  id: string;
  name: string;
}

describe('Helpdesk routes (e2e)', () => {
  let app: INestApplication;
  let http: App;
  let source: DataSource;
  let admin: string;
  let requester: string;
  let outsider: string;
  let agent: string;
  let agentUser: User;
  let requesterUser: User;
  let branch: Branches;
  let teamId: string;
  let categoryId: string;
  let policyId: string;
  let ticketId: string;
  let originalDueAt: string;
  const label = randomUUID();

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getOptionsToken())
      .useValue([{ ttl: 60000, limit: 10000 }])
      .compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
    http = app.getHttpServer() as App;
    source = app.get(DataSource);
    const manager = source.manager;
    branch = await manager.save(Branches, manager.create(Branches, { name: `Branch ${label}` }));
    const otherBranch = await manager.save(Branches, manager.create(Branches, { name: `Other ${label}` }));
    const jwt = app.get(JwtService);
    async function account(roleName: UserRoles, userBranch: Branches) {
      let role = await manager.findOneBy(Roles, { role: roleName });
      role ??= manager.create(Roles, { role: roleName });
      role.permissions = [];
      for (const definition of Object.values(PERMISSIONS).flat()) {
        if (!definition.roles.includes(roleName)) continue;
        const [subject, action] = definition.permissions.split('.') as [Subjects, Action];
        let permission = await manager.findOneBy(Permissions, { subject, action });
        permission ??= await manager.save(Permissions, manager.create(Permissions, { subject, action }));
        role.permissions.push(permission);
      }
      await manager.save(role);
      const credential = await manager.save(
        Credential,
        manager.create(Credential, { emailHash: randomUUID(), emailEncrypted: 'test-only', password: 'unused' }),
      );
      const user = await manager.save(
        User,
        manager.create(User, { name: `${roleName} ${label}`, credential, roles: [role], branches: [userBranch] }),
      );
      return { user, cookie: `access_token=${jwt.sign({ sub: user.id })}` };
    }
    admin = (await account(UserRoles.ADMIN, branch)).cookie;
    const actor = await account(UserRoles.USER, branch);
    requester = actor.cookie;
    requesterUser = actor.user;
    outsider = (await account(UserRoles.USER, otherBranch)).cookie;
    const support = await account(UserRoles.AGENT, branch);
    agent = support.cookie;
    agentUser = support.user;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('requires authentication and catalog administration', async () => {
    await request(http).get('/support-teams').expect(401);
    await request(http).post('/support-teams').set('Cookie', requester).send({ name: label }).expect(403);
    await request(http).get('/support-teams?isActive=false').set('Cookie', requester).expect(403);
  });

  it('creates catalogs and idempotent membership with safe response fields', async () => {
    const team = await request(http)
      .post('/support-teams')
      .set('Cookie', admin)
      .send({ name: `Team ${label}` })
      .expect(201);
    teamId = (team.body as CatalogResponse).id;
    await request(http)
      .post('/support-teams')
      .set('Cookie', admin)
      .send({ name: `Team ${label}` })
      .expect(409);
    for (let i = 0; i < 2; i++)
      await request(http).put(`/support-teams/${teamId}/members/${agentUser.id}`).set('Cookie', admin).expect(200);
    const members = await request(http).get(`/support-teams/${teamId}/members`).set('Cookie', requester).expect(200);
    expect((members.body as Page<{ userId: string }>).items).toEqual([{ teamId, userId: agentUser.id, name: agentUser.name }]);
    const category = await request(http)
      .post('/ticket-categories')
      .set('Cookie', admin)
      .send({ name: `Category ${label}`, defaultTeamId: teamId })
      .expect(201);
    categoryId = (category.body as CatalogResponse).id;
    const policy = await request(http)
      .post('/sla-policies')
      .set('Cookie', admin)
      .send({ name: `Policy ${label}`, priority: 'medium', resolutionMinutes: 480 })
      .expect(201);
    policyId = (policy.body as CatalogResponse).id;
    expect(team.body).not.toHaveProperty('deletedAt');
    await request(http).patch(`/ticket-categories/${categoryId}`).set('Cookie', admin).send({ parentId: categoryId }).expect(409);
    await request(http).patch(`/support-teams/${teamId}`).set('Cookie', admin).send({}).expect(400);
  });

  it('rejects invalid UUIDs, unknown fields, nulls and invalid query values', async () => {
    await request(http).get('/support-teams/invalid').set('Cookie', admin).expect(400);
    await request(http).get('/tickets?unassigned=invalid').set('Cookie', requester).expect(400);
    await request(http).get('/tickets?pageSize=101').set('Cookie', requester).expect(400);
    await request(http)
      .post('/tickets')
      .set('Cookie', requester)
      .send({ title: 'Issue', description: 'Details', branchId: branch.id, status: 'closed' })
      .expect(400);
    await request(http)
      .post('/tickets')
      .set('Cookie', requester)
      .send({ title: ' ', description: 'Details', branchId: branch.id })
      .expect(400);
    await request(http).patch(`/support-teams/${teamId}`).set('Cookie', admin).send({ isActive: null }).expect(400);
  });

  it('opens a ticket using the category team and a copied SLA target', async () => {
    const response = await request(http)
      .post('/tickets')
      .set('Cookie', requester)
      .send({ title: `Network ${label}`, description: 'No connectivity', branchId: branch.id, categoryId, slaPolicyId: policyId })
      .expect(201);
    const ticket = response.body as TicketResponse;
    ticketId = ticket.id;
    originalDueAt = ticket.slaDueAt!;
    expect(ticket).toMatchObject({
      status: 'open',
      teamId,
      assignedToId: null,
      priority: 'medium',
      slaResolutionMinutes: 480,
      isSlaPaused: false,
      isOverdue: false,
    });
    await request(http).patch(`/sla-policies/${policyId}`).set('Cookie', admin).send({ resolutionMinutes: 60 }).expect(200);
    const read = await request(http).get(`/tickets/${ticketId}`).set('Cookie', requester).expect(200);
    expect((read.body as TicketResponse).slaResolutionMinutes).toBe(480);
    await request(http)
      .post('/tickets')
      .set('Cookie', requester)
      .send({ title: 'Other', description: 'Details', branchId: branch.id, requesterId: agentUser.id })
      .expect(403);
  });

  it('scopes ticket access before filtering and pagination', async () => {
    await request(http).get(`/tickets/${ticketId}`).set('Cookie', outsider).expect(403);
    const response = await request(http).get(`/tickets?teamId=${teamId}&pageSize=1`).set('Cookie', outsider).expect(200);
    expect((response.body as Page<TicketResponse>).totalItems).toBe(0);
    await request(http).get(`/tickets/${ticketId}`).set('Cookie', agent).expect(200);
  });

  it('requires assignment and prevents requester workflow operations', async () => {
    await request(http).post(`/tickets/${ticketId}/start`).set('Cookie', requester).expect(403);
    await request(http).post(`/tickets/${ticketId}/start`).set('Cookie', agent).expect(409);
    await request(http).patch(`/tickets/${ticketId}/assignment`).set('Cookie', agent).send({ assignedToId: requesterUser.id }).expect(409);
    await request(http).patch(`/tickets/${ticketId}/assignment`).set('Cookie', agent).send({ assignedToId: agentUser.id }).expect(200);
    await request(http).post(`/tickets/${ticketId}/start`).set('Cookie', agent).expect(200);
    await request(http).delete(`/support-teams/${teamId}/members/${agentUser.id}`).set('Cookie', admin).expect(409);
    await request(http).patch(`/tickets/${ticketId}`).set('Cookie', requester).send({ title: 'Changed' }).expect(403);
  });

  it('serializes concurrent waits and compensates an interval exactly once', async () => {
    const wait = () =>
      request(http)
        .post(`/tickets/${ticketId}/wait`)
        .set('Cookie', agent)
        .send({ pendingReason: 'awaiting_requester', reason: 'Need details' })
        .expect(200);
    await Promise.all([wait(), wait()]);
    const pauses = await source.getRepository(TicketSlaPause).findBy({ ticketId });
    expect(pauses).toHaveLength(1);
    expect(pauses[0].endedAt).toBeNull();
    const startedAt = new Date(Date.now() - 7200000);
    await source.getRepository(TicketSlaPause).update(pauses[0].id, { startedAt });
    const resumed = await request(http).post(`/tickets/${ticketId}/resume`).set('Cookie', agent).expect(200);
    const interval = await source.getRepository(TicketSlaPause).findOneByOrFail({ id: pauses[0].id });
    expect(new Date((resumed.body as TicketResponse).slaDueAt!).getTime()).toBe(
      new Date(originalDueAt).getTime() + interval.endedAt!.getTime() - startedAt.getTime(),
    );
    await request(http).post(`/tickets/${ticketId}/resume`).set('Cookie', agent).expect(409);
  });

  it('keeps the copied SLA target when changing priority', async () => {
    const before = await request(http).get(`/tickets/${ticketId}`).set('Cookie', agent).expect(200);
    const response = await request(http)
      .post(`/tickets/${ticketId}/priority`)
      .set('Cookie', agent)
      .send({ priority: 'critical', reason: 'Production outage' })
      .expect(200);
    expect((response.body as TicketResponse).slaDueAt).toBe((before.body as TicketResponse).slaDueAt);
  });

  it('resolves, reopens with history and closes without extending the last target', async () => {
    const resolved = await request(http)
      .post(`/tickets/${ticketId}/resolve`)
      .set('Cookie', agent)
      .send({ resolution: 'Restarted router' })
      .expect(200);
    expect(resolved.body).toMatchObject({ status: 'resolved', resolution: 'Restarted router', isSlaPaused: true });
    await request(http).post(`/tickets/${ticketId}/close`).set('Cookie', agent).expect(403);
    await request(http).post(`/tickets/${ticketId}/reopen`).set('Cookie', requester).send({ reason: 'Still offline' }).expect(200);
    const oldResolution = await source
      .getRepository(TicketHistory)
      .findOneByOrFail({ ticketId, eventType: 'reopened' as TicketHistory['eventType'] });
    expect(oldResolution.oldValue).toMatchObject({ resolution: 'Restarted router' });
    const resolvedAgain = await request(http)
      .post(`/tickets/${ticketId}/resolve`)
      .set('Cookie', agent)
      .send({ resolution: 'Replaced router' })
      .expect(200);
    const closed = await request(http).post(`/tickets/${ticketId}/close`).set('Cookie', requester).expect(200);
    expect(closed.body).toMatchObject({ status: 'closed', isSlaPaused: false });
    expect((closed.body as TicketResponse).slaDueAt).toBe((resolvedAgain.body as TicketResponse).slaDueAt);
    await request(http).patch(`/tickets/${ticketId}`).set('Cookie', admin).send({ title: 'Changed' }).expect(409);
  });

  it('filters overdue tickets before pagination and preserves overdue while paused', async () => {
    const response = await request(http)
      .post('/tickets')
      .set('Cookie', requester)
      .send({ title: `Late ${label}`, description: 'Details', branchId: branch.id, teamId, slaPolicyId: policyId })
      .expect(201);
    const id = (response.body as TicketResponse).id;
    await source.getRepository(Ticket).update(id, { slaDueAt: new Date(Date.now() - 10000) });
    await request(http).patch(`/tickets/${id}/assignment`).set('Cookie', agent).send({ assignedToId: agentUser.id }).expect(200);
    await request(http).post(`/tickets/${id}/start`).set('Cookie', agent).expect(200);
    const waited = await request(http)
      .post(`/tickets/${id}/wait`)
      .set('Cookie', agent)
      .send({ pendingReason: 'awaiting_requester', reason: 'Details' })
      .expect(200);
    expect((waited.body as TicketResponse).isOverdue).toBe(true);
    const page = await request(http).get(`/tickets?isOverdue=true&search=${label}&pageSize=1`).set('Cookie', agent).expect(200);
    expect((page.body as Page<TicketResponse>).totalItems).toBe(1);
    expect((page.body as Page<TicketResponse>).items[0].id).toBe(id);
    const cancelled = await request(http)
      .post(`/tickets/${id}/cancel`)
      .set('Cookie', requester)
      .send({ reason: 'No longer needed' })
      .expect(200);
    expect(cancelled.body).toMatchObject({ status: 'cancelled', isSlaPaused: false, isOverdue: false });
  });

  it('returns to the queue when assignment is removed and supports tickets without SLA', async () => {
    const opened = await request(http)
      .post('/tickets')
      .set('Cookie', requester)
      .send({ title: 'No SLA', description: 'Details', branchId: branch.id, teamId })
      .expect(201);
    const id = (opened.body as TicketResponse).id;
    expect(opened.body).toMatchObject({ slaDueAt: null, slaResolutionMinutes: null, isOverdue: false });
    await request(http).patch(`/tickets/${id}/assignment`).set('Cookie', agent).send({ assignedToId: agentUser.id }).expect(200);
    await request(http).post(`/tickets/${id}/start`).set('Cookie', agent).expect(200);
    await request(http)
      .post(`/tickets/${id}/wait`)
      .set('Cookie', agent)
      .send({ pendingReason: 'awaiting_requester', reason: 'Details' })
      .expect(200);
    expect(await source.getRepository(TicketSlaPause).countBy({ ticketId: id })).toBe(0);
    const queued = await request(http).patch(`/tickets/${id}/assignment`).set('Cookie', agent).send({ assignedToId: null }).expect(200);
    expect(queued.body).toMatchObject({ status: 'open', assignedToId: null, pendingReason: null });
  });

  it('automatically closes eligible resolved tickets as the system', async () => {
    const opened = await request(http)
      .post('/tickets')
      .set('Cookie', requester)
      .send({ title: 'Auto close', description: 'Details', branchId: branch.id, teamId })
      .expect(201);
    const id = (opened.body as TicketResponse).id;
    await request(http).patch(`/tickets/${id}/assignment`).set('Cookie', agent).send({ assignedToId: agentUser.id }).expect(200);
    await request(http).post(`/tickets/${id}/start`).set('Cookie', agent).expect(200);
    await request(http).post(`/tickets/${id}/resolve`).set('Cookie', agent).send({ resolution: 'Done' }).expect(200);
    await source.getRepository(Ticket).update(id, { autoCloseAt: new Date(Date.now() - 1000) });
    await app.get(TicketWorkflowService).autoClose();
    expect((await source.getRepository(Ticket).findOneByOrFail({ id })).status).toBe('closed');
    const event = await source
      .getRepository(TicketHistory)
      .findOneByOrFail({ ticketId: id, eventType: 'closed' as TicketHistory['eventType'] });
    expect(event.actorId).toBeNull();
  });
});
