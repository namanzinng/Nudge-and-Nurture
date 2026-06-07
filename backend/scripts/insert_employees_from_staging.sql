-- =============================================================================
-- Insert/Update employees from staging table (e.g. after loading Excel data)
-- Database: SQL Server (MSSQL)
--
-- Prerequisites:
--   1. Create a staging table with columns matching your Excel (see below).
--   2. Load Excel data into that table (e.g. SSIS, SSMS Import, or BULK INSERT).
--   3. Run this script.
--
-- Staging table column names (Excel-style, any case):
--   EMPLOYEE_CODE, EMPLOYEE_ID, EMPLOYEE_NAME, ASSIGNMENT_TYPE, ACTION_CODE,
--   ACTION_OF_DATE, DATE_OF_JOINING, ENTERPRISE_HIRE_DATE, ESSAR_COMPANY,
--   BUSINESS_UNIT, USERNAME, WORK_EMAIL, COMPANY_ADDRESS, COMPANY_COUNTRY,
--   COMPANY_CITY, POSTAL_CODE, EMPLOYEE_GROUP, ESSAR_EXP, DEPARTMENT, BAND,
--   DESIGNATION, LOCATION_NAME, COMPANY_STATE, BLOOD_GROUP, PERSONAL_EMAIL,
--   MOBILE_NUMBER, REPORTING_MANAGER_NAME, REPORTING_MANAGER_ECODE,
--   QUALIFICATION_DTL, EMERGENCY_CONTACT_NAME, EMERGENCY_CONTACT_NUMBER, RELATIONSHIP
--
-- Example: create staging table (run once, then use Import or BULK INSERT)
-- =============================================================================

-- Duplication: one row per EMPLOYEE_ID from staging (duplicate EMPLOYEE_IDs removed). Match on employee_id: update if exists, else insert.
-- EMPLOYEE_ID cast to NVARCHAR so numeric/scientific (e.g. 1e+014) from Excel is consistent.

MERGE INTO employees AS t
USING (
    SELECT employee_code, employee_id, employee_name, assignment_type, action_code,
           action_of_date, date_of_joining, enterprise_hire_date, essar_company,
           business_unit, username, work_email, company_address, company_country,
           company_city, postal_code, employee_group, essar_experience, department,
           band, designation, location_name, company_state, blood_group,
           personal_email, mobile_number, reporting_manager_name, reporting_manager_ecode,
           qualification_dtl, emergency_contact_name, emergency_contact_number, relationship
    FROM (
        SELECT
            LTRIM(RTRIM(CAST(EMPLOYEE_CODE AS NVARCHAR(50))))     AS employee_code,
            LTRIM(RTRIM(CAST(EMPLOYEE_ID AS NVARCHAR(50))))       AS employee_id,
            LTRIM(RTRIM(EMPLOYEE_NAME))     AS employee_name,
            LTRIM(RTRIM(ASSIGNMENT_TYPE))   AS assignment_type,
            LTRIM(RTRIM(ACTION_CODE))       AS action_code,
            ACTION_OF_DATE                  AS action_of_date,
            DATE_OF_JOINING                 AS date_of_joining,
            ENTERPRISE_HIRE_DATE            AS enterprise_hire_date,
            LTRIM(RTRIM(ESSAR_COMPANY))     AS essar_company,
            LTRIM(RTRIM(BUSINESS_UNIT))     AS business_unit,
            LTRIM(RTRIM(USERNAME))          AS username,
            LTRIM(RTRIM(WORK_EMAIL))        AS work_email,
            LTRIM(RTRIM(COMPANY_ADDRESS))   AS company_address,
            LTRIM(RTRIM(COMPANY_COUNTRY))   AS company_country,
            LTRIM(RTRIM(COMPANY_CITY))      AS company_city,
            LTRIM(RTRIM(POSTAL_CODE))       AS postal_code,
            LTRIM(RTRIM(EMPLOYEE_GROUP))    AS employee_group,
            ESSAR_EXP                       AS essar_experience,
            LTRIM(RTRIM(DEPARTMENT))        AS department,
            LTRIM(RTRIM(BAND))              AS band,
            LTRIM(RTRIM(DESIGNATION))       AS designation,
            LTRIM(RTRIM(LOCATION_NAME))     AS location_name,
            LTRIM(RTRIM(COMPANY_STATE))     AS company_state,
            LTRIM(RTRIM(BLOOD_GROUP))       AS blood_group,
            LTRIM(RTRIM(PERSONAL_EMAIL))    AS personal_email,
            LTRIM(RTRIM(MOBILE_NUMBER))     AS mobile_number,
            LTRIM(RTRIM(REPORTING_MANAGER_NAME))   AS reporting_manager_name,
            LTRIM(RTRIM(REPORTING_MANAGER_ECODE))  AS reporting_manager_ecode,
            LTRIM(RTRIM(QUALIFICATION_DTL))       AS qualification_dtl,
            LTRIM(RTRIM(EMERGENCY_CONTACT_NAME))  AS emergency_contact_name,
            LTRIM(RTRIM(EMERGENCY_CONTACT_NUMBER)) AS emergency_contact_number,
            LTRIM(RTRIM(RELATIONSHIP))      AS relationship,
            ROW_NUMBER() OVER (PARTITION BY LTRIM(RTRIM(CAST(EMPLOYEE_ID AS NVARCHAR(50)))) ORDER BY (SELECT NULL)) AS rn
        FROM employees_staging
        WHERE EMPLOYEE_ID IS NOT NULL
          AND LTRIM(RTRIM(CAST(EMPLOYEE_ID AS NVARCHAR(50)))) <> N''
    ) AS staged
    WHERE rn = 1
) AS s
ON t.employee_id = s.employee_id
WHEN MATCHED THEN
    UPDATE SET
        t.employee_code             = COALESCE(NULLIF(s.employee_code, N''), s.employee_id),
        t.employee_id               = s.employee_id,
        t.employee_name              = s.employee_name,
        t.assignment_type         = s.assignment_type,
        t.action_code             = s.action_code,
        t.action_of_date          = s.action_of_date,
        t.date_of_joining         = s.date_of_joining,
        t.enterprise_hire_date    = s.enterprise_hire_date,
        t.essar_company          = s.essar_company,
        t.business_unit          = s.business_unit,
        t.username               = s.username,
        t.work_email             = s.work_email,
        t.company_address        = s.company_address,
        t.company_country        = s.company_country,
        t.company_city            = s.company_city,
        t.postal_code            = s.postal_code,
        t.employee_group         = s.employee_group,
        t.essar_experience       = s.essar_experience,
        t.department             = s.department,
        t.band                   = s.band,
        t.designation            = s.designation,
        t.location_name          = s.location_name,
        t.company_state          = s.company_state,
        t.blood_group            = s.blood_group,
        t.personal_email         = s.personal_email,
        t.mobile_number          = s.mobile_number,
        t.reporting_manager_name = s.reporting_manager_name,
        t.reporting_manager_ecode= s.reporting_manager_ecode,
        t.qualification_dtl      = s.qualification_dtl,
        t.emergency_contact_name  = s.emergency_contact_name,
        t.emergency_contact_number= s.emergency_contact_number,
        t.relationship           = s.relationship,
        t.data_source            = N'IMPORT',
        t.last_synced_at         = GETUTCDATE(),
        t.updated_at             = GETUTCDATE()
WHEN NOT MATCHED BY TARGET THEN
    INSERT (
        employee_code, employee_id, employee_name, assignment_type, action_code,
        action_of_date, date_of_joining, enterprise_hire_date, essar_company,
        business_unit, username, work_email, company_address, company_country,
        company_city, postal_code, employee_group, essar_experience, department,
        band, designation, location_name, company_state, blood_group,
        personal_email, mobile_number, reporting_manager_name, reporting_manager_ecode,
        qualification_dtl, emergency_contact_name, emergency_contact_number, relationship,
        data_source, last_synced_at, created_at, updated_at
    )
    VALUES (
        COALESCE(NULLIF(s.employee_code, N''), s.employee_id),
        s.employee_id, s.employee_name, s.assignment_type, s.action_code,
        s.action_of_date, s.date_of_joining, s.enterprise_hire_date, s.essar_company,
        s.business_unit, s.username, s.work_email, s.company_address, s.company_country,
        s.company_city, s.postal_code, s.employee_group, s.essar_experience, s.department,
        s.band, s.designation, s.location_name, s.company_state, s.blood_group,
        s.personal_email, s.mobile_number, s.reporting_manager_name, s.reporting_manager_ecode,
        s.qualification_dtl, s.emergency_contact_name, s.emergency_contact_number, s.relationship,
        N'IMPORT', GETUTCDATE(), GETUTCDATE(), GETUTCDATE()
    );

PRINT 'Merge into employees completed.';
GO
