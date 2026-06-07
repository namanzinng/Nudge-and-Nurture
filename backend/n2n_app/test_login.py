"""
Test script for LMS login and Oracle profile integration.

Usage:
    python test_login.py

This script tests:
1. LDAP authentication
2. User auto-creation
3. Oracle profile fetch (only works for employee code 20055059)
4. Enrollment eligibility check
"""

import os
import sys
import django

# Setup Django
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'n2n_app.settings')
django.setup()

from n2n_api.models import User, Program, Mentee
from n2n_api.services import LDAPService, OracleService
from rest_framework.test import APIRequestFactory, force_authenticate
from rest_framework import status
import json
import requests


def test_ldap_authentication(user_id: str, password: str):
    """Test LDAP authentication."""
    print(f"\n{'='*60}")
    print(f"Testing LDAP Authentication")
    print(f"{'='*60}")
    print(f"User ID: {user_id}")
    
    result = LDAPService.authenticate(user_id, password)
    
    if result['success']:
        print("✅ LDAP Authentication: SUCCESS")
        data = result['data']
        print(f"   Employee Code: {data.get('employeeCode')}")
        print(f"   Name: {data.get('fullName')}")
        print(f"   Email: {data.get('userEmail')}")
        print(f"   Alias: {data.get('userAlias')}")
        return data.get('employeeCode')
    else:
        print(f"❌ LDAP Authentication: FAILED")
        print(f"   Error: {result.get('message')}")
        return None


def test_oracle_profile(employee_code: str):
    """Test Oracle profile fetch."""
    print(f"\n{'='*60}")
    print(f"Testing Oracle Profile Fetch")
    print(f"{'='*60}")
    print(f"Employee Code: {employee_code}")
    
    result = OracleService.get_employee_profile(employee_code)
    
    if result['success']:
        print("✅ Oracle Profile Fetch: SUCCESS")
        data = result['data']
        print(f"   Employee Name: {data.get('EMPLOYEE_NAME')}")
        print(f"   Designation: {data.get('DESIGNATION')}")
        print(f"   Department: {data.get('DEPARTMENT')}")
        print(f"   Band: {data.get('BAND')}")
        print(f"   Business Unit: {data.get('BUSINESS_UNIT')}")
        print(f"   Location: {data.get('LOCATION_NAME')}")
        print(f"   Has Photo: {'profile_photo_binary' in data}")
        return data
    else:
        print(f"⚠️  Oracle Profile Fetch: FAILED (Expected for employee codes other than 20055059)")
        print(f"   Error: {result.get('message')}")
        return None


def test_user_creation(employee_code: str):
    """Test user creation/retrieval."""
    print(f"\n{'='*60}")
    print(f"Testing User Creation/Retrieval")
    print(f"{'='*60}")
    
    try:
        user = User.objects.get(employee_code=employee_code)
        print(f"✅ User Found: {user.name}")
        print(f"   Email: {user.email}")
        print(f"   Alias: {user.alias}")
        print(f"   Band: {user.band}")
        print(f"   Department: {user.department}")
        print(f"   Designation: {user.designation}")
        print(f"   Role: {user.get_role()}")
        print(f"   Has Photo: {user.profile_photo is not None}")
        return user
    except User.DoesNotExist:
        print(f"❌ User Not Found: Employee code {employee_code}")
        return None


def test_enrollment_eligibility(user):
    """Test enrollment eligibility."""
    print(f"\n{'='*60}")
    print(f"Testing Enrollment Eligibility")
    print(f"{'='*60}")
    
    active_program = Program.objects.filter(is_active=True).first()
    
    if not active_program:
        print("⚠️  No active program found")
        return False
    
    print(f"Active Program: {active_program.title}")
    print(f"   Mentee Grades: {active_program.mentee_grades}")
    
    if not user.band:
        print("❌ User band not available - cannot check eligibility")
        return False
    
    user_band = user.band.strip().upper()
    normalized_grades = [g.strip().upper() for g in active_program.mentee_grades]
    
    print(f"   User Band: {user_band}")
    print(f"   Normalized Grades: {normalized_grades}")
    
    if user_band in normalized_grades:
        print(f"✅ User is ELIGIBLE for enrollment")
        
        # Check if already enrolled
        if Mentee.objects.filter(user=user, program=active_program).exists():
            print("   ⚠️  User is already enrolled")
        else:
            print("   ✅ User can enroll now")
        return True
    else:
        print(f"❌ User is NOT ELIGIBLE (band {user_band} not in {active_program.mentee_grades})")
        return False


def test_full_login_flow(user_id: str, password: str, api_url: str = "http://localhost:8000"):
    """Test complete login flow via API."""
    print(f"\n{'='*60}")
    print(f"Testing Full Login Flow (API)")
    print(f"{'='*60}")
    print(f"API URL: {api_url}")
    
    try:
        response = requests.post(
            f"{api_url}/api/login/",
            json={
                'user_id': user_id,
                'password': password
            },
            headers={'Content-Type': 'application/json'},
            timeout=30
        )
        
        response_data = response.json()
        
        if response.status_code == status.HTTP_200_OK and response_data.get('success'):
            print("✅ Login API: SUCCESS")
            token = response_data.get('token', '')
            print(f"   Token: {token[:20]}... (length: {len(token)})")
            print(f"   Role: {response_data.get('role')}")
            
            user_data = response_data.get('user', {})
            print(f"   User: {user_data.get('name')}")
            print(f"   Employee Code: {user_data.get('employee_code')}")
            print(f"   Band: {user_data.get('band')}")
            
            oracle_profile = response_data.get('oracle_profile')
            if oracle_profile:
                print(f"   Oracle Profile: Available")
                print(f"      Designation: {oracle_profile.get('designation')}")
                print(f"      Department: {oracle_profile.get('department')}")
            else:
                print(f"   Oracle Profile: Not available")
            
            active_program = response_data.get('active_program')
            if active_program:
                print(f"   Active Program: {active_program.get('title')}")
            else:
                print(f"   Active Program: None")
            
            return response_data
        else:
            print(f"❌ Login API: FAILED")
            print(f"   Status: {response.status_code}")
            print(f"   Message: {response_data.get('message', 'Unknown error')}")
            return None
    except requests.exceptions.ConnectionError:
        print(f"❌ Login API: CONNECTION ERROR")
        print(f"   Cannot connect to {api_url}")
        print(f"   Make sure backend server is running: python manage.py runserver")
        return None
    except Exception as e:
        print(f"❌ Login API: ERROR")
        print(f"   Exception: {str(e)}")
        return None


def main():
    """Main test function."""
    print("\n" + "="*60)
    print("LMS System Testing Script")
    print("="*60)
    print("\nNOTE: Only employee code 20055059 has Oracle profile data")
    print("      Other employee codes will have LDAP data only\n")
    
    # Get credentials from user
    print("Enter LDAP credentials:")
    user_id = input("User ID (alias): ").strip()
    password = input("Password: ").strip()
    
    if not user_id or not password:
        print("❌ User ID and Password are required")
        return
    
    # Test 1: LDAP Authentication
    employee_code = test_ldap_authentication(user_id, password)
    
    if not employee_code:
        print("\n❌ Cannot proceed - LDAP authentication failed")
        return
    
    # Test 2: Oracle Profile (only works for 20055059)
    oracle_data = test_oracle_profile(employee_code)
    
    # Test 3: User Creation/Retrieval
    user = test_user_creation(employee_code)
    
    if not user:
        print("\n⚠️  User not found in database. Login will create user automatically.")
        print("   Please login via frontend or API to create user first.")
        return
    
    # Test 4: Enrollment Eligibility
    test_enrollment_eligibility(user)
    
    # Test 5: Full Login Flow (requires backend server running)
    print("\n" + "="*60)
    print("Note: Full Login Flow test requires backend server to be running")
    print("      Start server with: python manage.py runserver")
    print("="*60)
    
    test_api = input("\nTest API login? (y/n, default=n): ").strip().lower()
    if test_api == 'y':
        api_url = input("API URL (default=http://localhost:8000): ").strip() or "http://localhost:8000"
        test_full_login_flow(user_id, password, api_url)
    
    print(f"\n{'='*60}")
    print("Testing Complete")
    print(f"{'='*60}\n")
    
    # Summary
    print("\nSummary:")
    print(f"  Employee Code: {employee_code}")
    print(f"  User Created: {'Yes' if user else 'No'}")
    print(f"  Oracle Profile: {'Available' if oracle_data else 'Not Available'}")
    print(f"  Role: {user.get_role() if user else 'N/A'}")
    
    if employee_code == '20055059':
        print("\n✅ Full test with Oracle profile data")
    else:
        print("\n⚠️  Limited test - Oracle profile not available for this employee code")
        print("   Use employee code 20055059 for complete Oracle profile testing")


if __name__ == '__main__':
    main()
