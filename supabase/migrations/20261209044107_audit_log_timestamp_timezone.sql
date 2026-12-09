BEGIN;
SET LOCAL lock_timeout = '3s';

-- created_at is timestamptz. A Seoul wall-clock timestamp is not an instant.
ALTER TABLE public.os_audit_logs ALTER COLUMN created_at SET DEFAULT now();

COMMIT;
