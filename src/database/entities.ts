import { Credential } from 'src/auth/entities/credential.entity';
import { Roles } from 'src/roles/roles.entity';
import { RefreshToken } from 'src/auth/entities/refresh-token.entity';
import { User } from 'src/users/entity/user.entity';
import { Permissions } from 'src/permissions/permissions.entity';
import { Branches } from 'src/branches/branches.entity';
import { AuditLog } from 'src/audit/audit-log.entity';
import { Department } from 'src/departments/departments.entity';
import { SupportTeam } from 'src/support-teams/entities/support-team.entity';
import { SupportTeamMember } from 'src/support-teams/entities/support-team-member.entity';
import { SlaPolicy } from 'src/sla/entities/sla-policy.entity';
import { Ticket } from 'src/tickets/entities/ticket.entity';
import { TicketCategory } from 'src/tickets/entities/ticket-category.entity';
import { TicketComment } from 'src/tickets/entities/ticket-comment.entity';
import { TicketAttachment } from 'src/tickets/entities/ticket-attachment.entity';
import { TicketHistory } from 'src/tickets/entities/ticket-history.entity';
import { TicketSlaPause } from 'src/tickets/entities/ticket-sla-pause.entity';

export const entities = [
  Credential,
  User,
  Roles,
  Permissions,
  RefreshToken,
  Branches,
  AuditLog,
  Department,
  SupportTeam,
  SupportTeamMember,
  SlaPolicy,
  Ticket,
  TicketCategory,
  TicketComment,
  TicketAttachment,
  TicketHistory,
  TicketSlaPause,
];
