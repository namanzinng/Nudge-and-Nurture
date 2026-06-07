-- =============================================================================
-- Remove unique from employee_code; add unique on employee_id (dedup only on EMPLOYEE_ID)
-- Database: SQL Server (MSSQL)
-- Run this if you applied 0013 with the old schema and need to align without Django migrate.
-- =============================================================================

-- Drop old unique constraint on employee_code (if it exists)
IF EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('employees') AND name = 'employees_employee_code_unique'
)
    ALTER TABLE employees DROP CONSTRAINT employees_employee_code_unique;

-- Allow NULL on employee_code (if column is NOT NULL)
IF EXISTS (
    SELECT 1 FROM sys.columns
    WHERE object_id = OBJECT_ID('employees') AND name = 'employee_code'
)
BEGIN
    ALTER TABLE employees ALTER COLUMN employee_code NVARCHAR(50) NULL;
END

-- Add unique constraint on employee_id (if not already present)
IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID('employees') AND name = 'employees_employee_id_unique'
)
    ALTER TABLE employees ADD CONSTRAINT employees_employee_id_unique UNIQUE (employee_id);

PRINT 'Employee dedup: unique on employee_code removed, unique on employee_id added.';
GO
