-- =============================================================================
-- Create staging table for Excel employee data (before running insert_employees_from_staging.sql)
-- Database: SQL Server (MSSQL)
-- =============================================================================

IF OBJECT_ID('dbo.employees_staging', 'U') IS NOT NULL
    DROP TABLE dbo.employees_staging;
GO

CREATE TABLE dbo.employees_staging (
    EMPLOYEE_CODE           NVARCHAR(50)  NULL,
    EMPLOYEE_ID             NVARCHAR(50)  NULL,
    EMPLOYEE_NAME           NVARCHAR(255) NULL,
    ASSIGNMENT_TYPE         NVARCHAR(50)  NULL,
    ACTION_CODE             NVARCHAR(50)  NULL,
    ACTION_OF_DATE          DATE          NULL,
    DATE_OF_JOINING          DATE          NULL,
    ENTERPRISE_HIRE_DATE    DATE          NULL,
    ESSAR_COMPANY           NVARCHAR(255) NULL,
    BUSINESS_UNIT           NVARCHAR(255) NULL,
    USERNAME                NVARCHAR(100) NULL,
    WORK_EMAIL              NVARCHAR(254) NULL,
    COMPANY_ADDRESS         NVARCHAR(MAX) NULL,
    COMPANY_COUNTRY         NVARCHAR(100) NULL,
    COMPANY_CITY            NVARCHAR(100) NULL,
    POSTAL_CODE             NVARCHAR(20)  NULL,
    EMPLOYEE_GROUP          NVARCHAR(100) NULL,
    ESSAR_EXP               DECIMAL(5,2)  NULL,
    DEPARTMENT              NVARCHAR(255) NULL,
    BAND                    NVARCHAR(50)  NULL,
    DESIGNATION             NVARCHAR(255) NULL,
    LOCATION_NAME           NVARCHAR(255) NULL,
    COMPANY_STATE           NVARCHAR(100) NULL,
    BLOOD_GROUP             NVARCHAR(20)  NULL,
    PERSONAL_EMAIL          NVARCHAR(254) NULL,
    MOBILE_NUMBER           NVARCHAR(20)  NULL,
    REPORTING_MANAGER_NAME  NVARCHAR(255) NULL,
    REPORTING_MANAGER_ECODE NVARCHAR(50)  NULL,
    QUALIFICATION_DTL       NVARCHAR(MAX) NULL,
    EMERGENCY_CONTACT_NAME  NVARCHAR(255) NULL,
    EMERGENCY_CONTACT_NUMBER NVARCHAR(20) NULL,
    RELATIONSHIP            NVARCHAR(100) NULL
);

PRINT 'Table employees_staging created. Load Excel data into it, then run insert_employees_from_staging.sql';
GO
