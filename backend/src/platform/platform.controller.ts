import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { RolesGuard } from "../common/guards/roles.guard";
import { Roles } from "../common/decorators/roles.decorator";
import { Role } from "../common/types/role.enum";
import {
  ClaimDecisionDto,
  CreateAssetApplicationDto,
  CreatePurchaseDto,
  InvestorProfileDto,
  RecordTransactionDto,
  ReviewDto,
  SubmitOnboardingDto,
} from "./dto/platform.dto";
import { PlatformService } from "./platform.service";

type AuthRequest = { user: { userId: string; roles: string[] } };

@Controller("platform")
@UseGuards(JwtAuthGuard, RolesGuard)
export class PlatformController {
  constructor(private readonly service: PlatformService) {}

  @Post("onboarding")
  submitOnboarding(@Req() req: AuthRequest, @Body() dto: SubmitOnboardingDto) {
    return this.service.submitOnboarding(req.user.userId, dto);
  }

  @Get("onboarding/me")
  myOnboarding(@Req() req: AuthRequest) {
    return this.service.onboardingFor(req.user.userId, false);
  }

  @Get("admin/onboarding")
  @Roles(Role.ADMIN, Role.PLATFORM_OWNER)
  allOnboarding(@Req() req: AuthRequest) {
    return this.service.onboardingFor(req.user.userId, true);
  }

  @Patch("admin/onboarding/:id")
  @Roles(Role.ADMIN, Role.PLATFORM_OWNER)
  reviewOnboarding(@Req() req: AuthRequest, @Param("id") id: string, @Body() dto: ReviewDto) {
    return this.service.reviewOnboarding(req.user.userId, id, dto);
  }

  @Get("providers")
  providers(@Query("kind") kind?: string) {
    return this.service.providers(kind);
  }

  @Post("asset-applications")
  @Roles(Role.TOKEN_ISSUER)
  createAsset(@Req() req: AuthRequest, @Body() dto: CreateAssetApplicationDto) {
    return this.service.createAssetApplication(req.user.userId, dto);
  }

  @Get("asset-applications")
  applications(@Req() req: AuthRequest) {
    const admin = req.user.roles.includes(Role.ADMIN) || req.user.roles.includes(Role.PLATFORM_OWNER);
    return this.service.assetApplications(req.user.userId, admin);
  }

  @Post("asset-applications/:id/submit")
  @Roles(Role.TOKEN_ISSUER)
  submitAsset(@Req() req: AuthRequest, @Param("id") id: string) {
    return this.service.submitAsset(req.user.userId, id);
  }

  @Patch("admin/asset-applications/:id")
  @Roles(Role.ADMIN, Role.PLATFORM_OWNER)
  reviewAsset(@Req() req: AuthRequest, @Param("id") id: string, @Body() dto: ReviewDto) {
    return this.service.reviewAsset(req.user.userId, id, dto);
  }

  @Post("admin/asset-applications/:id/deployment-intent")
  @Roles(Role.ADMIN, Role.PLATFORM_OWNER)
  deploymentIntent(@Param("id") id: string) {
    return this.service.deploymentIntent(id);
  }

  @Post("admin/asset-applications/:id/release-deployment")
  @Roles(Role.ADMIN, Role.PLATFORM_OWNER)
  releaseDeployment(@Param("id") id: string) {
    return this.service.releaseDeployment(id);
  }

  @Get("investor/profile")
  investor(@Req() req: AuthRequest) {
    return this.service.investor(req.user.userId);
  }

  @Post("investor/profile")
  upsertInvestor(@Req() req: AuthRequest, @Body() dto: InvestorProfileDto) {
    return this.service.upsertInvestor(req.user.userId, dto);
  }

  @Post("purchases")
  @Roles(Role.INVESTOR)
  createPurchase(@Req() req: AuthRequest, @Body() dto: CreatePurchaseDto) {
    return this.service.createPurchase(req.user.userId, dto);
  }

  @Get("compliance/assets")
  @Roles(Role.COMPLIANCE_OWNER)
  complianceAssets(@Req() req: AuthRequest) {
    return this.service.complianceAssets(req.user.userId);
  }

  @Get("marketplace")
  marketplace() {
    return this.service.marketplace();
  }

  @Get("marketplace/:id")
  marketplaceItem(@Param("id") id: string) {
    return this.service.marketplaceItem(id);
  }

  @Get("purchases")
  purchases(@Req() req: AuthRequest) {
    return this.service.purchases(req.user.userId, req.user.roles);
  }

  @Get("provider/tasks")
  @Roles(Role.KYC_PROVIDER)
  providerTasks(@Req() req: AuthRequest) {
    return this.service.providerTasks(req.user.userId);
  }

  @Patch("provider/tasks/:id")
  @Roles(Role.KYC_PROVIDER)
  decideClaim(@Req() req: AuthRequest, @Param("id") id: string, @Body() dto: ClaimDecisionDto) {
    return this.service.decideClaim(req.user.userId, id, dto);
  }

  @Post("issuer/purchases/:id/:action")
  @Roles(Role.TOKEN_ISSUER)
  issuerIntent(@Req() req: AuthRequest, @Param("id") id: string, @Param("action") action: "REGISTER_IDENTITY" | "MINT") {
    return this.service.issuerIntent(req.user.userId, id, action);
  }

  @Post("issuer/purchases/:id/release-mint")
  @Roles(Role.TOKEN_ISSUER)
  releaseMint(@Req() req: AuthRequest, @Param("id") id: string) {
    return this.service.releaseMint(req.user.userId, id);
  }

  @Post("transactions")
  recordTransaction(@Req() req: AuthRequest, @Body() dto: RecordTransactionDto) {
    return this.service.recordTransaction(req.user.userId, dto);
  }
}
