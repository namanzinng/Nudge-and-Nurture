
import os
import sys
import django

# Setup Django environment
sys.path.append(os.getcwd())
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'n2n_app.settings')
django.setup()

from django.db import connection

def fix_migrations():
    print("Attempting to fix migration history...")
    with connection.cursor() as cursor:
        # Check current state
        cursor.execute("SELECT count(*) FROM django_migrations WHERE app = 'lms_api'")
        lms_count = cursor.fetchone()[0]
        print(f"Found {lms_count} migration records for 'lms_api'")

        cursor.execute("SELECT count(*) FROM django_migrations WHERE app = 'n2n_api'")
        n2n_count = cursor.fetchone()[0]
        print(f"Found {n2n_count} migration records for 'n2n_api'")

        if lms_count > 0:
            print("Updating 'lms_api' to 'n2n_api' in django_migrations table...")
            cursor.execute("UPDATE django_migrations SET app = 'n2n_api' WHERE app = 'lms_api'")
            print("Update complete.")
        else:
            print("No 'lms_api' records found. Migration history might already be updated or empty.")
            
        # Verify
        cursor.execute("SELECT count(*) FROM django_migrations WHERE app = 'n2n_api'")
        new_count = cursor.fetchone()[0]
        print(f"Total 'n2n_api' records now: {new_count}")

if __name__ == '__main__':
    try:
        fix_migrations()
        print("Done.")
    except Exception as e:
        print(f"Error: {e}")
