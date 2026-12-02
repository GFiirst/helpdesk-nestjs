import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthRequest } from 'src/auth/interfaces/auth-request.interface';

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const user = context.switchToHttp().getRequest<AuthRequest>().user;
  if (!user) throw new UnauthorizedException();
  return user;
});
