import { Type } from "class-transformer";
import {
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";

export class OrganizationDto {
  @IsIn(["ISSUER", "KYC_PROVIDER", "COMPLIANCE_AGENT"])
  type!: string;
  @IsString() @IsNotEmpty() legalName!: string;
  @IsString() @IsNotEmpty() displayName!: string;
  @IsOptional() @IsString() jurisdiction?: string;
  @IsOptional() @IsString() registrationNumber?: string;
  @IsOptional() @IsString() website?: string;
}

export class SubmitOnboardingDto {
  @IsIn(["token_issuer", "kyc_provider", "compliance_owner"])
  requestedRole!: string;
  @IsString() @IsNotEmpty() walletAddress!: string;
  @ValidateNested() @Type(() => OrganizationDto)
  organization!: OrganizationDto;
  @IsObject() profile!: Record<string, unknown>;
}

export class ReviewDto {
  @IsIn(["APPROVED", "REJECTED"]) decision!: string;
  @IsOptional() @IsString() reason?: string;
}

export class ProviderAssignmentDto {
  @IsString() providerProfileId!: string;
  @IsArray() @ArrayNotEmpty() claimTopics!: number[];
}

export class CreateAssetApplicationDto {
  @IsIn(["PERMISSIONED", "STANDARD"]) tokenMode!: string;
@IsString() issuerOrganizationId!: string;
  @IsString() @IsNotEmpty() referenceId!: string;
  @IsString() @IsNotEmpty() name!: string;
  @IsString() @IsNotEmpty() symbol!: string;
  @IsInt() @Min(0) decimals!: number;
  @IsOptional() @IsString() assetCategory?: string;
  @IsString() description!: string;
  @IsString() legalOwner!: string;
  @IsString() tokenOwner!: string;
  @IsString() tokenIssuer!: string;
  @IsString() tokenController!: string;
  @IsOptional() @IsString() complianceAgentWallet?: string;
  @IsArray() requiredClaimTopics!: number[];
  @IsObject() complianceConfig!: Record<string, unknown>;
  @IsArray() @ValidateNested({ each: true }) @Type(() => ProviderAssignmentDto)
  providers!: ProviderAssignmentDto[];
  @IsOptional() @IsObject() metadata?: Record<string, unknown>;
  @IsOptional() @IsObject() documentMetadata?: Record<string, unknown>;
  @IsOptional() @IsString() initialSupply?: string;
  @IsOptional() @IsString() initialHolder?: string;
  @IsOptional() @IsString() mintingCap?: string;
}

export class InvestorProfileDto {
  @IsString() walletAddress!: string;
  @IsString() countryCode!: string;
  @IsOptional() @IsString() onchainIdAddress?: string;
  @IsOptional() @IsString() fullLegalName?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() dateOfBirth?: string;
  @IsOptional() @IsString() nationality?: string;
  @IsOptional() @IsString() residentialCountry?: string;
  @IsOptional() @IsString() phoneNumber?: string;
  @IsOptional() @IsString() occupation?: string;
  @IsOptional() @IsString() sourceOfFunds?: string;
  @IsOptional() @IsString() governmentIdType?: string;
  @IsOptional() @IsString() governmentIdNumber?: string;
  @IsOptional() @IsObject() address?: Record<string, unknown>;
  @IsOptional() @IsObject() documentMetadata?: Record<string, unknown>;
}

export class CreatePurchaseDto {
  @IsString() assetApplicationId!: string;
  @IsString() @IsNotEmpty() amount!: string;
}

export class ClaimDecisionDto {
  @IsIn(["APPROVED", "REJECTED"]) decision!: string;
  @IsOptional() @IsString() evidenceReference?: string;
  @IsOptional() @IsInt() expiresAt?: number;
  @IsOptional() @IsString() reason?: string;
}

export class RecordTransactionDto {
  @IsString() @Matches(/^[A-Fa-f0-9]{64}$/) txHash!: string;
  @IsIn(["DEPLOY_TOKEN_SUITE", "ISSUE_CLAIM", "REGISTER_IDENTITY", "MINT"])
  actionType!: string;
  @IsString() @Matches(/^zig1[0-9a-z]+$/) actorWallet!: string;
  @IsIn(["asset-application", "claim-review", "purchase-request"])
  workflowType!: string;
  @IsString() @MaxLength(100) workflowId!: string;
}
