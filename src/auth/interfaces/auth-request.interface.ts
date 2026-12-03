import { Request } from 'express';
import { User } from '../../users/entity/user.entity';
import { Credential } from '../entities/credential.entity';
import { RefreshToken } from '../entities/refresh-token.entity';

export interface AccessTokenPayload {
  sub: string;
  authVersion: number;
  authenticatedAt: number;
}

export interface RefreshTokenPayload {
  sub: string;
  tokenId: string;
  authVersion: number;
  authenticatedAt: number;
}

export interface PasswordResetPayload {
  sub: string;
  purpose: 'password-reset';
  authVersion: number;
  passwordVersion: string;
}

export interface AuthRequest extends Request {
  cookies: Record<string, string | undefined>;
  user?: User;
  credential?: Credential;
  refreshToken?: RefreshToken;
  authenticatedAt?: number;
}
