-- =============================================================================
-- Migration 0013: Employee central table (employees)
-- Database: SQL Server (MSSQL)
--
-- When to use:
--   Prefer: python manage.py migrate n2n_api
--   Use this script only if you need to apply the schema manually (e.g. no
--   Django env, or migrating a DB that Django cannot connect to).
--
-- How to run (SQL Server):
--   sqlcmd -S 172.24.33.191 -d NudgeNurture -U db_NudNurture -P <password> -i 0013_employee_central_table.sql
--   Or open in SSMS and execute against the NudgeNurture database.
-- =============================================================================

-- Create employees table
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'employees')
BEGIN
    CREATE TABLE employees (
        id BIGINT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        employee_code NVARCHAR(50) NULL,
        employee_id NVARCHAR(50) NULL,
        employee_name NVARCHAR(255) NULL,
        username NVARCHAR(100) NULL,
        assignment_type NVARCHAR(50) NULL,
        action_code NVARCHAR(50) NULL,
        action_of_date DATE NULL,
        date_of_joining DATE NULL,
        enterprise_hire_date DATE NULL,
        essar_company NVARCHAR(255) NULL,
        employee_group NVARCHAR(100) NULL,
        business_unit NVARCHAR(255) NULL,
        department NVARCHAR(255) NULL,
        designation NVARCHAR(255) NULL,
        band NVARCHAR(50) NULL,
        location_name NVARCHAR(255) NULL,
        company_state NVARCHAR(100) NULL,
        company_address NVARCHAR(MAX) NULL,
        company_country NVARCHAR(100) NULL,
        company_city NVARCHAR(100) NULL,
        postal_code NVARCHAR(20) NULL,
        essar_experience DECIMAL(5,2) NULL,
        work_email NVARCHAR(254) NULL,
        personal_email NVARCHAR(254) NULL,
        mobile_number NVARCHAR(20) NULL,
        reporting_manager_name NVARCHAR(255) NULL,
        reporting_manager_ecode NVARCHAR(50) NULL,
        qualification_dtl NVARCHAR(MAX) NULL,
        blood_group NVARCHAR(20) NULL,
        emergency_contact_name NVARCHAR(255) NULL,
        emergency_contact_number NVARCHAR(20) NULL,
        relationship NVARCHAR(100) NULL,
        data_source NVARCHAR(20) NOT NULL DEFAULT 'ORACLE',
        last_synced_at DATETIME2 NULL,
        created_at DATETIME2 NOT NULL DEFAULT GETDATE(),
        updated_at DATETIME2 NOT NULL DEFAULT GETDATE(),
        CONSTRAINT employees_employee_id_unique UNIQUE (employee_id)
    );

    -- Indexes (Django db_index + explicit Meta.indexes)
    CREATE INDEX employees_employee_id_idx ON employees(employee_id);
    CREATE INDEX employees_username_idx ON employees(username);
    CREATE INDEX employees_business_unit_idx ON employees(business_unit);
    CREATE INDEX employees_department_idx ON employees(department);
    CREATE INDEX employees_band_idx ON employees(band);
    CREATE INDEX employees_work_email_idx ON employees(work_email);
    CREATE INDEX employees_assign_type_idx ON employees(assignment_type);

    PRINT 'Table employees created with indexes.';
END
ELSE
    PRINT 'Table employees already exists.';
GO
