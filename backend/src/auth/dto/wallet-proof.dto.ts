import { IsString, Matches, MaxLength } from "class-validator";

export class WalletChallengeDto {
  @IsString()
  @Matches(/^zig1[0-9a-z]+$/)
  walletAddress!: string;
}

export class WalletVerifyDto {
  @IsString()
  @MaxLength(100)
  challengeId!: string;

  @IsString()
  @MaxLength(128)
  publicKey!: string;

  @IsString()
  @MaxLength(256)
  signature!: string;
}
