import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ContextIdFactory } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { CaslModule } from 'src/casl/casl.module';
import { Action } from 'src/casl/enums/casl-action';
import { plainToInstance } from 'class-transformer';
import { User } from 'src/users/entity/user.entity';
import { AuthRequest } from '../interfaces/auth-request.interface';
import { CurrentUserModule } from './current-user.module';
import { CurrentUserService } from './current-user.service';

const requester = plainToInstance(User, {
  id: 'requester',
  branches: [{ id: 'branch' }],
  teamMemberships: [],
  roles: [{ permissions: [{ action: Action.Read, subject: 'ticket' }] }],
});
const admin = plainToInstance(User, {
  id: 'admin',
  branches: [],
  teamMemberships: [{ teamId: 'team' }],
  roles: [{ permissions: [{ action: Action.Manage, subject: 'manage' }] }],
});

describe('CurrentUserService', () => {
  it('isolates identity, scope and permissions between request contexts', async () => {
    const module = await Test.createTestingModule({ imports: [CurrentUserModule] }).compile();
    try {
      const requesterContext = ContextIdFactory.create();
      const adminContext = ContextIdFactory.create();
      module.registerRequestByContextId({ user: requester }, requesterContext);
      module.registerRequestByContextId({ user: admin }, adminContext);
      const [first, second] = await Promise.all([
        module.resolve(CurrentUserService, requesterContext),
        module.resolve(CurrentUserService, adminContext),
      ]);
      expect(first).not.toBe(second);
      expect(first.userId).toBe('requester');
      expect(first.branchIds).toEqual(['branch']);
      expect(first.teamIds).toEqual([]);
      expect(second.userId).toBe('admin');
      expect(second.teamIds).toEqual(['team']);
      expect(first.can(Action.Read, 'ticket')).toBe(true);
      expect(first.can(Action.Update, 'ticket_assignment')).toBe(false);
      expect(second.can(Action.Update, 'ticket_assignment')).toBe(true);
      expect(first.isAdmin).toBe(false);
      expect(() => first.require(Action.Update, 'ticket_assignment')).toThrow(ForbiddenException);
    } finally {
      await module.close();
    }
  });

  it('reads the authenticated principal lazily, after the guard populates the request', async () => {
    const module = await Test.createTestingModule({ imports: [CaslModule], providers: [CurrentUserService] }).compile();
    try {
      const context = ContextIdFactory.create();
      const request = {} as AuthRequest;
      module.registerRequestByContextId(request, context);
      const currentUser = await module.resolve(CurrentUserService, context);
      expect(() => currentUser.userId).toThrow(UnauthorizedException);
      expect(() => currentUser.can(Action.Read, 'ticket')).toThrow(UnauthorizedException);
      request.user = requester;
      expect(currentUser.userId).toBe(requester.id);
    } finally {
      await module.close();
    }
  });
});
