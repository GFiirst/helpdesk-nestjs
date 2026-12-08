import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { Response } from 'express';
import { Credential } from 'src/auth/entities/credential.entity';
import { Repository } from 'typeorm';
import { LoginCredentialsDto } from './dto/login-credentials.dto';
import { RefreshToken } from './entities/refresh-token.entity';
import { TokenStatus } from './enums/token-status';
import { AuthRequest, PasswordResetPayload, RefreshTokenPayload } from './interfaces/auth-request.interface';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { EmailService } from '../email/email.service';
import { FieldEncryptionService } from '../security/field-encryption.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(Credential)
    private credentialRepository: Repository<Credential>,
    @InjectRepository(RefreshToken)
    private refreshTokenRepository: Repository<RefreshToken>,
    private jwtService: JwtService,
    private configService: ConfigService,
    private emailService: EmailService,
    private fieldEncryptionService: FieldEncryptionService,
  ) {}

  async login(loginCredential: LoginCredentialsDto, req: AuthRequest, res: Response) {
    this.logger.log('Authentication started');
    const existingRefreshToken = req.cookies?.refresh_token;

    if (existingRefreshToken) {
      try {
        const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(existingRefreshToken, {
          secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        });

        const storedToken = await this.refreshTokenRepository.findOne({
          where: {
            id: payload.tokenId,
          },
        });

        if (storedToken && this.tokenMatches(existingRefreshToken, storedToken.tokenHash)) {
          storedToken.status = TokenStatus.REVOKED;

          await this.refreshTokenRepository.save(storedToken);
          this.logger.log('Existing refresh token revoked');
        }
      } catch {
        // Invalid or expired cookies are replaced by the new session.
        this.logger.warn('Invalid refresh token during login');
      }

      this.clearAuthCookies(res);
    }

    const normalizedEmail = this.fieldEncryptionService.normalizeEmail(loginCredential.email);
    const existingCredential = await this.credentialRepository.findOne({
      where: { emailHash: this.fieldEncryptionService.hashEmail(normalizedEmail) },
      relations: ['user', 'user.roles'],
    });

    if (!existingCredential) {
      this.logger.warn('Authentication failed: User not found');
      throw new UnauthorizedException('Invalid email or password');
    }

    const validPass = await bcrypt.compare(loginCredential.password, existingCredential.password);

    if (!validPass) {
      this.logger.warn('Authentication failed: Invalid password');
      throw new UnauthorizedException('Invalid email or password');
    }

    const maxSessions = this.configService.getOrThrow<number>('MAX_ACTIVE_SESSIONS');

    const activeSessions = await this.refreshTokenRepository.find({
      where: {
        credential: {
          id: existingCredential.id,
        },
        status: TokenStatus.ACTIVE,
      },
      order: {
        createdAt: 'ASC',
      },
    });

    if (activeSessions.length >= maxSessions) {
      const oldestSession = activeSessions[0];
      oldestSession.status = TokenStatus.REVOKED;
      await this.refreshTokenRepository.save(oldestSession);
      this.logger.log('Oldest session revoked due to max session limit');
    }

    const payload = {
      sub: existingCredential.user.id,
      authVersion: existingCredential.authVersion,
      authenticatedAt: Math.floor(Date.now() / 1000),
    };

    const accessExpirationMinutes = this.configService.getOrThrow<number>('JWT_ACCESS_EXPIRATION_MINUTES');
    const refreshExpirationDays = this.configService.getOrThrow<number>('JWT_REFRESH_EXPIRATION_DAYS');
    const accessExpiresAt = new Date(Date.now() + accessExpirationMinutes * 60_000);
    const refreshExpiresAt = new Date(Date.now() + refreshExpirationDays * 86_400_000);

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_SECRET'),
      expiresIn: accessExpirationMinutes * 60,
    });

    const refreshTokenEntity = new RefreshToken();

    refreshTokenEntity.tokenHash = randomBytes(32).toString('hex');
    refreshTokenEntity.userAgent = req.headers['user-agent'] || 'unknown';
    refreshTokenEntity.ip = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
    refreshTokenEntity.device = this.extractDevice(req.headers['user-agent']);
    refreshTokenEntity.expiresAt = refreshExpiresAt;
    refreshTokenEntity.credential = existingCredential;

    await this.refreshTokenRepository.save(refreshTokenEntity);

    const refreshToken = await this.jwtService.signAsync(
      {
        ...payload,
        tokenId: refreshTokenEntity.id,
      },
      {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: refreshExpirationDays * 86_400,
      },
    );

    refreshTokenEntity.tokenHash = this.hashToken(refreshToken);
    await this.refreshTokenRepository.save(refreshTokenEntity);

    this.setCookie(res, 'access_token', accessToken, accessExpiresAt);
    this.setCookie(res, 'refresh_token', refreshToken, refreshExpiresAt);
    this.logger.log('Authentication succeeded');

    return {
      expiresAt: accessExpiresAt,
      userInfo: this.toAuthenticatedUser(existingCredential),
    };
  }

  async refreshToken(req: AuthRequest, res: Response) {
    this.logger.log('Token refresh started');
    const credential = req.credential;

    if (!credential) {
      this.logger.warn('Token refresh failed: Credential not found');
      throw new UnauthorizedException('Refresh token is invalid');
    }

    const payload = {
      sub: credential.user.id,
      authVersion: credential.authVersion,
      authenticatedAt: req.authenticatedAt,
    };

    const expirationMinutes = this.configService.getOrThrow<number>('JWT_ACCESS_EXPIRATION_MINUTES');
    const expiresAt = new Date(Date.now() + expirationMinutes * 60_000);
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_SECRET'),
      expiresIn: expirationMinutes * 60,
    });

    this.setCookie(res, 'access_token', accessToken, expiresAt);
    this.logger.log('Token refresh succeeded');

    return {
      expiresAt,
    };
  }

  async logout(req: AuthRequest, res: Response) {
    this.logger.log('Logout started');
    const refreshToken = req.cookies?.refresh_token;

    if (refreshToken) {
      try {
        const payload = await this.jwtService.verifyAsync<RefreshTokenPayload>(refreshToken, {
          secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        });

        const storedToken = await this.refreshTokenRepository.findOne({
          where: {
            id: payload.tokenId,
          },
        });

        if (storedToken && this.tokenMatches(refreshToken, storedToken.tokenHash)) {
          storedToken.status = TokenStatus.REVOKED;

          await this.refreshTokenRepository.save(storedToken);
          this.logger.log('Refresh token revoked during logout');
        }
      } catch (error) {
        // Logout remains idempotent when the cookie is invalid or expired.
        const stack = error instanceof Error ? error.stack : undefined;
        this.logger.error('Error validating refresh token during logout', stack);
      }
    }

    this.clearAuthCookies(res);
    this.logger.log('Logout succeeded');

    return {
      success: true,
    };
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<void> {
    this.logger.log('Forgot password request started');
    this.emailService.ensureAvailable();

    const normalizedEmail = this.fieldEncryptionService.normalizeEmail(dto.email);
    const credential = await this.credentialRepository.findOne({
      where: { emailHash: this.fieldEncryptionService.hashEmail(normalizedEmail) },
      relations: ['user'],
    });

    if (!credential) {
      this.logger.log('Forgot password request finished for an unknown account');
      return;
    }

    const expirationMinutes = this.configService.getOrThrow<number>('JWT_RESET_EXPIRATION_MINUTES');
    const token = await this.jwtService.signAsync(
      {
        sub: credential.user.id,
        purpose: 'password-reset',
        authVersion: credential.authVersion,
        passwordVersion: this.hashToken(credential.password),
      } satisfies PasswordResetPayload,
      {
        secret: this.configService.getOrThrow<string>('JWT_RESET_SECRET'),
        expiresIn: expirationMinutes * 60,
      },
    );
    const frontendUrl = this.configService.getOrThrow<string>('FRONTEND_URL').replace(/\/$/, '');
    const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(token)}`;

    await this.emailService.sendPasswordReset(this.fieldEncryptionService.decrypt(credential.emailEncrypted), resetUrl);
    this.logger.log(`Password reset email sent for user: ${credential.user.id}`);
    this.logger.log(`Forgot password request finished for user: ${credential.user.id}`);
  }

  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    this.logger.log('Password reset request started');
    let payload: PasswordResetPayload;

    try {
      payload = await this.jwtService.verifyAsync<PasswordResetPayload>(dto.token, {
        secret: this.configService.getOrThrow<string>('JWT_RESET_SECRET'),
      });
    } catch {
      this.logger.warn('Invalid or expired token during password reset');
      throw new UnauthorizedException('Password reset token is invalid or expired');
    }

    if (payload.purpose !== 'password-reset') {
      this.logger.warn('Invalid token purpose during password reset');
      throw new UnauthorizedException('Password reset token is invalid');
    }

    const hashedPassword = await bcrypt.hash(dto.newPassword, this.configService.getOrThrow<number>('BCRYPT_SALT'));

    await this.credentialRepository.manager.transaction(async (manager) => {
      const credential = await manager.findOne(Credential, {
        where: { user: { id: payload.sub } },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        !credential ||
        payload.authVersion !== credential.authVersion ||
        !this.tokenMatches(credential.password, payload.passwordVersion)
      ) {
        this.logger.warn(`Password reset token was already used or invalidated for user: ${payload.sub}`);
        throw new UnauthorizedException('Password reset token is invalid or has already been used');
      }

      credential.password = hashedPassword;
      credential.authVersion += 1;
      await manager.save(credential);
      await manager.update(
        RefreshToken,
        {
          credential: { id: credential.id },
          status: TokenStatus.ACTIVE,
        },
        { status: TokenStatus.REVOKED },
      );
    });
    this.logger.log(`Password reset completed for user: ${payload.sub}`);
  }

  private extractDevice(userAgent?: string): string {
    if (!userAgent) {
      return 'Unknown';
    }

    if (userAgent.includes('Windows')) {
      return 'Windows';
    }

    if (userAgent.includes('Android')) {
      return 'Android';
    }

    if (userAgent.includes('iPhone')) {
      return 'iPhone';
    }

    if (userAgent.includes('Mac')) {
      return 'Mac';
    }

    if (userAgent.includes('Linux')) {
      return 'Linux';
    }

    return 'Unknown';
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private tokenMatches(token: string, storedHash: string): boolean {
    const incomingHash = Buffer.from(this.hashToken(token), 'hex');
    const expectedHash = Buffer.from(storedHash, 'hex');

    return incomingHash.length === expectedHash.length && timingSafeEqual(incomingHash, expectedHash);
  }

  private cookieOptions(expires?: Date) {
    return {
      httpOnly: true,
      secure: this.configService.getOrThrow<boolean>('COOKIE_SECURE'),
      sameSite: 'strict' as const,
      path: '/',
      ...(expires ? { expires } : {}),
    };
  }

  private setCookie(response: Response, name: 'access_token' | 'refresh_token', value: string, expires: Date): void {
    response.cookie(name, value, this.cookieOptions(expires));
  }

  private clearAuthCookies(response: Response): void {
    response.clearCookie('access_token', this.cookieOptions());
    response.clearCookie('refresh_token', this.cookieOptions());
  }

  private toAuthenticatedUser(credential: Credential) {
    return {
      id: credential.user.id,
      name: credential.user.name,
      email: this.fieldEncryptionService.decrypt(credential.emailEncrypted),
      roles: credential.user.roles?.map((role) => role.role) ?? [],
    };
  }
}
