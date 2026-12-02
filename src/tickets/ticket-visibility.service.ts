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
    const alias = query.alias;
    const branchIds = this.currentUserService.branchIds;
    const teamIds = this.currentUserService.teamIds;
    return query.andWhere(
      new Brackets((where) => {
        where.where(`${alias}.requesterId = :visibleRequesterId`, { visibleRequesterId: this.currentUserService.userId });
        if (!this.currentUserService.can(Action.Read, 'ticket_support') || !branchIds.length) return;
        if (this.currentUserService.can(Action.Manage, 'ticket_support')) {
          where.orWhere(`${alias}.branchId IN (:...visibleBranchIds)`, { visibleBranchIds: branchIds });
        } else if (teamIds.length) {
          where.orWhere(`(${alias}.branchId IN (:...visibleBranchIds) AND ${alias}.teamId IN (:...visibleTeamIds))`, {
            visibleBranchIds: branchIds,
            visibleTeamIds: teamIds,
          });
        }
      }),
    );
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
