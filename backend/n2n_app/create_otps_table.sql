-- =============================================
-- Script to create the 'otps' table for OTP management
-- Database: SQL Server
-- Table: otps
-- =============================================

USE [LMS]
GO

-- Drop table if it exists (optional - use with caution in production)
-- IF OBJECT_ID('dbo.otps', 'U') IS NOT NULL
--     DROP TABLE dbo.otps;
-- GO

-- Create the otps table
IF NOT EXISTS (SELECT * FROM sys.objects WHERE object_id = OBJECT_ID(N'[dbo].[otps]') AND type in (N'U'))
BEGIN
    CREATE TABLE [dbo].[otps] (
        [id] BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        [email] NVARCHAR(254) NOT NULL,
        [otp_code] NVARCHAR(6) NOT NULL,
        [created_at] DATETIME2 NOT NULL DEFAULT GETDATE(),
        [expires_at] DATETIME2 NOT NULL,
        [is_used] BIT NOT NULL DEFAULT 0,
        [attempts] INT NOT NULL DEFAULT 0
    );
    
    PRINT 'Table [otps] created successfully.';
END
ELSE
BEGIN
    PRINT 'Table [otps] already exists.';
END
GO

-- Create index on email column (for faster lookups)
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'otps_email_idx' AND object_id = OBJECT_ID('dbo.otps'))
BEGIN
    CREATE INDEX [otps_email_idx] ON [dbo].[otps] ([email]);
    PRINT 'Index [otps_email_idx] created successfully.';
END
ELSE
BEGIN
    PRINT 'Index [otps_email_idx] already exists.';
END
GO

-- Create composite index on (email, is_used) for efficient queries
IF NOT EXISTS (SELECT * FROM sys.indexes WHERE name = 'lms_api_otp_email_is_used_idx' AND object_id = OBJECT_ID('dbo.otps'))
BEGIN
    CREATE INDEX [lms_api_otp_email_is_used_idx] ON [dbo].[otps] ([email], [is_used]);
    PRINT 'Index [lms_api_otp_email_is_used_idx] created successfully.';
END
ELSE
BEGIN
    PRINT 'Index [lms_api_otp_email_is_used_idx] already exists.';
END
GO

-- Add comments/descriptions (optional)
EXEC sys.sp_addextendedproperty 
    @name = N'MS_Description', 
    @value = N'Table to store OTP codes for email-based authentication', 
    @level0type = N'SCHEMA', @level0name = N'dbo', 
    @level1type = N'TABLE', @level1name = N'otps';
GO

EXEC sys.sp_addextendedproperty 
    @name = N'MS_Description', 
    @value = N'Email address for which OTP is generated', 
    @level0type = N'SCHEMA', @level0name = N'dbo', 
    @level1type = N'TABLE', @level1name = N'otps',
    @level2type = N'COLUMN', @level2name = N'email';
GO

EXEC sys.sp_addextendedproperty 
    @name = N'MS_Description', 
    @value = N'6-digit OTP code', 
    @level0type = N'SCHEMA', @level0name = N'dbo', 
    @level1type = N'TABLE', @level1name = N'otps',
    @level2type = N'COLUMN', @level2name = N'otp_code';
GO

EXEC sys.sp_addextendedproperty 
    @name = N'MS_Description', 
    @value = N'Timestamp when OTP was created', 
    @level0type = N'SCHEMA', @level0name = N'dbo', 
    @level1type = N'TABLE', @level1name = N'otps',
    @level2type = N'COLUMN', @level2name = N'created_at';
GO

EXEC sys.sp_addextendedproperty 
    @name = N'MS_Description', 
    @value = N'Timestamp when OTP expires', 
    @level0type = N'SCHEMA', @level0name = N'dbo', 
    @level1type = N'TABLE', @level1name = N'otps',
    @level2type = N'COLUMN', @level2name = N'expires_at';
GO

EXEC sys.sp_addextendedproperty 
    @name = N'MS_Description', 
    @value = N'Flag indicating if OTP has been used', 
    @level0type = N'SCHEMA', @level0name = N'dbo', 
    @level1type = N'TABLE', @level1name = N'otps',
    @level2type = N'COLUMN', @level2name = N'is_used';
GO

EXEC sys.sp_addextendedproperty 
    @name = N'MS_Description', 
    @value = N'Number of verification attempts made with this OTP', 
    @level0type = N'SCHEMA', @level0name = N'dbo', 
    @level1type = N'TABLE', @level1name = N'otps',
    @level2type = N'COLUMN', @level2name = N'attempts';
GO

PRINT '=============================================';
PRINT 'OTP table creation script completed successfully!';
PRINT '=============================================';
GO
