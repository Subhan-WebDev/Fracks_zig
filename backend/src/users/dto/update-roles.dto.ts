import { ArrayNotEmpty, IsArray, IsEnum, IsIn, IsOptional } from "class-validator";
import { Role } from "../../common/types/role.enum";

export class UpdateRolesDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(Role, { each: true })
  roles!: Role[];

  @IsOptional()
  @IsIn(["PENDING", "APPROVED", "REJECTED", "SUSPENDED"])
  roleStatus?: string;
}
