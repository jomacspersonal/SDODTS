-- CreateTable
CREATE TABLE `offices` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `color` VARCHAR(16) NOT NULL DEFAULT '#64748b',
    `parentId` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `offices_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `username` VARCHAR(64) NOT NULL,
    `fullName` VARCHAR(120) NOT NULL,
    `passwordHash` VARCHAR(255) NOT NULL,
    `role` VARCHAR(32) NOT NULL DEFAULT 'STAFF',
    `officeId` INTEGER NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `users_username_key`(`username`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `documents` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `trackingNo` VARCHAR(32) NOT NULL,
    `docType` VARCHAR(64) NULL,
    `subject` TEXT NOT NULL,
    `docDate` DATE NOT NULL,
    `value` DECIMAL(12, 2) NULL,
    `status` ENUM('IN_TRANSIT', 'RECEIVED', 'SIGNED', 'FOR_REVISION', 'DISSEMINATED', 'ARCHIVED') NOT NULL DEFAULT 'IN_TRANSIT',
    `currentOfficeId` INTEGER NULL,
    `createdById` INTEGER NOT NULL,
    `archivedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `documents_trackingNo_key`(`trackingNo`),
    INDEX `documents_status_idx`(`status`),
    INDEX `documents_currentOfficeId_idx`(`currentOfficeId`),
    INDEX `documents_docDate_idx`(`docDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_events` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `documentId` INTEGER NOT NULL,
    `fromOfficeId` INTEGER NULL,
    `toOfficeId` INTEGER NULL,
    `action` ENUM('CREATED', 'ROUTED', 'RECEIVED', 'STATUS_CHANGED', 'ARCHIVED', 'NOTE') NOT NULL,
    `status` ENUM('IN_TRANSIT', 'RECEIVED', 'SIGNED', 'FOR_REVISION', 'DISSEMINATED', 'ARCHIVED') NULL,
    `instructions` JSON NULL,
    `remarks` TEXT NULL,
    `actedById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `document_events_documentId_createdAt_idx`(`documentId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `counters` (
    `name` VARCHAR(32) NOT NULL,
    `value` INTEGER NOT NULL DEFAULT 0,

    PRIMARY KEY (`name`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `offices` ADD CONSTRAINT `offices_parentId_fkey` FOREIGN KEY (`parentId`) REFERENCES `offices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_officeId_fkey` FOREIGN KEY (`officeId`) REFERENCES `offices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `documents` ADD CONSTRAINT `documents_currentOfficeId_fkey` FOREIGN KEY (`currentOfficeId`) REFERENCES `offices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `documents` ADD CONSTRAINT `documents_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_events` ADD CONSTRAINT `document_events_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `documents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_events` ADD CONSTRAINT `document_events_fromOfficeId_fkey` FOREIGN KEY (`fromOfficeId`) REFERENCES `offices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_events` ADD CONSTRAINT `document_events_toOfficeId_fkey` FOREIGN KEY (`toOfficeId`) REFERENCES `offices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_events` ADD CONSTRAINT `document_events_actedById_fkey` FOREIGN KEY (`actedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
