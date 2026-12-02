import { Module } from '@nestjs/common';
import { CaslModule } from 'src/casl/casl.module';
import { CurrentUserService } from './current-user.service';

@Module({ imports: [CaslModule], providers: [CurrentUserService], exports: [CurrentUserService] })
export class CurrentUserModule {}
