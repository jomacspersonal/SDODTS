-- AlterTable
ALTER TABLE `document_types` ADD COLUMN `slaDays` INTEGER NULL;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `actorUserId` INTEGER NULL,
    `actorUsername` VARCHAR(64) NULL,
    `actorRole` VARCHAR(32) NULL,
    `actorOfficeId` INTEGER NULL,
    `action` VARCHAR(64) NOT NULL,
    `entityType` VARCHAR(32) NOT NULL,
    `entityId` INTEGER NULL,
    `documentId` INTEGER NULL,
    `trackingNo` VARCHAR(32) NULL,
    `details` JSON NULL,
    `ipAddress` VARCHAR(64) NULL,

    INDEX `audit_logs_createdAt_idx`(`createdAt`),
    INDEX `audit_logs_documentId_idx`(`documentId`),
    INDEX `audit_logs_actorUserId_idx`(`actorUserId`),
    INDEX `audit_logs_entityType_entityId_idx`(`entityType`, `entityId`),
    INDEX `audit_logs_action_createdAt_idx`(`action`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
