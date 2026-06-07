-- SQL Script to check Pending Mentor Requests based on the same conditions
-- Database: SQL Server (MSSQL)
-- This matches the backend query conditions exactly
-- Date: 2026-01-28

USE [YourDatabaseName];  -- ⚠️ REPLACE WITH YOUR ACTUAL DATABASE NAME
GO

PRINT '=== Pending Mentor Requests Query ===';
PRINT 'Conditions:';
PRINT '  1. source = FIND_MY_MENTOR';
PRINT '  2. mentor.status = NOMINATED';
PRINT '  3. mentor.created_by.is_staff = False (0)';
PRINT '  4. rejected_at IS NULL (if field exists)';
PRINT '';
GO

-- Check if rejected_at field exists
DECLARE @HasRejectedAtField BIT = 0;
IF EXISTS (
    SELECT 1 
    FROM INFORMATION_SCHEMA.COLUMNS 
    WHERE TABLE_NAME = 'mentor_selections' 
    AND COLUMN_NAME = 'rejected_at'
)
BEGIN
    SET @HasRejectedAtField = 1;
    PRINT '✓ rejected_at field exists - will filter out rejected requests';
END
ELSE
BEGIN
    PRINT '⚠ rejected_at field does NOT exist - will show all FIND_MY_MENTOR requests';
END
GO

-- Main query matching backend conditions
IF @HasRejectedAtField = 1
BEGIN
    -- Query WITH rejected_at filter
    SELECT 
        ms.id AS selection_id,
        ms.source,
        ms.points_allocated,
        ms.learning_goals,
        ms.submitted_at,
        ms.rejected_at,
        -- Mentee info
        me.id AS mentee_id,
        u_mentee.name AS mentee_name,
        u_mentee.employee_code AS mentee_employee_code,
        -- Mentor info
        m.id AS mentor_id,
        u_mentor.name AS mentor_name,
        u_mentor.employee_code AS mentor_employee_code,
        m.status AS mentor_status,
        -- Creator info
        u_creator.id AS creator_id,
        u_creator.name AS creator_name,
        u_creator.is_staff AS creator_is_staff
    FROM mentor_selections ms
    INNER JOIN mentors m ON ms.mentor_id = m.id
    INNER JOIN mentees me ON ms.mentee_id = me.id
    INNER JOIN users u_mentee ON me.user_id = u_mentee.id
    INNER JOIN users u_mentor ON m.user_id = u_mentor.id
    LEFT JOIN users u_creator ON m.created_by_id = u_creator.id
    WHERE ms.source = 'FIND_MY_MENTOR'
        AND m.status = 'NOMINATED'
        AND (u_creator.is_staff = 0 OR u_creator.is_staff IS NULL)  -- Created by non-staff (employee)
        AND ms.rejected_at IS NULL  -- Not rejected
    ORDER BY ms.submitted_at DESC;
END
ELSE
BEGIN
    -- Query WITHOUT rejected_at filter (fallback)
    SELECT 
        ms.id AS selection_id,
        ms.source,
        ms.points_allocated,
        ms.learning_goals,
        ms.submitted_at,
        NULL AS rejected_at,  -- Field doesn't exist
        -- Mentee info
        me.id AS mentee_id,
        u_mentee.name AS mentee_name,
        u_mentee.employee_code AS mentee_employee_code,
        -- Mentor info
        m.id AS mentor_id,
        u_mentor.name AS mentor_name,
        u_mentor.employee_code AS mentor_employee_code,
        m.status AS mentor_status,
        -- Creator info
        u_creator.id AS creator_id,
        u_creator.name AS creator_name,
        u_creator.is_staff AS creator_is_staff
    FROM mentor_selections ms
    INNER JOIN mentors m ON ms.mentor_id = m.id
    INNER JOIN mentees me ON ms.mentee_id = me.id
    INNER JOIN users u_mentee ON me.user_id = u_mentee.id
    INNER JOIN users u_mentor ON m.user_id = u_mentor.id
    LEFT JOIN users u_creator ON m.created_by_id = u_creator.id
    WHERE ms.source = 'FIND_MY_MENTOR'
        AND m.status = 'NOMINATED'
        AND (u_creator.is_staff = 0 OR u_creator.is_staff IS NULL)  -- Created by non-staff (employee)
    ORDER BY ms.submitted_at DESC;
END
GO

PRINT '';
PRINT '=== Summary Count ===';
GO

-- Count query
IF @HasRejectedAtField = 1
BEGIN
    SELECT COUNT(*) AS pending_count
    FROM mentor_selections ms
    INNER JOIN mentors m ON ms.mentor_id = m.id
    LEFT JOIN users u_creator ON m.created_by_id = u_creator.id
    WHERE ms.source = 'FIND_MY_MENTOR'
        AND m.status = 'NOMINATED'
        AND (u_creator.is_staff = 0 OR u_creator.is_staff IS NULL)
        AND ms.rejected_at IS NULL;
END
ELSE
BEGIN
    SELECT COUNT(*) AS pending_count
    FROM mentor_selections ms
    INNER JOIN mentors m ON ms.mentor_id = m.id
    LEFT JOIN users u_creator ON m.created_by_id = u_creator.id
    WHERE ms.source = 'FIND_MY_MENTOR'
        AND m.status = 'NOMINATED'
        AND (u_creator.is_staff = 0 OR u_creator.is_staff IS NULL);
END
GO

PRINT '';
PRINT '=== Diagnostic: Why requests might NOT appear ===';
PRINT '';
GO

-- Check all FIND_MY_MENTOR requests and why they might be excluded
SELECT 
    ms.id,
    ms.source,
    CASE 
        WHEN ms.source != 'FIND_MY_MENTOR' THEN '✗ Wrong source'
        WHEN m.status != 'NOMINATED' THEN '✗ Mentor not NOMINATED (status: ' + m.status + ')'
        WHEN u_creator.is_staff = 1 THEN '✗ Created by HR (is_staff=1)'
        WHEN ms.rejected_at IS NOT NULL THEN '✗ Already rejected'
        ELSE '✓ Should appear'
    END AS exclusion_reason,
    m.status AS mentor_status,
    u_creator.is_staff AS creator_is_staff,
    ms.rejected_at,
    ms.submitted_at
FROM mentor_selections ms
INNER JOIN mentors m ON ms.mentor_id = m.id
LEFT JOIN users u_creator ON m.created_by_id = u_creator.id
WHERE ms.source = 'FIND_MY_MENTOR'
ORDER BY ms.submitted_at DESC;
GO
