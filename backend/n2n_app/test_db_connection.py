"""
Simple script to test database connection.
Run this from the project root: python test_db_connection.py
"""
import os
import sys
import django

# Setup Django
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'n2n_app.settings')
django.setup()

from django.db import connection
from django.core.exceptions import ImproperlyConfigured

def test_connection():
    """Test database connection"""
    try:
        print("Testing database connection...")
        print(f"Database: {connection.settings_dict['NAME']}")
        print(f"Host: {connection.settings_dict['HOST']}")
        print(f"Port: {connection.settings_dict['PORT']}")
        print(f"Engine: {connection.settings_dict['ENGINE']}")
        print("-" * 50)
        
        # Try to connect and execute a simple query
        with connection.cursor() as cursor:
            cursor.execute("SELECT @@VERSION AS SQLServerVersion")
            version = cursor.fetchone()
            print("✓ Connection successful!")
            print(f"SQL Server Version: {version[0]}")
            
            # Test a simple query
            cursor.execute("SELECT DB_NAME() AS CurrentDatabase")
            db_name = cursor.fetchone()
            print(f"Current Database: {db_name[0]}")
            
            # Test current user
            cursor.execute("SELECT SYSTEM_USER AS CurrentUser")
            current_user = cursor.fetchone()
            print(f"Current User: {current_user[0]}")
            
        print("-" * 50)
        print("✓ Database connection test passed!")
        return True
        
    except ImproperlyConfigured as e:
        print(f"✗ Configuration error: {e}")
        return False
    except Exception as e:
        print(f"✗ Connection failed: {e}")
        print(f"Error type: {type(e).__name__}")
        return False

if __name__ == "__main__":
    success = test_connection()
    sys.exit(0 if success else 1)
