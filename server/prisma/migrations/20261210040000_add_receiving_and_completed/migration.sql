-- AlterTable
ALTER TABLE `documents` MODIFY `status` ENUM('IN_TRANSIT', 'RECEIVED', 'SIGNED', 'FOR_REVISION', 'UNSIGNED_FOR_PROCESSING', 'DISSEMINATED', 'COMPLETED', 'ARCHIVED') NOT NULL DEFAULT 'IN_TRANSIT';

-- AlterTable
ALTER TABLE `document_events` MODIFY `status` ENUM('IN_TRANSIT', 'RECEIVED', 'SIGNED', 'FOR_REVISION', 'UNSIGNED_FOR_PROCESSING', 'DISSEMINATED', 'COMPLETED', 'ARCHIVED') NULL;

-- AlterTable
ALTER TABLE `document_events` MODIFY `action` ENUM('CREATED', 'ROUTED', 'RECEIVED', 'STATUS_CHANGED', 'COMPLETED', 'ARCHIVED', 'NOTE') NOT NULL;

-- AlterTable
ALTER TABLE `documents` ADD COLUMN `pendingReceipt` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `completedAt` DATETIME(3) NULL;

-- Index for the incoming/current tabs
CREATE INDEX `documents_pendingReceipt_idx` ON `documents`(`pendingReceipt`);
