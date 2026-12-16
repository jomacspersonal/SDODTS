-- AlterTable
ALTER TABLE `documents` MODIFY `status` ENUM('IN_TRANSIT', 'RECEIVED', 'ON_HAND', 'SIGNED', 'UNSIGNED', 'FOR_REVISION', 'UNSIGNED_FOR_PROCESSING', 'FOR_SIGNATURE_APPROVAL', 'DISSEMINATED', 'COMPLETED', 'ARCHIVED') NOT NULL DEFAULT 'IN_TRANSIT';

-- AlterTable
ALTER TABLE `document_events` MODIFY `status` ENUM('IN_TRANSIT', 'RECEIVED', 'ON_HAND', 'SIGNED', 'UNSIGNED', 'FOR_REVISION', 'UNSIGNED_FOR_PROCESSING', 'FOR_SIGNATURE_APPROVAL', 'DISSEMINATED', 'COMPLETED', 'ARCHIVED') NULL;

-- A document recorded and still held by its maker is on hand, not received.
UPDATE `documents` d
JOIN `users` u ON d.`createdById` = u.`id`
SET d.`status` = 'ON_HAND'
WHERE d.`status` = 'RECEIVED'
  AND d.`pendingReceipt` = 0
  AND d.`currentOfficeId` = u.`officeId`;
