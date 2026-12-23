-- CreateTable
CREATE TABLE `document_companion_docs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `documentId` INTEGER NOT NULL,
    `eventId` INTEGER NULL,
    `kind` VARCHAR(40) NOT NULL,
    `customLabel` VARCHAR(120) NULL,
    `referenceNo` VARCHAR(80) NULL,
    `amount` DECIMAL(15, 2) NULL,
    `docDate` DATETIME(3) NULL,
    `notes` TEXT NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `document_companion_docs_documentId_createdAt_idx`(`documentId`, `createdAt`),
    INDEX `document_companion_docs_eventId_idx`(`eventId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `document_companion_docs` ADD CONSTRAINT `document_companion_docs_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `documents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_companion_docs` ADD CONSTRAINT `document_companion_docs_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `document_events`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_companion_docs` ADD CONSTRAINT `document_companion_docs_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
