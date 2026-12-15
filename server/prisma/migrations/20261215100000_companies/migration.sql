-- DropIndex
DROP INDEX `integrations_provider_key` ON `integrations`;

-- DropIndex
DROP INDEX `teams_name_key` ON `teams`;

-- AlterTable
ALTER TABLE `activity_logs` ADD COLUMN `companyId` INTEGER NULL;
-- Everything logged so far happened in the one existing company.
UPDATE `activity_logs` SET `companyId` = 1;

-- AlterTable
ALTER TABLE `audiences` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `calendar_events` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `campaigns` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `clients` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `company_settings` ALTER COLUMN `id` DROP DEFAULT;

-- AlterTable
ALTER TABLE `expenses` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `export_jobs` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `import_jobs` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `integrations` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `login_challenges` ADD COLUMN `purpose` VARCHAR(16) NOT NULL DEFAULT 'login';

-- AlterTable
ALTER TABLE `marketing_contents` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `reports` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `tasks` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `teams` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN `employeeNo` INTEGER NULL,
    ADD COLUMN `isPlatformAdmin` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `whatsapp_messages` ADD COLUMN `companyId` INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE `companies` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(160) NOT NULL,
    `joinCode` VARCHAR(16) NOT NULL,
    `status` ENUM('PENDING', 'ACTIVE', 'SUSPENDED') NOT NULL DEFAULT 'ACTIVE',
    `ownerId` INTEGER NULL,
    `nextEmployeeNo` INTEGER NOT NULL DEFAULT 1,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `companies_joinCode_key`(`joinCode`),
    INDEX `companies_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invitations` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `companyId` INTEGER NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `roleKey` ENUM('ADMIN', 'MANAGER', 'EMPLOYEE', 'CLIENT') NOT NULL,
    `tokenHash` VARCHAR(128) NOT NULL,
    `invitedById` INTEGER NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `acceptedAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `invitations_tokenHash_key`(`tokenHash`),
    INDEX `invitations_companyId_email_idx`(`companyId`, `email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;


-- ── Existing data becomes company #1 ─────────────────────────────────────────
INSERT INTO `companies` (`id`, `name`, `joinCode`, `status`, `createdAt`, `updatedAt`)
SELECT 1, COALESCE((SELECT `companyName` FROM `company_settings` WHERE `id` = 1), 'Lumen Marketing'),
       CONCAT('LUM-', UPPER(SUBSTRING(MD5(RAND()), 1, 4))), 'ACTIVE', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3);
INSERT IGNORE INTO `company_settings` (`id`, `updatedAt`) VALUES (1, CURRENT_TIMESTAMP(3));

-- The first administrator owns it and is the platform admin (temporary, for the demo).
UPDATE `companies` SET `ownerId` = (SELECT MIN(u.`id`) FROM `users` u JOIN `roles` r ON r.`id` = u.`roleId` WHERE r.`key` = 'ADMIN') WHERE `id` = 1;
UPDATE `users` SET `isPlatformAdmin` = true WHERE `id` = (SELECT `ownerId` FROM `companies` WHERE `id` = 1);

-- Staff numbers EMP-0001, EMP-0002, … in sign-up order (clients don't get one).
UPDATE `users` u JOIN (
  SELECT x.`id`, ROW_NUMBER() OVER (ORDER BY x.`id`) AS rn
  FROM `users` x JOIN `roles` r ON r.`id` = x.`roleId` WHERE r.`key` <> 'CLIENT'
) n ON n.`id` = u.`id` SET u.`employeeNo` = n.rn;
UPDATE `companies` SET `nextEmployeeNo` = COALESCE((SELECT MAX(`employeeNo`) FROM `users`), 0) + 1 WHERE `id` = 1;

-- New rows must name their company explicitly from now on.
ALTER TABLE `audiences` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `calendar_events` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `campaigns` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `clients` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `expenses` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `export_jobs` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `import_jobs` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `integrations` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `marketing_contents` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `reports` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `tasks` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `teams` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `users` ALTER COLUMN `companyId` DROP DEFAULT;
ALTER TABLE `whatsapp_messages` ALTER COLUMN `companyId` DROP DEFAULT;

-- CreateIndex
CREATE UNIQUE INDEX `integrations_companyId_provider_key` ON `integrations`(`companyId`, `provider`);

-- CreateIndex
CREATE UNIQUE INDEX `teams_companyId_name_key` ON `teams`(`companyId`, `name`);

-- CreateIndex
CREATE UNIQUE INDEX `users_companyId_employeeNo_key` ON `users`(`companyId`, `employeeNo`);

-- AddForeignKey
ALTER TABLE `invitations` ADD CONSTRAINT `invitations_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invitations` ADD CONSTRAINT `invitations_invitedById_fkey` FOREIGN KEY (`invitedById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `clients` ADD CONSTRAINT `clients_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `campaigns` ADD CONSTRAINT `campaigns_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audiences` ADD CONSTRAINT `audiences_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `teams` ADD CONSTRAINT `teams_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `marketing_contents` ADD CONSTRAINT `marketing_contents_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `calendar_events` ADD CONSTRAINT `calendar_events_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reports` ADD CONSTRAINT `reports_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `integrations` ADD CONSTRAINT `integrations_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `whatsapp_messages` ADD CONSTRAINT `whatsapp_messages_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `activity_logs` ADD CONSTRAINT `activity_logs_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `import_jobs` ADD CONSTRAINT `import_jobs_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `export_jobs` ADD CONSTRAINT `export_jobs_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_settings` ADD CONSTRAINT `company_settings_id_fkey` FOREIGN KEY (`id`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

