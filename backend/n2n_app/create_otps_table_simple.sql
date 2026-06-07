-- =============================================
-- Simple Script to create the 'otps' table
-- Database: SQL Server
-- =============================================

USE [LMS]
GO

-- Create the otps table
CREATE TABLE [dbo].[otps] (
    [id] BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
    [email] NVARCHAR(254) NOT NULL,
    [otp_code] NVARCHAR(6) NOT NULL,
    [created_at] DATETIME2 NOT NULL DEFAULT GETDATE(),
    [expires_at] DATETIME2 NOT NULL,
    [is_used] BIT NOT NULL DEFAULT 0,
    [attempts] INT NOT NULL DEFAULT 0
);
GO

-- Create index on email column
CREATE INDEX [otps_email_idx] ON [dbo].[otps] ([email]);
GO

-- Create composite index on (email, is_used)
CREATE INDEX [lms_api_otp_email_is_used_idx] ON [dbo].[otps] ([email], [is_used]);
GO

PRINT 'OTP table created successfully!';
GO
