import { ForbiddenException, Injectable } from '@nestjs/common';
import { Action } from 'src/casl/enums/casl-action';
import { Subjects } from 'src/casl/enums/casl-subject';
import { Ticket } from 'src/tickets/entities/ticket.entity';
import { User } from 'src/users/entity/user.entity';
import { EntityManager } from 'typeorm';

@Injectable()
export class HelpdeskAccessService {
  can(user: User, action: Action, subject: Subjects): boolean {
    return user.roles.some((role) =>
      role.permissions.some(
        (permission) =>
          (permission.subject === 'manage' && permission.action === Action.Manage) ||
          (permission.subject === subject && (permission.action === action || permission.action === Action.Manage)),
      ),
    );
  }

  require(user: User, action: Action, subject: Subjects): void {
    if (!this.can(user, action, subject)) throw new ForbiddenException('Missing permission');
  }

  isAdmin(user: User): boolean {
    return this.can(user, Action.Manage, 'manage');
  }

  async scope(manager: EntityManager, user: User) {
    const account = await manager.findOne(User, { where: { id: user.id }, relations: { branches: true, teamMemberships: true } });
    if (!account) throw new ForbiddenException('User is unavailable');
    return { branches: account.branches.map((branch) => branch.id), teams: account.teamMemberships.map((member) => member.teamId) };
  }

  async requireBranch(manager: EntityManager, user: User, branchId: string): Promise<void> {
    if (!this.isAdmin(user) && !(await this.scope(manager, user)).branches.includes(branchId)) {
      throw new ForbiddenException('Branch is outside your scope');
    }
  }

  async isSupport(manager: EntityManager, user: User, ticket: Ticket): Promise<boolean> {
    if (this.isAdmin(user)) return true;
    if (!this.can(user, Action.Read, 'ticket_support')) return false;
    const scope = await this.scope(manager, user);
    return (
      scope.branches.includes(ticket.branchId) &&
      (this.can(user, Action.Manage, 'ticket_support') || (ticket.teamId !== null && scope.teams.includes(ticket.teamId)))
    );
  }

  async requireTicket(manager: EntityManager, user: User, ticket: Ticket): Promise<void> {
    this.require(user, Action.Read, 'ticket');
    if (ticket.requesterId !== user.id && !(await this.isSupport(manager, user, ticket))) {
      throw new ForbiddenException('Ticket is outside your scope');
    }
  }

  async requireSupport(manager: EntityManager, user: User, ticket: Ticket): Promise<void> {
    this.require(user, Action.Update, 'ticket_support');
    if (!(await this.isSupport(manager, user, ticket))) throw new ForbiddenException('Ticket is outside your support scope');
  }
}
