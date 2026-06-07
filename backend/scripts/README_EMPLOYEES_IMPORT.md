# Employee data import from Excel (SQL Server)

Use these scripts when you load employee data from Excel into SQL Server and then sync into the `employees` table (e.g. while the app’s Excel upload is slow or unavailable).

## Steps

1. **Create the staging table** (once per database):
   ```text
   create_employees_staging_table.sql
   ```
   This creates `employees_staging` with columns matching your Excel headers (e.g. `EMPLOYEE_CODE`, `WORK_EMAIL`, `ASSIGNMENT_TYPE`, …).

2. **Load Excel into `employees_staging`**  
   Use one of:
   - **SSMS**: Right‑click database → Tasks → Import Data → choose Excel, map to `employees_staging`.
   - **BULK INSERT** / bcp if you first export Excel to CSV.
   - Any ETL or script that inserts into `employees_staging`.

3. **Upsert into `employees`**:
   ```text
   insert_employees_from_staging.sql
   ```
   - Rows with a new `EMPLOYEE_CODE` are **inserted** into `employees`.
   - Rows with an existing `employee_code` are **updated** in `employees`.
   - `data_source` is set to `IMPORT` and `last_synced_at` / `updated_at` are set.

## Staging table name

The merge script expects the staging table to be named **`employees_staging`** and to use the column names from the create script (e.g. `EMPLOYEE_CODE`, `WORK_EMAIL`). If your table or columns have different names, edit the `FROM employees_staging` and column list in `insert_employees_from_staging.sql` to match.

## Required column

- **EMPLOYEE_CODE** must be non-empty for each row; rows with null/blank `EMPLOYEE_CODE` are skipped by the merge.
