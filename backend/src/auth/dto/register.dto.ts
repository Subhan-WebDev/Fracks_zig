import { IsEmail, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @IsString()
  @Matches(/^zig1[0-9a-z]+$/)
  walletAddress?: string;

  @IsOptional()
  @IsString()
  @IsIn(["investor", "issuer"])
  requestedRole?: string;
}
