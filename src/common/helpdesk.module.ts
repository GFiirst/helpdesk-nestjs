import { Module } from '@nestjs/common';
import { HelpdeskAccessService } from './helpdesk-access.service';

@Module({ providers: [HelpdeskAccessService], exports: [HelpdeskAccessService] })
export class HelpdeskModule {}
