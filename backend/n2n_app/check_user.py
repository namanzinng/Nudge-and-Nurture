"""
Script to check if a user exists in the database and verify credentials.
Usage: python check_user.py <user_id>
"""
import os
import sys
import django

# Setup Django
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'n2n_app.settings')
django.setup()

from n2n_api.models import User

def check_user(user_id):
    """Check if user exists and display user information."""
    print(f"\n{'='*80}")
    print(f"Checking user: {user_id}")
    print(f"{'='*80}\n")
    
    user = None
    
    # Try to find user by employee_code
    try:
        user = User.objects.get(employee_code=user_id)
        print(f"✓ User found by employee_code: {user_id}")
    except User.DoesNotExist:
        # Try by alias
        try:
            user = User.objects.get(alias=user_id)
            print(f"✓ User found by alias: {user_id}")
        except User.DoesNotExist:
            # Try by email
            try:
                user = User.objects.get(email=user_id)
                print(f"✓ User found by email: {user_id}")
            except User.DoesNotExist:
                print(f"✗ User NOT FOUND: {user_id}")
                print("\nSearching for similar users...")
                similar = User.objects.filter(
                    employee_code__icontains=user_id
                ) | User.objects.filter(
                    alias__icontains=user_id
                )[:5]
                if similar.exists():
                    print(f"Found {similar.count()} similar users:")
                    for u in similar:
                        print(f"  - Employee Code: {u.employee_code}, Alias: {u.alias}, Email: {u.email}")
                return None
    
    if user:
        print(f"\nUser Details:")
        print(f"  ID: {user.id}")
        print(f"  Name: {user.name}")
        print(f"  Employee Code: {user.employee_code}")
        print(f"  Alias: {user.alias}")
        print(f"  Email: {user.email}")
        print(f"  Auth Type: {user.auth_type}")
        print(f"  Is Active: {user.is_active}")
        print(f"  Is Staff: {user.is_staff}")
        print(f"  Has Password Set: {user.has_usable_password()}")
        
        if user.auth_type == 'LOCAL':
            print(f"\n⚠ This user uses LOCAL authentication.")
            print(f"  Make sure the password is set correctly.")
            print(f"  To set/reset password, use Django admin or:")
            print(f"  python manage.py changepassword {user.employee_code}")
        else:
            print(f"\n⚠ This user uses AD (Active Directory) authentication.")
            print(f"  Password is verified against LDAP/AD.")
        
        return user
    
    return None

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print("Usage: python check_user.py <user_id>")
        print("  user_id can be employee_code, alias, or email")
        sys.exit(1)
    
    user_id = sys.argv[1]
    check_user(user_id)
