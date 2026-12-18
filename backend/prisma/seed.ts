import { PrismaClient, Role } from "@prisma/client";
import * as bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding Admin User...");

  const passwordHash = await bcrypt.hash("Amul@2026!", 10);

  // Create only the admin user
  await prisma.user.create({
    data: {
      role: Role.ADMIN,
      name: "Amul Party Admin",
      shopName: "Howrah Central Amul Hub",
      phone: "8327252705",
      email: "admin@amulparty.com",
      passwordHash,
      address: "GT Road, Howrah 711101",
    },
  });

  console.log("✅ Admin user created successfully.");
  console.log("Email: admin@amulparty.com");
  console.log("Password: Amul@2026!");
}

main()
  .catch((error) => {
    console.error("❌ Admin seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
