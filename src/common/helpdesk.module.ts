import { Module } from '@nestjs/common';
import { CaslModule } from 'src/casl/casl.module';
import { HelpdeskAccessService } from './helpdesk-access.service';

@Module({ imports: [CaslModule], providers: [HelpdeskAccessService], exports: [HelpdeskAccessService] })
export class HelpdeskModule {}
