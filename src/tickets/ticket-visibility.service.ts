import { ForbiddenException, Injectable } from '@nestjs/common';
import { Brackets, SelectQueryBuilder } from 'typeorm';
import { CurrentUserService } from 'src/auth/current-user/current-user.service';
import { Action } from 'src/casl/enums/casl-action';
import { Ticket } from './entities/ticket.entity';

@Injectable()
export class TicketVisibilityService {
  constructor(private readonly currentUserService: CurrentUserService) {}

  apply(query: SelectQueryBuilder<Ticket>): SelectQueryBuilder<Ticket> {
    if (this.currentUserService.isAdmin) return query;
    const scope = this.supportScope(query.alias);
    return query.andWhere(
      new Brackets((where) => {
        where
          .where(`${query.alias}.requesterId = :visibleRequesterId`, { visibleRequesterId: this.currentUserService.userId })
          .orWhere(scope.condition, scope.parameters);
      }),
    );
  }

  applySupport(query: SelectQueryBuilder<Ticket>): SelectQueryBuilder<Ticket> {
    const scope = this.supportScope(query.alias);
    return query.andWhere(scope.condition, scope.parameters);
  }

  private supportScope(alias: string): { condition: string; parameters: Record<string, unknown> } {
    if (this.currentUserService.isAdmin) return { condition: '1 = 1', parameters: {} };
    const branchIds = this.currentUserService.branchIds;
    const teamIds = this.currentUserService.teamIds;
    if (!this.currentUserService.can(Action.Read, 'ticket_support') || !branchIds.length) return { condition: '1 = 0', parameters: {} };
    if (this.currentUserService.can(Action.Manage, 'ticket_support')) {
      return { condition: `${alias}.branchId IN (:...visibleBranchIds)`, parameters: { visibleBranchIds: branchIds } };
    }
    if (!teamIds.length) return { condition: '1 = 0', parameters: {} };
    return {
      condition: `(${alias}.branchId IN (:...visibleBranchIds) AND ${alias}.teamId IN (:...visibleTeamIds))`,
      parameters: { visibleBranchIds: branchIds, visibleTeamIds: teamIds },
    };
  }

  requireBranch(branchId: string): void {
    if (!this.currentUserService.isAdmin && !this.currentUserService.branchIds.includes(branchId)) {
      throw new ForbiddenException('Branch is outside your scope');
    }
  }

  isSupport(ticket: Ticket): boolean {
    if (this.currentUserService.isAdmin) return true;
    return (
      this.currentUserService.can(Action.Read, 'ticket_support') &&
      this.currentUserService.branchIds.includes(ticket.branchId) &&
      (this.currentUserService.can(Action.Manage, 'ticket_support') ||
        (ticket.teamId !== null && this.currentUserService.teamIds.includes(ticket.teamId)))
    );
  }

  canReadInternal(ticket: Ticket): boolean {
    return this.currentUserService.can(Action.Read, 'ticket_internal') && this.isSupport(ticket);
  }

  requireTicket(ticket: Ticket): void {
    this.currentUserService.require(Action.Read, 'ticket');
    if (ticket.requesterId !== this.currentUserService.userId && !this.isSupport(ticket)) {
      throw new ForbiddenException('Ticket is outside your scope');
    }
  }

  requireSupport(ticket: Ticket): void {
    this.currentUserService.require(Action.Update, 'ticket_support');
    if (!this.isSupport(ticket)) throw new ForbiddenException('Ticket is outside your support scope');
  }
}
