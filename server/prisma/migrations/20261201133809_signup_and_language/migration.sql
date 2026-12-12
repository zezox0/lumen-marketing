-- AlterTable
ALTER TABLE `company_settings` ADD COLUMN `allowSignup` BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `language` VARCHAR(8) NOT NULL DEFAULT 'en',
    ADD COLUMN `signupPending` BOOLEAN NOT NULL DEFAULT false;
