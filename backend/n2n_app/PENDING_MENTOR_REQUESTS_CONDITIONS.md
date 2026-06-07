# Pending Mentor Requests - Query Conditions

## Endpoint
`GET /api/mentor-selections/pending_nominations/`

## Backend Location
`n2n_backend/n2n_app/n2n_api/views.py` - `MentorSelectionViewSet.pending_nominations()`

## Database Query Conditions

The pending mentor requests are filtered using the following conditions on the `mentor_selections` table:

### Required Conditions (ALL must be true):

1. **`source = 'FIND_MY_MENTOR'`**
   - Only selections created through the "Find Your Mentor" flow
   - Excludes selections from "Available Mentors Directory" (`source = 'DIRECTORY'`)

2. **`mentor__status = 'NOMINATED'`**
   - The mentor must have status `NOMINATED` (not yet `PUBLISHED`)
   - This ensures only mentors awaiting HR approval are shown

3. **`mentor__created_by__is_staff = False`**
   - The mentor must have been created by a non-staff user (employee)
   - Excludes mentors created directly by HR
   - This ensures only mentee-requested nominations are shown

4. **`rejected_at IS NULL`** (if field exists)
   - The selection must not have been rejected
   - Only applies if the `rejected_at` field exists in the database
   - If the field doesn't exist (before migration), this condition is skipped

### Ordering
- Results are ordered by `submitted_at DESC` (most recent first)

### Related Data Loaded
The query uses `select_related()` to efficiently load:
- `mentee__user` - Mentee's user information
- `mentor__user` - Mentor's user information  
- `mentor__program` - Mentor's program details
- `mentee__program` - Mentee's program details

## SQL Equivalent Query

```sql
SELECT ms.*
FROM mentor_selections ms
INNER JOIN mentors m ON ms.mentor_id = m.id
INNER JOIN users mentor_creator ON m.created_by_id = mentor_creator.id
WHERE ms.source = 'FIND_MY_MENTOR'
  AND m.status = 'NOMINATED'
  AND mentor_creator.is_staff = 0  -- False (non-staff)
  AND (ms.rejected_at IS NULL OR ms.rejected_at IS NULL)  -- Not rejected (if field exists)
ORDER BY ms.submitted_at DESC;
```

## Fallback Query (if rejected_at field doesn't exist)

If the `rejected_at` field doesn't exist in the database (before migration), the query uses:

```sql
SELECT ms.*
FROM mentor_selections ms
INNER JOIN mentors m ON ms.mentor_id = m.id
INNER JOIN users mentor_creator ON m.created_by_id = mentor_creator.id
WHERE ms.source = 'FIND_MY_MENTOR'
  AND m.status = 'NOMINATED'
  AND mentor_creator.is_staff = 0  -- False (non-staff)
ORDER BY ms.submitted_at DESC;
```

## Summary Table

| Condition | Field | Value | Purpose |
|-----------|-------|-------|---------|
| Source | `mentor_selections.source` | `'FIND_MY_MENTOR'` | Only "Find Your Mentor" nominations |
| Mentor Status | `mentors.status` | `'NOMINATED'` | Only unpublished mentors |
| Created By | `mentors.created_by.is_staff` | `False` | Only employee-requested mentors |
| Not Rejected | `mentor_selections.rejected_at` | `IS NULL` | Exclude rejected requests |

## What Gets Excluded

The following are **NOT** shown as pending requests:

1. ✅ Selections from "Available Mentors" (`source = 'DIRECTORY'`)
2. ✅ Mentors with status `PUBLISHED` (already approved)
3. ✅ Mentors created by HR users (`created_by.is_staff = True`)
4. ✅ Rejected requests (`rejected_at IS NOT NULL`)

## Access Control

- **Permission Required**: User must be HR staff (`user.is_staff = True`)
- **Error Response**: `403 Forbidden` if non-HR user tries to access

## Response Format

```json
{
  "success": true,
  "requests": [
    {
      "id": 1,
      "source": "FIND_MY_MENTOR",
      "points_allocated": 10,
      "learning_goals": "...",
      "submitted_at": "2026-01-28T10:00:00Z",
      "mentee": {...},
      "mentor": {...},
      "mentee_name": "John Doe",
      "mentee_employee_code": "20012345",
      "mentor_name": "Jane Smith",
      "mentor_employee_code": "30012345",
      "mentor_status": "NOMINATED"
    }
  ],
  "count": 1
}
```
