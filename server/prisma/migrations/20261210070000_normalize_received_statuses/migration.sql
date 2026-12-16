-- Bring documents that were already sitting at an office (from before the
-- receiving workflow) in line with the current model:
--   * held by the office that made it -> ON_HAND
--   * held by any other office/school -> RECEIVED
-- Pending transfers, completed, and archived documents are left untouched.

UPDATE `documents` d
JOIN `users` u ON d.`createdById` = u.`id`
SET d.`status` = 'ON_HAND'
WHERE d.`pendingReceipt` = 0
  AND d.`currentOfficeId` IS NOT NULL
  AND d.`currentOfficeId` = u.`officeId`
  AND d.`status` NOT IN ('COMPLETED', 'ARCHIVED');

UPDATE `documents` d
JOIN `users` u ON d.`createdById` = u.`id`
SET d.`status` = 'RECEIVED'
WHERE d.`pendingReceipt` = 0
  AND d.`currentOfficeId` IS NOT NULL
  AND (u.`officeId` IS NULL OR d.`currentOfficeId` <> u.`officeId`)
  AND d.`status` NOT IN ('COMPLETED', 'ARCHIVED');
