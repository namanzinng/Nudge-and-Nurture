-- Fix inconsistent migration history: 0011 is applied but 0010 is not.
-- Run this once on your database, then run: python manage.py migrate
--
-- Inserts the missing 0010 migration record so Django stops complaining.

-- SQL Server:
IF NOT EXISTS (
  SELECT 1 FROM django_migrations
  WHERE app = N'n2n_api' AND name = N'0010_rename_n2n_api_otp_email_is_used_idx_otps_email_a61785_idx_and_more'
)
INSERT INTO django_migrations (app, name, applied)
VALUES (N'n2n_api', N'0010_rename_n2n_api_otp_email_is_used_idx_otps_email_a61785_idx_and_more', GETUTCDATE());
