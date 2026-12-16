-- Indexes that back the office and monthly report queries.
CREATE INDEX `document_events_action_createdAt_idx` ON `document_events`(`action`, `createdAt`);
CREATE INDEX `document_events_action_toOfficeId_idx` ON `document_events`(`action`, `toOfficeId`);
CREATE INDEX `document_events_action_fromOfficeId_idx` ON `document_events`(`action`, `fromOfficeId`);
