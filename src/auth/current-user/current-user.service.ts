import { ForbiddenException, Inject, Injectable, Scope, UnauthorizedException } from '@nestjs/common';
import { REQUEST } from '@nestjs/core';
import { CaslAbilityFactory } from 'src/casl/casl-ability.factory';
import { AppAbility } from 'src/casl/decorators/check-policies.decorator';
import { Action } from 'src/casl/enums/casl-action';
import { Subjects } from 'src/casl/enums/casl-subject';
import { AuthRequest } from '../interfaces/auth-request.interface';

@Injectable({ scope: Scope.REQUEST })
export class CurrentUserService {
  private userAbility?: AppAbility;

  constructor(
    @Inject(REQUEST) private readonly request: AuthRequest,
    private readonly caslAbilityFactory: CaslAbilityFactory,
  ) {}

  private get user() {
    if (!this.request?.user) throw new UnauthorizedException();
    return this.request.user;
  }

  get roles(): readonly string[] {
    return this.user.roles.map((role) => role.role);
  }

  get userId(): string {
    return this.user.id;
  }

  get branchIds(): readonly string[] {
    return (this.user.branches ?? []).map((branch) => branch.id);
  }

  get teamIds(): readonly string[] {
    return (this.user.teamMemberships ?? []).map((member) => member.teamId);
  }

  get ability(): AppAbility {
    this.userAbility ??= this.caslAbilityFactory.createForUser(this.user);
    return this.userAbility;
  }

  get isAdmin(): boolean {
    return this.ability.can(Action.Manage, 'manage');
  }

  can(action: Action, subject: Subjects): boolean {
    return this.isAdmin || this.ability.can(action, subject);
  }

  require(action: Action, subject: Subjects): void {
    if (!this.can(action, subject)) throw new ForbiddenException('Missing permission');
  }
}
