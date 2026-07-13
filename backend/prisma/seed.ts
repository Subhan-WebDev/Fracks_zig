import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.PLATFORM_ADMIN_EMAIL;
  const password = process.env.PLATFORM_ADMIN_PASSWORD;
  const walletAddress = process.env.PLATFORM_ADMIN_WALLET;

  if (!email || !password || !walletAddress) {
    throw new Error(
      "Set PLATFORM_ADMIN_EMAIL, PLATFORM_ADMIN_PASSWORD, and PLATFORM_ADMIN_WALLET before seeding",
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await prisma.user.upsert({
    where: { email },
    create: {
      email,
      passwordHash,
      walletAddress,
      roles: ["admin", "platform_owner"],
      roleStatus: "APPROVED",
    },
    update: {
      passwordHash,
      walletAddress,
      roles: ["admin", "platform_owner"],
      roleStatus: "APPROVED",
    },
    select: { id: true, email: true, walletAddress: true, roles: true },
  });

  console.log(`Platform owner ready: ${admin.email} (${admin.walletAddress})`);
}

main()
  .finally(async () => prisma.$disconnect())
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
