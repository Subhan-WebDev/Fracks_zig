import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ForbiddenException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import { PrismaService } from "../../prisma/prisma.service";
import { ROLES_KEY } from "../decorators/roles.decorator";
import { Role } from "../types/role.enum";

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private prisma: PrismaService,
    private config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles?.length) return true;

    const { user } = context.switchToHttp().getRequest();
    const userRoles: string[] = user?.roles || [];
    if (!requiredRoles.some((role) => userRoles.includes(role))) {
      throw new ForbiddenException("Insufficient role permissions");
    }

    const protectsPlatformAdministration = requiredRoles.includes(Role.ADMIN) || requiredRoles.includes(Role.PLATFORM_OWNER);
    if (protectsPlatformAdministration) {
      const configuredWallet = this.config.get<string>("PLATFORM_ADMIN_WALLET") || process.env.PLATFORM_ADMIN_WALLET;
      if (!configuredWallet) throw new ForbiddenException("Platform administrator wallet is not configured");
      const account = await this.prisma.user.findUnique({ where: { id: user.userId }, select: { walletAddress: true } });
      if (!account?.walletAddress || account.walletAddress.toLowerCase() !== configuredWallet.toLowerCase()) {
        throw new ForbiddenException("This operation is restricted to the configured platform administrator wallet");
      }
    }
    return true;
  }
}
