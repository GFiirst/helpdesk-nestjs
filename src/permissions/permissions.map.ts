import { Action } from 'src/casl/enums/casl-action';
import { UserRoles } from 'src/roles/enums/user-roles';

const everyone = [UserRoles.MANAGER, UserRoles.AGENT, UserRoles.USER];
const support = [UserRoles.MANAGER, UserRoles.AGENT];
const managers = [UserRoles.MANAGER];
const permission = (subject: string, action: Action, roles: UserRoles[]) => ({ permissions: `${subject}.${action}`, roles });
const catalog = (subject: string) => [
  permission(subject, Action.Read, everyone),
  permission(subject, Action.Create, managers),
  permission(subject, Action.Update, managers),
];

export const PERMISSIONS = {
  manage: [permission('manage', Action.Manage, [UserRoles.ADMIN])],
  user: [permission('user', Action.Create, managers)],
  support_team: [...catalog('support_team'), permission('support_team', Action.Delete, managers)],
  ticket_category: catalog('ticket_category'),
  sla_policy: catalog('sla_policy'),
  ticket: [
    permission('ticket', Action.Read, everyone),
    permission('ticket', Action.Create, everyone),
    permission('ticket', Action.Update, everyone),
  ],
  ticket_support: [
    permission('ticket_support', Action.Read, support),
    permission('ticket_support', Action.Update, support),
    permission('ticket_support', Action.Manage, managers),
  ],
  ticket_assignment: [permission('ticket_assignment', Action.Update, support)],
  ticket_priority: [permission('ticket_priority', Action.Update, support)],
  ticket_on_behalf: [permission('ticket_on_behalf', Action.Create, managers)],
  ticket_internal: [permission('ticket_internal', Action.Read, support), permission('ticket_internal', Action.Create, support)],
};
