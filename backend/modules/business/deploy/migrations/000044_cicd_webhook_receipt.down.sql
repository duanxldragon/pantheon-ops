-- Retained partial down: the replay guard is a pure de-duplication cache, so a
-- rollback drops it. The delivery audit rows in biz_cicd_webhook_event are
-- evidence that an external system called this deployment; a rollback must not
-- erase them, so that table is intentionally left in place.

DROP TABLE IF EXISTS biz_cicd_webhook_receipt;
