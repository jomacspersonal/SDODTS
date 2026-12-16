-- A document routed to several ACTION SLIP destinations keeps one tracking
-- number. Each destination still gets its own row (so it can be received,
-- routed, completed, or archived independently), so trackingNo is no longer
-- unique.
DROP INDEX `documents_trackingNo_key` ON `documents`;

CREATE INDEX `documents_trackingNo_idx` ON `documents`(`trackingNo`);
