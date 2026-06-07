-- Diagnostic SQL Script to check rejected mentor requests
-- This helps diagnose why rejected requests might not be showing
-- Database: SQL Server (MSSQL)
-- Date: 2026-01-28

USE [YourDatabaseName];  -- ⚠️ REPLACE WITH YOUR ACTUAL DATABASE NAME
GO

PRINT '=== Checking mentor_selections table structure ===';
GO

-- Check if rejection fields exist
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

PRINT '';
PRINT '=== Checking all FIND_MY_MENTOR selections ===';
GO

-- Check all FIND_MY_MENTOR selections
SELECT 
    ms.id,
    ms.source,
    ms.submitted_at,
    ms.rejected_at,
    ms.rejection_reason,
    ms.rejected_by_id,
    m.user_id AS mentor_user_id,
    m.status AS mentor_status,
    me.user_id AS mentee_user_id
FROM mentor_selections ms
INNER JOIN mentors m ON ms.mentor_id = m.id
INNER JOIN mentees me ON ms.mentee_id = me.id
WHERE ms.source = 'FIND_MY_MENTOR'
ORDER BY ms.submitted_at DESC;
GO

PRINT '';
PRINT '=== Checking rejected requests (if fields exist) ===';
GO

-- Try to check rejected requests (will fail if fields don't exist)
BEGIN TRY
    SELECT 
        ms.id,
        ms.source,
        ms.submitted_at,
        ms.rejected_at,
        ms.rejection_reason,
        ms.rejected_by_id,
        u.name AS rejected_by_name,
        m.user_id AS mentor_user_id,
        m.status AS mentor_status,
        me.user_id AS mentee_user_id
    FROM mentor_selections ms
    INNER JOIN mentors m ON ms.mentor_id = m.id
    INNER JOIN mentees me ON ms.mentee_id = me.id
    LEFT JOIN users u ON ms.rejected_by_id = u.id
    WHERE ms.source = 'FIND_MY_MENTOR'
        AND ms.rejected_at IS NOT NULL
    ORDER BY ms.rejected_at DESC;
    
    PRINT '✓ Found rejected requests (if any)';
END TRY
BEGIN CATCH
    PRINT '✗ Error querying rejected_at field: ' + ERROR_MESSAGE();
    PRINT '  This means the rejected_at field does not exist in the database.';
    PRINT '  You need to run the migration or SQL script to add these fields.';
END CATCH
GO

PRINT '';
PRINT '=== Summary ===';
PRINT 'If rejected_at field does not exist, you need to:';
PRINT '1. Run the SQL script: add_rejection_fields_simple.sql';
PRINT '2. Or run Django migration: python manage.py makemigrations && python manage.py migrate';
GO
