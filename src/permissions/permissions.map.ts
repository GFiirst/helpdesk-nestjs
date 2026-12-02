import { Action } from 'src/casl/enums/casl-action';
import { UserRoles } from 'src/roles/enums/user-roles';

export const PERMISSIONS = {
  manage: [
    {
      permissions: `manage.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
  ],
  user: [
    {
      permissions: `user.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
    {
      permissions: `user.${Action.Create}`,
      roles: [UserRoles.MANAGER],
    },
  ],
  support_team: [
    {
      permissions: `support_team.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
    {
      permissions: `support_team.${Action.Read}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT, UserRoles.USER],
    },
    {
      permissions: `support_team.${Action.Create}`,
      roles: [UserRoles.MANAGER],
    },
    {
      permissions: `support_team.${Action.Update}`,
      roles: [UserRoles.MANAGER],
    },
    {
      permissions: `support_team.${Action.Delete}`,
      roles: [UserRoles.MANAGER],
    },
  ],
  ticket_category: [
    {
      permissions: `ticket_category.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
    {
      permissions: `ticket_category.${Action.Read}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT, UserRoles.USER],
    },
    {
      permissions: `ticket_category.${Action.Create}`,
      roles: [UserRoles.MANAGER],
    },
    {
      permissions: `ticket_category.${Action.Update}`,
      roles: [UserRoles.MANAGER],
    },
  ],
  sla_policy: [
    {
      permissions: `sla_policy.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
    {
      permissions: `sla_policy.${Action.Read}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT, UserRoles.USER],
    },
    {
      permissions: `sla_policy.${Action.Create}`,
      roles: [UserRoles.MANAGER],
    },
    {
      permissions: `sla_policy.${Action.Update}`,
      roles: [UserRoles.MANAGER],
    },
  ],
  ticket: [
    {
      permissions: `ticket.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
    {
      permissions: `ticket.${Action.Read}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT, UserRoles.USER],
    },
    {
      permissions: `ticket.${Action.Create}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT, UserRoles.USER],
    },
    {
      permissions: `ticket.${Action.Update}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT, UserRoles.USER],
    },
  ],
  ticket_support: [
    {
      permissions: `ticket_support.${Action.Manage}`,
      roles: [UserRoles.ADMIN, UserRoles.MANAGER],
    },
    {
      permissions: `ticket_support.${Action.Read}`,
      roles: [UserRoles.AGENT],
    },
    {
      permissions: `ticket_support.${Action.Update}`,
      roles: [UserRoles.AGENT],
    },
  ],
  ticket_assignment: [
    {
      permissions: `ticket_assignment.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
    {
      permissions: `ticket_assignment.${Action.Update}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT],
    },
  ],
  ticket_priority: [
    {
      permissions: `ticket_priority.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
    {
      permissions: `ticket_priority.${Action.Update}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT],
    },
  ],
  ticket_on_behalf: [
    {
      permissions: `ticket_on_behalf.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
    {
      permissions: `ticket_on_behalf.${Action.Create}`,
      roles: [UserRoles.MANAGER],
    },
  ],
  ticket_internal: [
    {
      permissions: `ticket_internal.${Action.Manage}`,
      roles: [UserRoles.ADMIN],
    },
    {
      permissions: `ticket_internal.${Action.Read}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT],
    },
    {
      permissions: `ticket_internal.${Action.Create}`,
      roles: [UserRoles.MANAGER, UserRoles.AGENT],
    },
  ],
} as const;
