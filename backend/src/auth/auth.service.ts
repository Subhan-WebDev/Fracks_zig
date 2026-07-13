import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService, JwtSignOptions } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcryptjs";
import { PrismaService } from "../prisma/prisma.service";
import { Role } from "../common/types/role.enum";
import { randomBytes, randomUUID } from "node:crypto";
import { encodeSecp256k1Pubkey, makeSignDoc, pubkeyToAddress, serializeSignDoc } from "@cosmjs/amino";
import { Secp256k1, Secp256k1Signature, sha256 } from "@cosmjs/crypto";
import { fromBase64, toBase64, toUtf8 } from "@cosmjs/encoding";

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService
  ) {}

  async register(
    email: string,
    password: string,
    walletAddress?: string,
    requestedRole?: string
  ) {
    void walletAddress;
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new ConflictException("Email already registered");
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        roles: [Role.INVESTOR],
        requestedRole,
        roleStatus: "PENDING",
      },
    });

    return this.issueTokens(user.id, user.email, user.roles);
  }

  async login(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException("Invalid credentials");
    }

    return this.issueTokens(user.id, user.email, user.roles);
  }

  async refresh(refreshToken: string) {
    const payload = this.verifyRefreshToken(refreshToken);
    const session = await this.prisma.session.findFirst({
      where: {
        id: payload.sid,
        userId: payload.sub,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!session) {
      throw new UnauthorizedException("Session expired");
    }

    const matches = await bcrypt.compare(refreshToken, session.refreshTokenHash);
    if (!matches) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    if (!user) {
      throw new UnauthorizedException("Invalid user");
    }

    const rotation = await this.prisma.session.deleteMany({
      where: {
        id: session.id,
        userId: payload.sub,
        expiresAt: { gt: new Date() },
      },
    });
    if (rotation.count !== 1) {
      throw new UnauthorizedException("Refresh token has already been used");
    }

    return this.issueTokens(user.id, user.email, user.roles);
  }

  async logout(userId: string) {
    await this.prisma.session.deleteMany({ where: { userId } });
    return { success: true };
  }

  async me(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        walletAddress: true,
        roles: true,
        requestedRole: true,
        roleStatus: true,
        createdAt: true,
      },
    });
  }

  async createWalletChallenge(userId: string, walletAddress: string) {
    const normalized = walletAddress.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { walletAddress: normalized } });
    if (existing && existing.id !== userId) throw new ConflictException("Wallet is already bound to another account");
    const nonce = randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
    const challenge = await this.prisma.walletChallenge.create({
      data: { userId, walletAddress: normalized, nonce, expiresAt },
    });
    return {
      challengeId: challenge.id,
      message: this.walletMessage(userId, normalized, nonce, expiresAt),
      expiresAt: expiresAt.toISOString(),
    };
  }

  async verifyWalletChallenge(
    userId: string,
    challengeId: string,
    publicKeyBase64: string,
    signatureBase64: string,
  ) {
    const challenge = await this.prisma.walletChallenge.findUnique({ where: { id: challengeId } });
    if (!challenge || challenge.userId !== userId || challenge.usedAt || challenge.expiresAt <= new Date()) {
      throw new UnauthorizedException("Wallet challenge is invalid or expired");
    }
    let publicKey: Uint8Array;
    let signature: Secp256k1Signature;
    try {
      publicKey = fromBase64(publicKeyBase64);
      signature = Secp256k1Signature.fromFixedLength(fromBase64(signatureBase64));
    } catch {
      throw new BadRequestException("Wallet signature encoding is invalid");
    }
    const derived = pubkeyToAddress(encodeSecp256k1Pubkey(publicKey), "zig");
    if (derived.toLowerCase() !== challenge.walletAddress.toLowerCase()) {
      throw new UnauthorizedException("Signature public key does not control this wallet");
    }
    const message = this.walletMessage(
      challenge.userId,
      challenge.walletAddress,
      challenge.nonce,
      challenge.expiresAt,
    );
    const signDoc = makeSignDoc(
      [{
        type: "sign/MsgSignData",
        value: {
          signer: challenge.walletAddress,
          data: toBase64(toUtf8(message)),
        },
      }],
      { amount: [], gas: "0" },
      "",
      "",
      0,
      0,
    );
    const valid = Secp256k1.verifySignature(signature, sha256(serializeSignDoc(signDoc)), publicKey);
    if (!valid) throw new UnauthorizedException("Wallet signature is invalid");
    await this.prisma.$transaction([
      this.prisma.walletChallenge.update({ where: { id: challenge.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: userId }, data: { walletAddress: challenge.walletAddress } }),
      this.prisma.walletChallenge.deleteMany({
        where: { userId, id: { not: challenge.id }, usedAt: null },
      }),
    ]);
    return { verified: true, walletAddress: challenge.walletAddress };
  }

  private walletMessage(userId: string, wallet: string, nonce: string, expiresAt: Date) {
    return [
      "RWA Platform wallet ownership verification",
      "Account: " + userId,
      "Wallet: " + wallet,
      "Nonce: " + nonce,
      "Expires: " + expiresAt.toISOString(),
    ].join("\n");
  }

  private async issueTokens(userId: string, email: string, roles: string[]) {
    const accessSecret = this.configService.getOrThrow<string>("jwt.accessSecret");
    const refreshSecret = this.configService.getOrThrow<string>("jwt.refreshSecret");
    const accessExpiresIn = (this.configService.get<string>("jwt.accessExpiresIn") ||
      "15m") as JwtSignOptions["expiresIn"];
    const refreshExpiresIn = (this.configService.get<string>("jwt.refreshExpiresIn") ||
      "7d") as JwtSignOptions["expiresIn"];

    const sessionId = randomUUID();
    const accessToken = this.jwtService.sign(
      { sub: userId, email, roles, sid: sessionId },
      {
        secret: accessSecret,
        expiresIn: accessExpiresIn,
      }
    );

    const refreshToken = this.jwtService.sign(
      { sub: userId, email, roles, sid: sessionId },
      {
        secret: refreshSecret,
        expiresIn: refreshExpiresIn,
      }
    );

    const refreshTokenHash = await bcrypt.hash(refreshToken, 12);
    const expiresAt = this.parseExpiry(
      typeof refreshExpiresIn === "string" ? refreshExpiresIn : "7d"
    );

    await this.prisma.session.create({
      data: {
        id: sessionId,
        userId,
        refreshTokenHash,
        expiresAt,
      },
    });

    return { accessToken, refreshToken };
  }

  private verifyRefreshToken(token: string) {
    try {
      return this.jwtService.verify(token, {
        secret: this.configService.get<string>("jwt.refreshSecret"),
      }) as { sub: string; sid: string };
    } catch {
      throw new UnauthorizedException("Invalid refresh token");
    }
  }

  private parseExpiry(expiresIn: string) {
    const now = new Date();
    const match = expiresIn.match(/^(\d+)([smhd])$/);
    if (!match) {
      return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    }
    const value = parseInt(match[1], 10);
    const unit = match[2];
    const multipliers: Record<string, number> = {
      s: 1000,
      m: 60 * 1000,
      h: 60 * 60 * 1000,
      d: 24 * 60 * 60 * 1000,
    };
    return new Date(now.getTime() + value * multipliers[unit]);
  }
}
