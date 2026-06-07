"""
Test script for email sending functionality.

Usage:
    # Test with console backend (prints to console, doesn't send real email)
    python manage.py shell < test_email.py
    
    # Or set environment variable and run Django shell
    set EMAIL_USE_CONSOLE=True
    python manage.py shell
    >>> exec(open('test_email.py').read())
    
    # Or test via API endpoint
    curl -X POST http://localhost:8000/api/otp/request/ -H "Content-Type: application/json" -d '{"email": "your.email@essar.com"}'
"""

import os
import django

# Setup Django
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'n2n_app.settings')
django.setup()

from django.conf import settings
from n2n_api.email_service import EmailService

def test_email_console():
    """Test email sending with console backend (prints to console)."""
    print("\n" + "="*80)
    print("TESTING EMAIL WITH CONSOLE BACKEND")
    print("="*80)
    print(f"EMAIL_BACKEND: {settings.EMAIL_BACKEND}")
    print(f"EMAIL_USE_CONSOLE: {settings.EMAIL_USE_CONSOLE}")
    print(f"EMAIL_ENABLED: {settings.EMAIL_ENABLED}")
    print(f"EMAIL_HOST: {settings.EMAIL_HOST}")
    print(f"EMAIL_PORT: {settings.EMAIL_PORT}")
    print(f"EMAIL_FROM: {settings.EMAIL_FROM}")
    print(f"EMAIL_FROM_NAME: {settings.EMAIL_FROM_NAME}")
    print("="*80 + "\n")
    
    # Test email
    test_email = "test@essar.com"
    test_otp = "123456"
    
    print(f"Sending test OTP email to: {test_email}")
    print(f"OTP Code: {test_otp}\n")
    
    result = EmailService.send_otp_email(test_email, test_otp)
    
    print("\n" + "="*80)
    print("EMAIL SEND RESULT")
    print("="*80)
    print(f"Success: {result.get('success')}")
    print(f"Message: {result.get('message')}")
    print("="*80 + "\n")
    
    return result

def test_email_smtp():
    """Test email sending with SMTP backend (sends real email)."""
    print("\n" + "="*80)
    print("TESTING EMAIL WITH SMTP BACKEND")
    print("="*80)
    print(f"EMAIL_BACKEND: {settings.EMAIL_BACKEND}")
    print(f"EMAIL_USE_CONSOLE: {settings.EMAIL_USE_CONSOLE}")
    print(f"EMAIL_ENABLED: {settings.EMAIL_ENABLED}")
    print(f"EMAIL_HOST: {settings.EMAIL_HOST}")
    print(f"EMAIL_PORT: {settings.EMAIL_PORT}")
    print(f"EMAIL_USE_TLS: {settings.EMAIL_USE_TLS}")
    print(f"EMAIL_USE_SSL: {settings.EMAIL_USE_SSL}")
    print(f"EMAIL_FROM: {settings.EMAIL_FROM}")
    print(f"EMAIL_FROM_NAME: {settings.EMAIL_FROM_NAME}")
    print("="*80 + "\n")
    
    # Get test email from user
    test_email = input("Enter email address to send test OTP to: ").strip()
    if not test_email:
        print("No email provided. Exiting.")
        return
    
    test_otp = "123456"
    
    print(f"\nSending test OTP email to: {test_email}")
    print(f"OTP Code: {test_otp}\n")
    
    result = EmailService.send_otp_email(test_email, test_otp)
    
    print("\n" + "="*80)
    print("EMAIL SEND RESULT")
    print("="*80)
    print(f"Success: {result.get('success')}")
    print(f"Message: {result.get('message')}")
    print("="*80 + "\n")
    
    return result

if __name__ == "__main__":
    import sys
    
    if len(sys.argv) > 1 and sys.argv[1] == "smtp":
        # Test with SMTP (real email)
        test_email_smtp()
    else:
        # Test with console backend (default)
        test_email_console()
