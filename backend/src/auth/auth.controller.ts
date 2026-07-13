import { Body, Controller, Get, Post, UseGuards, Req, Res, UnauthorizedException } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Response, Request } from "express";
import { AuthService } from "./auth.service";
import { RegisterDto } from "./dto/register.dto";
import { LoginDto } from "./dto/login.dto";
import { RefreshDto } from "./dto/refresh.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { WalletChallengeDto, WalletVerifyDto } from "./dto/wallet-proof.dto";

@Controller("auth")
export class AuthController {
  constructor(private authService: AuthService) {}

  @Post("register")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) response: Response) {
    const tokens = await this.authService.register(
      dto.email,
      dto.password,
      dto.walletAddress,
      dto.requestedRole
    );
    this.setAuthCookies(response, tokens);
    return { authenticated: true };
  }

  @Post("login")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const tokens = await this.authService.login(dto.email, dto.password);
    this.setAuthCookies(response, tokens);
    return { authenticated: true };
  }

  @Post("refresh")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async refresh(
    @Req() request: Request,
    @Body() dto: RefreshDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const token = request.cookies?.rwa_refresh_token || dto.refreshToken;
    if (!token) throw new UnauthorizedException("Refresh cookie is missing");
    const tokens = await this.authService.refresh(token);
    this.setAuthCookies(response, tokens);
    return { authenticated: true };
  }

  @UseGuards(JwtAuthGuard)
  @Post("logout")
  async logout(@Req() req: { user: { userId: string } }, @Res({ passthrough: true }) response: Response) {
    await this.authService.logout(req.user.userId);
    response.clearCookie("rwa_access_token", this.cookieOptions());
    response.clearCookie("rwa_refresh_token", this.cookieOptions());
    return { success: true };
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  me(@Req() req: { user: { userId: string } }) {
    return this.authService.me(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post("wallet/challenge")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  walletChallenge(
    @Req() req: { user: { userId: string } },
    @Body() dto: WalletChallengeDto,
  ) {
    return this.authService.createWalletChallenge(req.user.userId, dto.walletAddress);
  }

  @UseGuards(JwtAuthGuard)
  @Post("wallet/verify")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  walletVerify(
    @Req() req: { user: { userId: string } },
    @Body() dto: WalletVerifyDto,
  ) {
    return this.authService.verifyWalletChallenge(
      req.user.userId,
      dto.challengeId,
      dto.publicKey,
      dto.signature,
    );
  }

  private setAuthCookies(response: Response, tokens: { accessToken: string; refreshToken: string }) {
    response.cookie("rwa_access_token", tokens.accessToken, {
      ...this.cookieOptions(),
      maxAge: 15 * 60 * 1000,
    });
    response.cookie("rwa_refresh_token", tokens.refreshToken, {
      ...this.cookieOptions(),
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
  }

  private cookieOptions() {
    const configuredSameSite = (process.env.AUTH_COOKIE_SAME_SITE || "strict").toLowerCase();
    const sameSite = (["strict", "lax", "none"].includes(configuredSameSite)
      ? configuredSameSite
      : "strict") as "strict" | "lax" | "none";
    const domain = process.env.AUTH_COOKIE_DOMAIN?.trim();

    return {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production" || sameSite === "none",
      sameSite,
      path: "/",
      ...(domain ? { domain } : {}),
    };
  }
}
