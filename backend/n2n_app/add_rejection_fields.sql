-- SQL Script to add rejection tracking fields to mentor_selections table
-- Database: SQL Server (MSSQL)
-- Table: mentor_selections
-- Date: 2026-01-28

USE [YourDatabaseName];  -- Replace with your actual database name
GO

-- Check if columns already exist before adding them
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('mentor_selections') AND name = 'rejected_at')
BEGIN
    ALTER TABLE mentor_selections
    ADD rejected_at DATETIME2 NULL;
    PRINT 'Column rejected_at added successfully';
END
ELSE
BEGIN
    PRINT 'Column rejected_at already exists';
END
GO

IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('mentor_selections') AND name = 'rejection_reason')
BEGIN
    ALTER TABLE mentor_selections
    ADD rejection_reason NVARCHAR(500) NULL;
    PRINT 'Column rejection_reason added successfully';
END
ELSE
BEGIN
    PRINT 'Column rejection_reason already exists';
END
GO

-- Add rejected_by_id column (foreign key to users table)
-- Based on the model, the users table is named 'users'
IF NOT EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('mentor_selections') AND name = 'rejected_by_id')
BEGIN
    ALTER TABLE mentor_selections
    ADD rejected_by_id INT NULL;
    
    -- Add foreign key constraint to users table
    ALTER TABLE mentor_selections
    ADD CONSTRAINT FK_mentor_selections_rejected_by
    FOREIGN KEY (rejected_by_id) REFERENCES users(id)
    ON DELETE SET NULL;
    
    PRINT 'Column rejected_by_id added successfully with foreign key to users table';
END
ELSE
BEGIN
    PRINT 'Column rejected_by_id already exists';
END
GO

-- Verify the columns were added
SELECT 
    COLUMN_NAME,
    DATA_TYPE,
    IS_NULLABLE,
    CHARACTER_MAXIMUM_LENGTH
FROM INFORMATION_SCHEMA.COLUMNS
WHERE TABLE_NAME = 'mentor_selections'
    AND COLUMN_NAME IN ('rejected_at', 'rejection_reason', 'rejected_by_id')
ORDER BY COLUMN_NAME;
GO

PRINT 'Script completed. Please verify the output above.';
GO
