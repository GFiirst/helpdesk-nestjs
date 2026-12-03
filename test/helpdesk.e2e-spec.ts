import { FieldEncryptionService } from '../src/security/field-encryption.service';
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
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { TicketAttachment } from '../src/tickets/entities/ticket-attachment.entity';
import { TicketComment } from '../src/tickets/entities/ticket-comment.entity';
import { TicketHistory } from '../src/tickets/entities/ticket-history.entity';
import { TicketsService } from '../src/tickets/tickets.service';
import { TicketAutoCloseService } from '../src/tickets/ticket-auto-close.service';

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
  let managerCookie: string;
  let unassignedAgent: string;
  let crossBranchAgent: string;
  let crossBranchUser: User;
  let otherBranch: Branches;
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
    otherBranch = await manager.save(Branches, manager.create(Branches, { name: `Other ${label}` }));
    const jwt = app.get(JwtService);
    async function account(roleName: UserRoles, userBranch: Branches) {
      let role = await manager.findOneBy(Roles, { role: roleName });
      role ??= manager.create(Roles, { role: roleName });
      role.permissions = [];
      for (const definition of Object.values(PERMISSIONS).flat()) {
        if (!(definition.roles as readonly UserRoles[]).includes(roleName)) continue;
        const [subject, action] = definition.permissions.split('.') as [Subjects, Action];
        let permission = await manager.findOneBy(Permissions, { subject, action });
        permission ??= await manager.save(Permissions, manager.create(Permissions, { subject, action }));
        role.permissions.push(permission);
      }
      await manager.save(role);
      const credential = await manager.save(
        Credential,
        manager.create(Credential, {
          emailHash: randomUUID(),
          emailEncrypted: app.get(FieldEncryptionService).encrypt(`${randomUUID()}@example.com`),
          password: 'unused',
        }),
      );
      const user = await manager.save(
        User,
        manager.create(User, { name: `${roleName} ${label}`, credential, roles: [role], branches: [userBranch] }),
      );
      return {
        user,
        cookie: `access_token=${jwt.sign({ sub: user.id, authVersion: credential.authVersion, authenticatedAt: Math.floor(Date.now() / 1000) })}`,
      };
    }
    admin = (await account(UserRoles.ADMIN, branch)).cookie;
    const actor = await account(UserRoles.USER, branch);
    requester = actor.cookie;
    requesterUser = actor.user;
    outsider = (await account(UserRoles.USER, otherBranch)).cookie;
    const support = await account(UserRoles.AGENT, branch);
    agent = support.cookie;
    agentUser = support.user;
    managerCookie = (await account(UserRoles.MANAGER, branch)).cookie;
    unassignedAgent = (await account(UserRoles.AGENT, branch)).cookie;
    const crossBranch = await account(UserRoles.AGENT, otherBranch);
    crossBranchAgent = crossBranch.cookie;
    crossBranchUser = crossBranch.user;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('publishes ticket request schemas and query parameters in Swagger', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Helpdesk').setVersion('1.0').build());
    const create = document.components?.schemas?.CreateTicketDto as { required: string[]; properties: Record<string, unknown> };
    expect(create.required).toEqual(expect.arrayContaining(['title', 'description', 'branchId']));
    expect(create.properties).toHaveProperty('slaPolicyId');
    const update = document.components?.schemas?.UpdateTicketDto as { properties: Record<string, unknown> };
    expect(Object.keys(update.properties).sort()).toEqual(['categoryId', 'description', 'title']);
    expect(document.paths['/tickets'].get?.parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'isOverdue' })]));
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

  it('requires both branch and team scope for agents and limits managers to their branches', async () => {
    await request(http).put(`/support-teams/${teamId}/members/${crossBranchUser.id}`).set('Cookie', admin).expect(200);
    await request(http).get(`/tickets/${ticketId}`).set('Cookie', managerCookie).expect(200);
    for (const cookie of [unassignedAgent, crossBranchAgent]) {
      await request(http).get(`/tickets/${ticketId}`).set('Cookie', cookie).expect(403);
      const filtered = await request(http).get(`/tickets?teamId=${teamId}&branchId=${branch.id}`).set('Cookie', cookie).expect(200);
      expect((filtered.body as Page<TicketResponse>).totalItems).toBe(0);
    }
    const foreign = await request(http)
      .post('/tickets')
      .set('Cookie', admin)
      .send({ title: 'Another branch', description: 'Details', branchId: otherBranch.id, requesterId: crossBranchUser.id, teamId })
      .expect(201);
    const foreignId = (foreign.body as TicketResponse).id;
    await request(http).get(`/tickets/${foreignId}`).set('Cookie', managerCookie).expect(403);
    const managerPage = await request(http).get(`/tickets?branchId=${otherBranch.id}`).set('Cookie', managerCookie).expect(200);
    expect((managerPage.body as Page<TicketResponse>).totalItems).toBe(0);
    await request(http).get(`/tickets/${foreignId}`).set('Cookie', admin).expect(200);
  });

  it('refreshes team scope on the next request after membership changes', async () => {
    await request(http).delete(`/support-teams/${teamId}/members/${agentUser.id}`).set('Cookie', admin).expect(204);
    try {
      await request(http).get(`/tickets/${ticketId}`).set('Cookie', agent).expect(403);
      const hidden = await request(http).get(`/tickets?teamId=${teamId}&branchId=${branch.id}`).set('Cookie', agent).expect(200);
      expect((hidden.body as Page<TicketResponse>).totalItems).toBe(0);
    } finally {
      await request(http).put(`/support-teams/${teamId}/members/${agentUser.id}`).set('Cookie', admin).expect(200);
    }
    await request(http).get(`/tickets/${ticketId}`).set('Cookie', agent).expect(200);
  });

  it('isolates visibility across simultaneous authenticated requests', async () => {
    const actors = [
      { cookie: requester, visible: true },
      { cookie: agent, visible: true },
      { cookie: managerCookie, visible: true },
      { cookie: outsider, visible: false },
      { cookie: unassignedAgent, visible: false },
      { cookie: crossBranchAgent, visible: false },
    ];
    await Promise.all(
      actors.map(async ({ cookie, visible }) => {
        const response = await request(http).get(`/tickets?search=Network%20${label}&pageSize=1`).set('Cookie', cookie).expect(200);
        expect((response.body as Page<TicketResponse>).totalItems).toBe(visible ? 1 : 0);
        await request(http)
          .get(`/tickets/${ticketId}`)
          .set('Cookie', cookie)
          .expect(visible ? 200 : 403);
      }),
    );
  });

  it('checks route permissions before calling the assignment service', async () => {
    const role = await source.getRepository(Roles).findOneOrFail({ where: { role: UserRoles.AGENT }, relations: { permissions: true } });
    const permissions = [...role.permissions];
    const assign = jest.spyOn(TicketsService.prototype, 'assign');
    try {
      role.permissions = permissions.filter((permission) => permission.subject !== 'ticket_assignment');
      await source.getRepository(Roles).save(role);
      await request(http).patch(`/tickets/${ticketId}/assignment`).set('Cookie', agent).send({ assignedToId: agentUser.id }).expect(403);
      expect(assign).not.toHaveBeenCalled();
    } finally {
      assign.mockRestore();
      role.permissions = permissions;
      await source.getRepository(Roles).save(role);
    }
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
    await app.get(TicketAutoCloseService).autoClose();
    expect((await source.getRepository(Ticket).findOneByOrFail({ id })).status).toBe('closed');
    const event = await source
      .getRepository(TicketHistory)
      .findOneByOrFail({ ticketId: id, eventType: 'closed' as TicketHistory['eventType'] });
    expect(event.actorId).toBeNull();
  });
  describe('Conversation and attachments', () => {
    let conversationId: string;
    let internalCommentId: string;
    let publicCommentId: string;
    let internalAttachmentId: string;
    let publicAttachmentId: string;
    const content = Buffer.from('Attachment test content');

    beforeAll(async () => {
      const opened = await request(http)
        .post('/tickets')
        .set('Cookie', requester)
        .send({ title: 'Conversation', description: 'Details', branchId: branch.id, teamId, slaPolicyId: policyId })
        .expect(201);
      conversationId = (opened.body as TicketResponse).id;
      await request(http)
        .patch(`/tickets/${conversationId}/assignment`)
        .set('Cookie', agent)
        .send({ assignedToId: agentUser.id })
        .expect(200);
      await request(http).post(`/tickets/${conversationId}/start`).set('Cookie', agent).expect(200);
    });

    it('keeps internal comments and their counts restricted to authorized support', async () => {
      await request(http)
        .post(`/tickets/${conversationId}/comments`)
        .set('Cookie', requester)
        .send({ content: 'Secret', isInternal: true })
        .expect(403);
      const internal = await request(http)
        .post(`/tickets/${conversationId}/comments`)
        .set('Cookie', agent)
        .send({ content: 'Internal diagnosis', isInternal: true })
        .expect(201);
      internalCommentId = (internal.body as { id: string }).id;
      const publicComment = await request(http)
        .post(`/tickets/${conversationId}/comments`)
        .set('Cookie', requester)
        .send({ content: 'Public details' })
        .expect(201);
      publicCommentId = (publicComment.body as { id: string }).id;
      const publicPage = await request(http).get(`/tickets/${conversationId}/comments?pageSize=1`).set('Cookie', requester).expect(200);
      expect((publicPage.body as Page<unknown>).totalItems).toBe(1);
      expect(JSON.stringify(publicPage.body)).not.toContain('Internal diagnosis');
      const supportPage = await request(http).get(`/tickets/${conversationId}/comments`).set('Cookie', agent).expect(200);
      expect((supportPage.body as Page<unknown>).totalItems).toBe(2);
      await request(http).get(`/tickets/${conversationId}/comments`).set('Cookie', outsider).expect(403);
    });

    it('resumes atomically on a public requester response while preserving other wait reasons', async () => {
      await request(http)
        .post(`/tickets/${conversationId}/wait`)
        .set('Cookie', agent)
        .send({ pendingReason: 'awaiting_requester', reason: 'Please send details' })
        .expect(200);
      const before = await source.getRepository(Ticket).findOneByOrFail({ id: conversationId });
      await request(http)
        .post(`/tickets/${conversationId}/comments`)
        .set('Cookie', agent)
        .send({ content: 'Note while waiting', isInternal: true })
        .expect(201);
      expect((await source.getRepository(Ticket).findOneByOrFail({ id: conversationId })).status).toBe('pending');
      await request(http)
        .post(`/tickets/${conversationId}/comments`)
        .set('Cookie', requester)
        .send({ content: 'Here are the details' })
        .expect(201);
      const after = await source.getRepository(Ticket).findOneByOrFail({ id: conversationId });
      expect(after.status).toBe('in_progress');
      expect(after.pendingReason).toBeNull();
      expect(after.slaDueAt!.getTime()).toBeGreaterThanOrEqual(before.slaDueAt!.getTime());
      const pauses = await request(http).get(`/tickets/${conversationId}/sla-pauses`).set('Cookie', requester).expect(200);
      expect((pauses.body as Page<{ endedAt: string | null }>).items.every((pause) => pause.endedAt !== null)).toBe(true);
      await request(http)
        .post(`/tickets/${conversationId}/wait`)
        .set('Cookie', agent)
        .send({ pendingReason: 'awaiting_supplier', reason: 'Vendor visit' })
        .expect(200);
      await request(http)
        .post(`/tickets/${conversationId}/comments`)
        .set('Cookie', requester)
        .send({ content: 'More details' })
        .expect(201);
      expect((await source.getRepository(Ticket).findOneByOrFail({ id: conversationId })).status).toBe('pending');
      await request(http).post(`/tickets/${conversationId}/resume`).set('Cookie', agent).expect(200);
    });

    it('filters internal events and payloads out of requester history', async () => {
      const history = await request(http).get(`/tickets/${ticketId}/history`).set('Cookie', requester).expect(200);
      expect((history.body as Page<{ isInternal: boolean }>).items.every((event) => !event.isInternal)).toBe(true);
      expect(JSON.stringify(history.body)).not.toContain('Production outage');
      const filtered = await request(http)
        .get(`/tickets/${ticketId}/history?eventType=priority_changed`)
        .set('Cookie', requester)
        .expect(200);
      expect((filtered.body as Page<unknown>).totalItems).toBe(0);
      const internal = await request(http).get(`/tickets/${ticketId}/history?eventType=priority_changed`).set('Cookie', agent).expect(200);
      expect((internal.body as Page<unknown>).totalItems).toBe(1);
    });

    it('stores encrypted attachments, inherits comment visibility and hides storage keys', async () => {
      const internal = await request(http)
        .post(`/tickets/${conversationId}/attachments`)
        .set('Cookie', agent)
        .field('commentId', internalCommentId)
        .attach('file', content, 'internal.txt')
        .expect(201);
      internalAttachmentId = (internal.body as { id: string }).id;
      expect(internal.body).not.toHaveProperty('storageKey');
      const uploaded = await request(http)
        .post(`/tickets/${conversationId}/attachments`)
        .set('Cookie', requester)
        .attach('file', content, 'public.txt')
        .expect(201);
      publicAttachmentId = (uploaded.body as { id: string }).id;
      expect(uploaded.body).toMatchObject({ extension: 'txt', size: String(content.length), deletedAt: null });
      const metadata = await source.getRepository(TicketAttachment).findOneByOrFail({ id: publicAttachmentId });
      const encrypted = await readFile(resolve(app.get(ConfigService).getOrThrow<string>('FILE_PATH'), metadata.storageKey));
      expect(encrypted.includes(content)).toBe(false);
      const list = await request(http).get(`/tickets/${conversationId}/attachments?pageSize=1`).set('Cookie', requester).expect(200);
      expect((list.body as Page<{ id: string }>).totalItems).toBe(1);
      expect((list.body as Page<{ id: string }>).items[0].id).toBe(publicAttachmentId);
      const downloaded = await request(http)
        .get(`/tickets/${conversationId}/attachments/${publicAttachmentId}/download`)
        .set('Cookie', requester)
        .expect(200);
      expect(downloaded.body).toEqual(content);
      expect(downloaded.headers['content-disposition']).toContain('attachment;');
      expect(downloaded.headers['x-content-type-options']).toBe('nosniff');
      await request(http)
        .get(`/tickets/${conversationId}/attachments/${internalAttachmentId}/download`)
        .set('Cookie', requester)
        .expect(403);
      await request(http).get(`/tickets/${conversationId}/attachments/${internalAttachmentId}/download`).set('Cookie', agent).expect(200);
      await request(http).get(`/tickets/${conversationId}/attachments/${publicAttachmentId}/download`).set('Cookie', outsider).expect(403);
      for (const cookie of [unassignedAgent, crossBranchAgent]) {
        await request(http).get(`/tickets/${conversationId}/comments`).set('Cookie', cookie).expect(403);
        await request(http).get(`/tickets/${conversationId}/history`).set('Cookie', cookie).expect(403);
        await request(http)
          .get(`/tickets/${conversationId}/attachments/${internalAttachmentId}/download`)
          .set('Cookie', cookie)
          .expect(403);
      }
    });

    it('rejects missing, invalid, oversized and cross-ticket attachments', async () => {
      await request(http).post(`/tickets/${conversationId}/attachments`).set('Cookie', requester).send({}).expect(400);
      await request(http)
        .post(`/tickets/${conversationId}/attachments`)
        .set('Cookie', requester)
        .attach('file', Buffer.from('not a PNG'), 'fake.png')
        .expect(415);
      const limit = app.get(ConfigService).getOrThrow<number>('FILE_MAX_BYTES');
      await request(http)
        .post(`/tickets/${conversationId}/attachments`)
        .set('Cookie', requester)
        .attach('file', Buffer.alloc(limit + 1, 65), 'large.txt')
        .expect(413);
      await request(http)
        .post(`/tickets/${conversationId}/attachments`)
        .set('Cookie', requester)
        .field('commentId', internalCommentId)
        .attach('file', content, 'secret.txt')
        .expect(403);
      const otherComment = await source.getRepository(TicketComment).findOneByOrFail({ ticketId });
      await request(http)
        .post(`/tickets/${conversationId}/attachments`)
        .set('Cookie', requester)
        .field('commentId', otherComment.id)
        .attach('file', content, 'wrong-ticket.txt')
        .expect(404);
      await request(http).get(`/tickets/${ticketId}/attachments/${publicAttachmentId}/download`).set('Cookie', requester).expect(404);
    });

    it('excludes soft-deleted attachments and attachments belonging to deleted comments', async () => {
      await source.getRepository(TicketAttachment).softDelete(publicAttachmentId);
      await request(http).get(`/tickets/${conversationId}/attachments/${publicAttachmentId}/download`).set('Cookie', requester).expect(404);
      await source.getRepository(TicketComment).softDelete(internalCommentId);
      await request(http).get(`/tickets/${conversationId}/attachments/${internalAttachmentId}/download`).set('Cookie', agent).expect(404);
      const response = await request(http).get(`/tickets/${conversationId}/attachments`).set('Cookie', agent).expect(200);
      expect((response.body as Page<unknown>).totalItems).toBe(0);
    });

    it('keeps each authenticated author during simultaneous comment writes', async () => {
      await Promise.all(
        [
          { cookie: requester, authorId: requesterUser.id },
          { cookie: agent, authorId: agentUser.id },
        ].map(async ({ cookie, authorId }) => {
          const response = await request(http)
            .post(`/tickets/${conversationId}/comments`)
            .set('Cookie', cookie)
            .send({ content: `Written by ${authorId}` })
            .expect(201);
          expect(response.body as { authorId: string }).toMatchObject({ authorId });
        }),
      );
    });

    it('leaves resolved messages out of transitions and makes terminal conversations read-only', async () => {
      await request(http).post(`/tickets/${conversationId}/resolve`).set('Cookie', agent).send({ resolution: 'Solved' }).expect(200);
      await request(http).post(`/tickets/${conversationId}/comments`).set('Cookie', requester).send({ content: 'Thanks' }).expect(201);
      expect((await source.getRepository(Ticket).findOneByOrFail({ id: conversationId })).status).toBe('resolved');
      await request(http).post(`/tickets/${conversationId}/close`).set('Cookie', requester).expect(200);
      await request(http).post(`/tickets/${conversationId}/comments`).set('Cookie', requester).send({ content: 'Too late' }).expect(409);
      await request(http)
        .post(`/tickets/${conversationId}/attachments`)
        .set('Cookie', requester)
        .attach('file', content, 'late.txt')
        .expect(409);
      // Retain a public comment identifier to verify the normal message response contains no entity relations.
      const comments = await request(http).get(`/tickets/${conversationId}/comments`).set('Cookie', requester).expect(200);
      expect((comments.body as Page<{ id: string }>).items.some((comment) => comment.id === publicCommentId)).toBe(true);
    });
  });
});
