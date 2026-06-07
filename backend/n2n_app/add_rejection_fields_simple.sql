-- Simple SQL Script to add rejection tracking fields to mentor_selections table
-- Database: SQL Server (MSSQL)
-- Table: mentor_selections
-- Date: 2026-01-28
--
-- INSTRUCTIONS:
-- 1. Replace [YourDatabaseName] with your actual database name
-- 2. Run this script in SQL Server Management Studio or your SQL client
-- 3. Verify the columns were added successfully

USE [YourDatabaseName];  -- ⚠️ REPLACE WITH YOUR ACTUAL DATABASE NAME
GO

-- Add rejected_at column (DateTime, nullable)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('mentor_selections') AND name = 'rejected_at')
BEGIN
    ALTER TABLE mentor_selections ADD rejected_at DATETIME2 NULL;
    PRINT '✓ Column rejected_at added successfully';
END
ELSE
    PRINT '⚠ Column rejected_at already exists';
GO

-- Add rejection_reason column (NVARCHAR(500), nullable)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('mentor_selections') AND name = 'rejection_reason')
BEGIN
    ALTER TABLE mentor_selections ADD rejection_reason NVARCHAR(500) NULL;
    PRINT '✓ Column rejection_reason added successfully';
END
ELSE
    PRINT '⚠ Column rejection_reason already exists';
GO

-- Add rejected_by_id column (INT, nullable, foreign key to users table)
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('mentor_selections') AND name = 'rejected_by_id')
BEGIN
    ALTER TABLE mentor_selections ADD rejected_by_id INT NULL;
    PRINT '✓ Column rejected_by_id added successfully';
    
    -- Add foreign key constraint
    IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_mentor_selections_rejected_by')
    BEGIN
        ALTER TABLE mentor_selections
        ADD CONSTRAINT FK_mentor_selections_rejected_by
        FOREIGN KEY (rejected_by_id) REFERENCES users(id)
        ON DELETE SET NULL;
        PRINT '✓ Foreign key constraint added successfully';
    END
    ELSE
        PRINT '⚠ Foreign key constraint already exists';
END
ELSE
    PRINT '⚠ Column rejected_by_id already exists';
GO

-- Verify the columns were added
PRINT '';
PRINT '=== Verification ===';
SELECT 
    COLUMN_NAME AS 'Column Name',
    DATA_TYPE AS 'Data Type',
    IS_NULLABLE AS 'Nullable',
    CASE 
        WHEN CHARACTER_MAXIMUM_LENGTH IS NOT NULL 
        THEN CAST(CHARACTER_MAXIMUM_LENGTH AS VARCHAR) 
        ELSE '' 
    END AS 'Max Length'
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'mentor_selections'
    AND COLUMN_NAME IN ('rejected_at', 'rejection_reason', 'rejected_by_id')
ORDER BY COLUMN_NAME;
GO

PRINT '';
PRINT '=== Script completed successfully! ===';
PRINT 'You can now run: python manage.py migrate --fake n2n_api';
GO
