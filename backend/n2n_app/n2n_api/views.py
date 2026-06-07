from django.shortcuts import render
from django.http import JsonResponse
from django.db.models import Q, Sum, Count
from django.utils import timezone
from django.core.exceptions import FieldError
from datetime import timedelta
from django.conf import settings
import traceback
import base64
import requests
import csv
import io
import secrets
import string
from rest_framework.decorators import api_view, action, permission_classes
from rest_framework.response import Response
from rest_framework import viewsets, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.views import APIView
from rest_framework.authtoken.models import Token
from rest_framework import filters
from rest_framework.exceptions import ValidationError as DRFValidationError
from .models import (
    User, Program, Mentor, Mentee,
    MentorSelection, MentorMenteePairing, Contact, OTP,
    Notification, EmailTemplate, UserNotificationSettings,
    Employee,
)
from .serializers import (
    UserSerializer, ProgramSerializer, MentorSerializer, MenteeSerializer,
    MentorSelectionSerializer, MentorNominationRequestSerializer, MentorMenteePairingSerializer,
    LoginSerializer, ContactSerializer, NotificationSerializer,
    UserNotificationSettingsSerializer, EmailTemplateSerializer, MentorListSerializer,
    # Lightweight serializers for list views
    UserListSerializer, MenteeListSerializer,
    EmployeeSerializer,
)
from .services import LDAPService, OracleService, save_profile_photo
from .email_service import EmailService
from .otp_service import OTPService
from .notification_service import NotificationHelper
import structlog
import threading

logger = structlog.get_logger(__name__)

LEARNING_GOALS_MAX_LENGTH = 300


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def api_root(request):
    """Root API endpoint with links to available resources"""
    return Response({
        'message': 'Welcome to LMS API',
        'version': '1.0.0',
        'endpoints': {
            'admin': '/admin/',
            'api_documentation': '/api/docs/',
            'api_schema': '/api/schema/',
            'api_redoc': '/api/redoc/',
            'login': '/api/login/',
            'contacts': '/api/contacts/',
            'programs': '/api/programs/',
            'mentors': '/api/mentors/',
            'mentees': '/api/mentees/',
        }
    })


class LoginView(APIView):
    """Authentication endpoint supporting both Local and Active Directory."""
    permission_classes = [AllowAny]
    
    def post(self, request):
        try:
            serializer = LoginSerializer(data=request.data)
            if not serializer.is_valid():
                return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
            
            user_id = serializer.validated_data['user_id']
            password = serializer.validated_data['password']
            
            logger.info("login_request_received", user_id=user_id, has_password=bool(password))
            
            # Try to find user by employee_code, alias, or email
            user = None
            ldap_result = None  # Initialize to avoid UnboundLocalError
            try:
                # First try by employee_code
                user = User.objects.get(employee_code=user_id)
            except User.DoesNotExist:
                try:
                    # Then try by alias
                    user = User.objects.get(alias=user_id)
                except User.DoesNotExist:
                    try:
                        # Also try by email (for convenience)
                        user = User.objects.get(email=user_id)
                    except User.DoesNotExist:
                        pass
            
            # If user exists, check authentication type
            if user:
                logger.info("user_found", employee_code=user.employee_code, auth_type=user.auth_type, user_id=user.id)
                
                if user.auth_type == 'LOCAL':
                    # Local authentication - check password in database
                    if not user.check_password(password):
                        logger.warning("local_authentication_failed", employee_code=user.employee_code)
                        return Response({
                            'success': False,
                            'message': 'Invalid credentials'
                        }, status=status.HTTP_401_UNAUTHORIZED)
                    
                    # Local authentication successful
                    logger.info("local_authentication_successful", employee_code=user.employee_code)
                    employee_code = user.employee_code
                    alias = user.alias
                    ldap_email = user.email
                    ldap_name = user.name
                    ldap_mobile = user.contact_no
                    user_created = False
                    ldap_result = {}  # Set empty dict for LOCAL auth
                    
                else:  # AD authentication
                    # Authenticate with LDAP first
                    try:
                        ldap_result = LDAPService.authenticate(user_id, password)
                    except Exception as e:
                        logger.error("ldap_authentication_error", error=str(e), user_id=user_id)
                        return Response({
                            'success': False,
                            'message': f'AD authentication service error: {str(e)}'
                        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                    
                    if not ldap_result['success']:
                        logger.warning("ldap_authentication_failed", user_id=user_id, message=ldap_result.get('message'))
                        return Response({
                            'success': False,
                            'message': ldap_result['message']
                        }, status=status.HTTP_401_UNAUTHORIZED)
                    
                    ldap_data = ldap_result['data']
                    employee_code = ldap_data.get('employeeCode') #hardcoded for testing
                    # employee_code = "123456"
                    
                    if not employee_code:
                        logger.error("missing_employee_code", user_id=user_id, ldap_data=ldap_data)
                        return Response({
                            'success': False,
                            'message': 'Unauthorized user: Employee not found!'
                        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                    
                    # IMPORTANT: Re-check if user exists by employee_code (from LDAP)
                    # The initial lookup might have been by alias/email, but we need to verify by employee_code
                    user_by_ecode = None
                    try:
                        user_by_ecode = User.objects.get(employee_code=employee_code)
                        # User exists by employee_code - use this user
                        logger.info("user_found_by_employee_code_from_ldap", 
                                   employee_code=employee_code, 
                                   user_id=user_by_ecode.id,
                                   previous_user_id=user.id if user else None)
                    except User.DoesNotExist:
                        # User doesn't exist by employee_code
                        logger.info("user_not_found_by_employee_code", employee_code=employee_code)
                    
                    if user_by_ecode:
                        # User exists by employee_code - use existing user
                        user = user_by_ecode
                        alias = ldap_data.get('userAlias', user_id)
                        ldap_email = ldap_data.get('userEmail', '')
                        ldap_name = ldap_data.get('fullName', '')
                        ldap_mobile = ldap_data.get('mobile', '')
                        user_created = False
                    else:
                        # User doesn't exist by employee_code - set user to None to trigger Oracle check
                        user = None
                    
            else:
                # User doesn't exist - authenticate with LDAP first, then check Oracle
                logger.info("user_not_found_attempting_ad_auth", user_id=user_id)
                
                # Check if there are any users with similar employee_code or alias (for debugging)
                similar_users = User.objects.filter(
                    Q(employee_code__icontains=user_id) | Q(alias__icontains=user_id)
                )[:5]
                if similar_users.exists():
                    logger.warning("similar_users_found", 
                                 user_id=user_id,
                                 similar_count=similar_users.count(),
                                 similar_employee_codes=list(similar_users.values_list('employee_code', flat=True)))
                
                # Authenticate with LDAP
                try:
                    ldap_result = LDAPService.authenticate(user_id, password)
                except Exception as e:
                    logger.error("ldap_authentication_error", error=str(e), user_id=user_id)
                    return Response({
                        'success': False,
                        'message': f'LDAP authentication service error: {str(e)}'
                    }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                
                if not ldap_result['success']:
                    logger.warning("ldap_authentication_failed", user_id=user_id, message=ldap_result.get('message'))
                    return Response({
                        'success': False,
                        'message': ldap_result.get('message', 'Invalid credentials')
                    }, status=status.HTTP_401_UNAUTHORIZED)
                
                ldap_data = ldap_result['data']
                employee_code = ldap_data.get('employeeCode') #hardcoded for testing
                # employee_code = "20055010"
                
                if not employee_code:
                    logger.error("missing_employee_code", user_id=user_id, ldap_data=ldap_data)
                    return Response({
                        'success': False,
                        'message': 'Unauthorized user :Employee not found!'
                    }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                
                # NEW FLOW: Check Oracle API first before creating user
                # If employee doesn't exist in Oracle, return unauthorized
                logger.info("user_not_in_db_checking_oracle",
                           employee_code=employee_code,
                           user_id=user_id,
                           ldap_data=ldap_data)

                oracle_result = OracleService.get_employee_profile(employee_code)

                logger.info("oracle_result_for_new_user",
                           employee_code=employee_code,
                           oracle_success=oracle_result.get('success', False),
                           oracle_message=oracle_result.get('message', 'N/A'),
                           oracle_status_code=oracle_result.get('status_code', 'N/A'),
                           has_data=bool(oracle_result.get('data')))
                
                if not oracle_result['success']:
                    # Oracle validation failed - user not found in Oracle system
                    oracle_message = oracle_result.get('message', 'Employee not found in HR system')
                    oracle_status = oracle_result.get('status_code', 404)
                    
                    logger.error("oracle_validation_failed_for_new_user", 
                               employee_code=employee_code,
                               message=oracle_message,
                               status_code=oracle_status,
                               oracle_result=oracle_result)
                    
                    # Return unauthorized - user must exist in Oracle to be created
                    return Response({
                        'success': False,
                        'message': 'Unauthorized user. Employee not found in HR system. Please contact system administrator.'
                    }, status=status.HTTP_401_UNAUTHORIZED)
                
                # Oracle validation passed - proceed to create user
                oracle_profile_data = oracle_result['data']
                
                # Verify that Oracle returned actual employee data
                if not oracle_profile_data or len(oracle_profile_data) == 0:
                    logger.error("oracle_profile_empty_data_for_new_user", 
                               employee_code=employee_code)
                    return Response({
                        'success': False,
                        'message': 'Unauthorized user. Employee not found in HR system. Please contact system administrator.'
                    }, status=status.HTTP_401_UNAUTHORIZED)
                    
                # STRICT VALIDATION: Check for EMPLOYEE_CODE (New User Flow)
                oracle_ecode = str(oracle_profile_data.get('EMPLOYEE_CODE') or '').strip()
                if not oracle_ecode:
                    logger.warning("oracle_validation_failed_missing_employee_code_new_user", 
                                 user_id=user_id, 
                                 data_keys=list(oracle_profile_data.keys()))
                    return Response({
                        'success': False,
                        'message': 'Unauthorized user. User details not found in Oracle, please contact HR.'
                    }, status=status.HTTP_401_UNAUTHORIZED)
                
                # STRICT VALIDATION: Check for ASSIGNMENT_TYPE (New User Flow)
                assignment_type = str(oracle_profile_data.get('ASSIGNMENT_TYPE') or '').strip().upper()
                if assignment_type != 'ACTIVE':
                    logger.warning("oracle_validation_failed_inactive_assignment_new_user", 
                                 user_id=user_id, 
                                 employee_code=employee_code,
                                 assignment_type=assignment_type)
                    return Response({
                        'success': False,
                        'message': f'Unauthorized user. User details not found in Oracle, please contact HR.'
                    }, status=status.HTTP_401_UNAUTHORIZED)
                
                # STRICT VALIDATION: Check for Band Eligibility (M1-M8 Allowed, M9+ Blocked)
                oracle_band = str(oracle_profile_data.get('BAND') or oracle_profile_data.get('band') or '').strip()
                if not OracleService.is_band_eligible(oracle_band):
                    logger.warning("user_blocked_band_ineligible", 
                                 user_id=user_id, 
                                 employee_code=employee_code,
                                 band=oracle_band)
                    return Response({
                        'success': False,
                        'message': 'Not Eligible for Enrollment'
                    }, status=status.HTTP_403_FORBIDDEN)
                
                # Map Oracle data to User model fields
                oracle_user_data = OracleService.map_oracle_to_user(oracle_profile_data)
                
                # Auto-create user for AD authentication with Oracle data only
                try:
                    logger.info("creating_new_user_from_oracle", employee_code=employee_code)
                    
                    # Generate random password
                    alphabet = string.ascii_letters + string.digits + string.punctuation
                    random_password = ''.join(secrets.choice(alphabet) for i in range(16))
                    
                    # Get Oracle data for user creation
                    oracle_email = oracle_user_data.get('email') or f"{oracle_user_data.get('alias', user_id)}@essar.com"
                    oracle_name = oracle_user_data.get('name') or user_id
                    oracle_alias = oracle_user_data.get('alias') or user_id
                    oracle_contact = oracle_user_data.get('contact_no', '')
                    
                    # Create user with Oracle data only, default to AD auth type
                    user = User.objects.create_user(
                        employee_code=employee_code,
                        email=oracle_email,
                        password=random_password,  # Random password
                        name=oracle_name,
                        alias=oracle_alias,
                        contact_no=oracle_contact,
                        auth_type='AD',  # New users from AD default to AD auth
                        is_active=True
                    )
                    
                    # Update user with remaining Oracle profile data
                    updated_from_oracle = False
                    skip_fields = {'email', 'alias', 'name', 'contact_no', 'employee_code'}  # Already set during creation
                    
                    for field, value in oracle_user_data.items():
                        if hasattr(user, field) and value and field not in skip_fields:
                            # Skip profile_photo for now (handle separately)
                            if field == 'profile_photo':
                                continue
                            setattr(user, field, value)
                            updated_from_oracle = True
                    
                    # Handle profile photo separately (binary data)
                    if 'profile_photo' in oracle_user_data and oracle_user_data['profile_photo']:
                        user.profile_photo = oracle_user_data['profile_photo']
                        updated_from_oracle = True
                    
                    if updated_from_oracle:
                        user.save()
                        logger.info("user_created_with_oracle_data",
                                  employee_code=employee_code,
                                  user_id=user.id,
                                  fields=list(oracle_user_data.keys()))
                    
                    user_created = True
                    logger.info("user_created_from_oracle", employee_code=employee_code, user_id=user.id)
                except Exception as e:
                    from .utils import handle_api_exception
                    error_response, status_code = handle_api_exception(
                        e,
                        context={'endpoint': 'login', 'employee_code': employee_code, 'action': 'create_user'},
                        user_message="Something went wrong, try again."
                    )
                    return Response(error_response, status=status_code)
            
            # Get or update user - continue with existing flow
            try:
                if not user_created:
                    # Update user data from LDAP if AD authentication (only if different, avoid unique constraint violations)
                    if user.auth_type == 'AD':
                        updated = False
                        if ldap_name and user.name != ldap_name:
                            user.name = ldap_name
                            updated = True
                        
                        # Only update email if it's different and doesn't conflict
                        if ldap_email and user.email != ldap_email:
                            # Check if email is already taken by another user
                            if not User.objects.filter(email=ldap_email).exclude(id=user.id).exists():
                                user.email = ldap_email
                                updated = True
                        
                        # Only update alias if it's different and doesn't conflict
                        if alias and user.alias != alias:
                            # Check if alias is already taken by another user
                            if not User.objects.filter(alias=alias).exclude(id=user.id).exists():
                                user.alias = alias
                                updated = True
                        
                        # Update contact number
                        if ldap_mobile and user.contact_no != ldap_mobile:
                            user.contact_no = ldap_mobile
                            updated = True
                        
                        if updated:
                            user.save()
                            logger.info("user_updated_from_ldap", employee_code=employee_code, user_id=user.id)
                    
            except User.MultipleObjectsReturned:
                logger.error("multiple_users_found", employee_code=employee_code)
                return Response({
                    'success': False,
                    'message': 'Multiple users found with same employee code. Please contact administrator.'
                }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            except Exception as e:
                from .utils import handle_api_exception
                error_response, status_code = handle_api_exception(
                    e,
                    context={'endpoint': 'login', 'employee_code': employee_code, 'action': 'update_user'},
                    user_message="Something went wrong, try again."
                )
                return Response(error_response, status=status_code)
            
            # STRICT ORACLE ENFORCEMENT for ALL users (New and Existing)
            # We must verify against Oracle on every login to ensure the user is still active/valid in the organization.
            # This overrides the previous performance optimization.
            
            oracle_profile_data = None
            oracle_user_data = {}
            
            # OPTIMIZATION: If user was just created, they are already validated. Skip redundant check.
            # Only check for existing users (user_created=False)
            if user and not user_created:
                logger.info("user_found_validating_against_oracle", user_id=user.id, employee_code=employee_code)
                try:
                    oracle_result = OracleService.get_employee_profile(employee_code)
                    
                    if not oracle_result['success'] or not oracle_result.get('data'):
                        # Oracle validation failed for existing user
                        oracle_message = oracle_result.get('message', 'Employee not found in HR system')
                        
                        # FALLBACK: If user exists in local DB, allow them to login even if Oracle fails
                        # This ensures business continuity if Oracle is flaky or data is temporarily missing
                        logger.warning("oracle_validation_failed_for_existing_user_fallback_enabled", 
                                     employee_code=employee_code,
                                     user_id=user.id,
                                     message=oracle_message)
                        
                        # Do NOT return 401 here. Continue to allow login.
                        oracle_profile_data = {} # Empty data
                    else:
                        # Oracle validation passed
                        oracle_profile_data = oracle_result['data']

                    # STRICT VALIDATION: Check for EMPLOYEE_CODE
                    # Oracle might return P_NUMBER/W_EMAIL even for invalid users.
                    # We MUST have EMPLOYEE_CODE to consider the user valid.
                    oracle_ecode = str(oracle_profile_data.get('EMPLOYEE_CODE') or '').strip()
                    if not oracle_ecode:
                        # FALLBACK: If user exists in local DB, log warning but ALLOW login
                        logger.warning("oracle_validation_failed_missing_employee_code_fallback_enabled", 
                                     user_id=user.id, 
                                     data_keys=list(oracle_profile_data.keys()))
                        # Clear oracle data to prevent partial updates, but continue
                        oracle_profile_data = {} 
                    
                    # STRICT VALIDATION: Check for ASSIGNMENT_TYPE
                    # User must be ACTIVE in Oracle to login.
                    elif str(oracle_profile_data.get('ASSIGNMENT_TYPE') or '').strip().upper() != 'ACTIVE':
                        # FALLBACK: If user exists in local DB, log warning but ALLOW login
                        assignment_type = str(oracle_profile_data.get('ASSIGNMENT_TYPE') or '').strip().upper()
                        logger.warning("oracle_validation_failed_inactive_assignment_fallback_enabled", 
                                     user_id=user.id, 
                                     employee_code=employee_code,
                                     assignment_type=assignment_type)
                        # Clear oracle data to prevent partial updates, but continue
                        oracle_profile_data = {}
                    
                    # Update user data from Oracle (Sync)
                    if oracle_profile_data:
                        oracle_user_data = OracleService.map_oracle_to_user(oracle_profile_data)
                        
                        updated_from_oracle = False
                        skip_fields = {'email', 'alias', 'name'}  # Keep LDAP/DB values for these
                        
                        for field, value in oracle_user_data.items():
                            if hasattr(user, field) and value and field not in skip_fields:
                                if field == 'profile_photo':
                                    continue
                                current_value = getattr(user, field)
                                if current_value != value:
                                    setattr(user, field, value)
                                    updated_from_oracle = True
                        
                        if 'profile_photo' in oracle_user_data and oracle_user_data['profile_photo']:
                            user.profile_photo = oracle_user_data['profile_photo']
                            updated_from_oracle = True
                        
                        if oracle_user_data.get('name') and not ldap_name:
                            user.name = oracle_user_data['name']
                            updated_from_oracle = True
                            
                        if updated_from_oracle:
                            user.save()
                            logger.info("user_synced_with_oracle", user_id=user.id)
                            
                except Exception as e:
                    from .utils import handle_api_exception
                    error_response, status_code = handle_api_exception(
                        e,
                        context={'endpoint': 'login', 'employee_code': employee_code, 'action': 'oracle_validation'},
                        user_message="Something went wrong, try again."
                    )
                    return Response(error_response, status=status_code)
            
            # Check if user is active
            if user and not user.is_active:
                logger.warning("user_inactive_login_denied", user_id=user.id, employee_code=employee_code)
                return Response({
                    'success': False,
                    'message': 'Your account is inactive. Please contact HR.'
                }, status=status.HTTP_403_FORBIDDEN)
            
            # Get or create token
            try:
                token, _ = Token.objects.get_or_create(user=user)
            except Exception as e:
                from .utils import handle_api_exception
                error_response, status_code = handle_api_exception(
                    e,
                    context={'endpoint': 'login', 'user_id': user.id, 'action': 'create_token'},
                    user_message="Something went wrong, try again."
                )
                return Response(error_response, status=status_code)
            
            # Determine roles (user can have multiple roles)
            # Note: Unpublished mentors can login but will have EMPLOYEE role until published
            try:
                roles = user.get_roles()
                # Derive primary role from already-fetched list (avoids a second get_roles() call)
                if 'HR' in roles:
                    role = 'HR'
                elif 'MENTOR' in roles:
                    role = 'MENTOR'
                elif 'MENTEE' in roles:
                    role = 'MENTEE'
                else:
                    role = 'EMPLOYEE'
                
                # Log if user has unpublished mentor profile (for tracking, but allow login)
                mentor_profile = Mentor.objects.filter(user=user).first()
                if mentor_profile and mentor_profile.status != 'PUBLISHED':
                    logger.info("unpublished_mentor_login",
                                 user_id=user.id,
                                 employee_code=employee_code,
                                 mentor_id=mentor_profile.id,
                                 roles=roles,
                                 note="User logged in as EMPLOYEE until mentor profile is published")
                
                logger.info("user_logged_in", 
                           user_id=user.id, 
                           employee_code=employee_code, 
                           roles=roles,
                           primary_role=role)
            except Exception as e:
                logger.warning("role_determination_error", error=str(e), user_id=user.id)
                # Fallback role determination
                try:
                    roles = []
                    if user.is_staff:
                        roles.append('HR')
                    if Mentor.objects.filter(user=user, status='PUBLISHED').exists():
                        roles.append('MENTOR')
                    if Mentee.objects.filter(user=user, is_active=True).exists():
                        roles.append('MENTEE')
                    if not roles:
                        roles.append('EMPLOYEE')
                    role = roles[0] if roles else 'EMPLOYEE'
                except Exception:
                    roles = ['EMPLOYEE'] if not user.is_staff else ['HR']
                    role = roles[0]
            
            # Get active program for display
            active_program = None
            try:
                active_program = Program.objects.filter(is_active=True).first()
            except Exception as e:
                logger.warning("error_fetching_active_program", error=str(e))
            
            # Prepare response (Oracle data is already saved to User model)
            response_data = {
                'success': True,
                'token': token.key,
                'user': UserSerializer(user).data,  # User model now contains Oracle profile data
                'role': role,  # Primary role for backward compatibility
                'roles': roles,  # All user roles
                'ldap_token': ldap_result.get('token', '') if ldap_result else ''
            }
            
            # Include Oracle profile data for display (exclude binary profile_photo)
            # Note: Oracle data is already saved to User model, this is for frontend convenience
            if oracle_profile_data:
                oracle_mapped = OracleService.map_oracle_to_profile(oracle_profile_data)
                # Remove binary profile_photo from response (can't be JSON-encoded)
                # Profile photo can be fetched separately if needed
                oracle_mapped.pop('profile_photo', None)
                response_data['oracle_profile'] = oracle_mapped
            
            # Include active program data
            if active_program:
                response_data['active_program'] = ProgramSerializer(active_program).data
            
            return Response(response_data)
        except Exception as e:
            from .utils import handle_api_exception
            error_response, status_code = handle_api_exception(
                e,
                context={'endpoint': 'login', 'user_id': request.data.get('user_id')},
                user_message="Something went wrong, try again."
            )
            return Response(error_response, status=status_code)


class OTPRequestView(APIView):
    """Request OTP endpoint."""
    permission_classes = [AllowAny]
    
    def get_client_ip(self, request):
        """Get client IP address from request."""
        x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded_for:
            ip = x_forwarded_for.split(',')[0]
        else:
            ip = request.META.get('REMOTE_ADDR')
        return ip
    
    def post(self, request):
        """Request OTP to be sent to email."""
        from .serializers import OTPRequestSerializer

        # Log that request reached Django (helps debug 500s: env, DB, etc.)
        logger.info("otp_request_start", path=request.path, production=getattr(settings, 'PRODUCTION', None))

        serializer = OTPRequestSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        
        email = serializer.validated_data['email'].lower().strip()
        
        # Optional: only send OTP if email exists in employees table with assignment_type = ACTIVE (configurable)
        if getattr(settings, 'OTP_REQUIRE_EMPLOYEE_CHECK', True):
            try:
                # Use __iexact for case-insensitive match (avoids Lower/Trim MSSQL compatibility issues)
                employee_exists = (
                    Employee.objects
                    .filter(
                        work_email__iexact=email,
                        assignment_type__iexact='active',
                        work_email__isnull=False,
                        assignment_type__isnull=False,
                    )
                    .exists()
                )
            except Exception as e:
                logger.error("otp_employee_check_error", email=email, error=str(e), traceback=traceback.format_exc())
                return Response({
                    'success': False,
                    'message': 'Service temporarily unavailable. Please try again in a few minutes or contact your administrator.'
                }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            if not employee_exists:
                logger.warning("otp_denied_email_not_active_employee", email=email)
                return Response({
                    'success': False,
                    'message': 'This email is not registered for login or the account is not active. Please contact HR if you need access.'
                }, status=status.HTTP_400_BAD_REQUEST)
        
        # Email rate limiting
        ip_address = self.get_client_ip(request)
        email_limit_count = getattr(settings, 'OTP_RATE_LIMIT_EMAIL_COUNT', 3)
        email_limit_minutes = getattr(settings, 'OTP_RATE_LIMIT_EMAIL_MINUTES', 10)
        try:
            email_otp_count = OTP.objects.filter(
                email=email,
                created_at__gte=timezone.now() - timedelta(minutes=email_limit_minutes)
            ).count()
        except Exception as e:
            logger.error("otp_rate_limit_check_error", email=email, error=str(e), traceback=traceback.format_exc())
            return Response({
                'success': False,
                'message': 'Service temporarily unavailable. Please try again in a few minutes or contact your administrator.'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        if email_otp_count >= email_limit_count:
            logger.warning("otp_rate_limit_exceeded_email", email=email, count=email_otp_count)
            return Response({
                'success': False,
                'message': f'Too many OTP requests. Please try again in {email_limit_minutes} minutes.'
            }, status=status.HTTP_429_TOO_MANY_REQUESTS)
        
        logger.info("otp_request_received", email=email, ip=ip_address)
        
        try:
            # Create OTP
            otp = OTPService.create_otp(email, ip_address=ip_address)
            
            # Send OTP email
            email_result = EmailService.send_otp_email(email, otp.otp_code)
            
            if email_result['success']:
                logger.info("otp_sent_successfully", email=email, otp_id=otp.id)
                return Response({
                    'success': True,
                    'message': f'OTP has been sent to {email}. Please check your email.',
                    'expires_in_minutes': settings.OTP_EXPIRY_MINUTES
                })
            else:
                logger.error("otp_email_failed", email=email, error=email_result.get('message'))
                # Delete OTP if email failed
                otp.delete()
                return Response({
                    'success': False,
                    'message': email_result.get('message', 'Failed to send OTP email')
                }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                
        except Exception as e:
            logger.error("otp_request_error",
                        email=email,
                        error=str(e),
                        traceback=traceback.format_exc())
            msg = ('An error occurred while requesting OTP: ' + str(e)) if settings.DEBUG else 'Service temporarily unavailable. Please try again in a few minutes or contact your administrator.'
            return Response({
                'success': False,
                'message': msg
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class OTPVerifyView(APIView):
    """Verify OTP and login endpoint."""
    permission_classes = [AllowAny]
    
    def post(self, request):
        """Verify OTP and login user."""
        from .serializers import OTPVerifySerializer
        
        serializer = OTPVerifySerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        
        email = serializer.validated_data['email'].lower().strip()
        otp_code = serializer.validated_data['otp_code']
        
        logger.info("otp_verification_request", email=email)
        
        try:
            # Validate OTP
            otp_result = OTPService.validate_otp(email, otp_code)
            
            if not otp_result['valid']:
                return Response({
                    'success': False,
                    'message': otp_result.get('message', 'Invalid OTP'),
                    'attempts_remaining': otp_result.get('attempts_remaining')
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Check if user exists in database first
            user = User.objects.filter(email__iexact=email).first()
            user_created = False
            oracle_data = None
            oracle_mapped = None
            
            if user:
                logger.info("user_found_validating_against_oracle", user_id=user.id, email=email)
                # Enforce Strict Oracle Validation for existing users too
                try:
                    oracle_result = OracleService.get_employee_profile(email=email)
                    if oracle_result.get('success') and oracle_result.get('data'):
                        oracle_data = oracle_result.get('data')
                        
                        # STRICT VALIDATION: Check for EMPLOYEE_CODE
                        # Oracle might return P_NUMBER/W_EMAIL even for invalid users.
                        # We MUST have EMPLOYEE_CODE to consider the user valid.
                        oracle_ecode = str(oracle_data.get('EMPLOYEE_CODE') or '').strip()
                        if not oracle_ecode:
                            # FALLBACK: Log warning but ALLOW login for existing user
                            logger.warning("oracle_validation_failed_missing_employee_code_existing_fallback", 
                                         user_id=user.id, 
                                         data_keys=list(oracle_data.keys()))
                            # Clear data and skip update
                            oracle_data = {}
                            oracle_mapped = {}
                            
                        # STRICT VALIDATION: Check for ASSIGNMENT_TYPE
                        # User must be ACTIVE in Oracle to login.
                        elif str(oracle_data.get('ASSIGNMENT_TYPE') or '').strip().upper() != 'ACTIVE':
                             # FALLBACK: Log warning but ALLOW login for existing user
                            assignment_type = str(oracle_data.get('ASSIGNMENT_TYPE') or '').strip().upper()
                            logger.warning("oracle_validation_failed_inactive_assignment_existing_fallback", 
                                         user_id=user.id, 
                                         assignment_type=assignment_type)
                            # Clear data and skip update
                            oracle_data = {}
                            oracle_mapped = {}
                        else:
                            # Validation passed
                            oracle_mapped = OracleService.map_oracle_to_profile(oracle_data)
                    else:
                        # Fallback: Oracle failed, but user exists in local DB. 
                        # Allow login but log warning.
                        logger.warning("oracle_validation_failed_for_existing_user_fallback_enabled", 
                                     email=email,
                                     user_id=user.id)
                        # Do NOT return 401 here for existing users.
                        # Instead, we just skip Oracle mapping updates.
                        oracle_mapped = {}  # Empty mapping, use local DB data
                except Exception as e:
                    logger.error("oracle_validation_error_existing_user", email=email, error=str(e))
                     # Fail secure on error
                    return Response({
                        'success': False,
                        'message': f'Oracle validation failed: {str(e)}'
                    }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            else:
                # User NOT in DB - Strict Oracle Check Required
                logger.info("user_not_in_db_enforcing_oracle_check", email=email)
                
                oracle_result = OracleService.get_employee_profile(email=email)
                
                if not oracle_result.get('success') or not oracle_result.get('data'):
                    logger.warning("oracle_employee_not_found_strict", email=email, oracle_message=oracle_result.get('message'))
                    return Response({
                        'success': False,
                        'message': 'Unauthorized user. Employee not found in HR system. Please contact HR.'
                    }, status=status.HTTP_401_UNAUTHORIZED)
                
                oracle_data = oracle_result.get('data')
                oracle_mapped = OracleService.map_oracle_to_profile(oracle_data)
                mapped_data = OracleService.map_oracle_to_user(oracle_data)
                
                # Extract employee_code from oracle_data with fallback logic
                p_number = str(oracle_data.get('P_NUMBER') or '').strip()
                employee_code_val = str(oracle_data.get('EMPLOYEE_CODE') or '').strip()
                
                # Use EMPLOYEE_CODE if P_NUMBER is blank (which happens when searching by email)
                if p_number:
                    employee_code = p_number
                elif employee_code_val:
                    employee_code = employee_code_val
                else:
                    person_number = str(oracle_data.get('PERSON_NUMBER') or '').strip()
                    employee_id = str(oracle_data.get('EMPLOYEE_ID') or '').strip()
                    employee_code = person_number or employee_id or ''
                
                if not employee_code:
                    logger.error("oracle_missing_employee_code", email=email)
                    return Response({
                        'success': False,
                        'message': 'Employee code not found in HR System. Please contact HR.'
                    }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                
                # STRICT VALIDATION: Check for ASSIGNMENT_TYPE
                # User must be ACTIVE in Oracle to login.
                assignment_type = str(oracle_data.get('ASSIGNMENT_TYPE') or '').strip().upper()
                if assignment_type != 'ACTIVE':
                    logger.warning("oracle_validation_failed_inactive_assignment_new", 
                                 email=email, 
                                 assignment_type=assignment_type)
                    return Response({
                        'success': False,
                        'message': f'Unauthorized user. Oracle status is {assignment_type}. Please contact HR.'
                    }, status=status.HTTP_401_UNAUTHORIZED)
                
                # STRICT VALIDATION: Check for Band Eligibility (M1-M8 Allowed, M9+ Blocked)
                oracle_band = str(oracle_data.get('BAND') or oracle_data.get('band') or '').strip()
                if not OracleService.is_band_eligible(oracle_band):
                    logger.warning("otp_user_blocked_band_ineligible", 
                                 email=email, 
                                 band=oracle_band)
                    return Response({
                        'success': False,
                        'message': 'Not Eligible for Enrollment'
                    }, status=status.HTTP_403_FORBIDDEN)
                
                # Double check if user exists by employee_code (email might differ)
                try:
                    user = User.objects.get(employee_code=employee_code)
                    logger.info("user_found_by_ec_after_oracle", user_id=user.id, employee_code=employee_code)
                except User.DoesNotExist:
                    # Create new user (name/alias from map_oracle_to_user; profile fields from map_oracle_to_profile)
                    try:
                        user_name = (mapped_data.get('name') or '').strip() or email.split('@')[0]
                        user_alias = (mapped_data.get('username') or '').strip() or email.split('@')[0]
                        
                        user = User.objects.create(
                            employee_code=employee_code,
                            email=email,
                            name=user_name,
                            alias=user_alias,
                            auth_type='AD',
                            is_active=True,
                            designation=oracle_mapped.get('designation', ''),
                            business_unit=oracle_mapped.get('business_unit', ''),
                            department=oracle_mapped.get('department', ''),
                            location=oracle_mapped.get('location', ''),
                            band=oracle_mapped.get('band', ''),
                            essar_experience=oracle_mapped.get('essar_experience', 0),
                            qualifications=oracle_mapped.get('qualifications', ''),
                            reporting_manager_name=oracle_mapped.get('reporting_manager_name', ''),
                            reporting_manager_ecode=oracle_mapped.get('reporting_manager_ecode', ''),
                        )
                        
                        if oracle_mapped.get('profile_photo'):
                             user.profile_photo = oracle_mapped['profile_photo']
                             user.save()
                             
                        user_created = True
                        logger.info("user_created_from_oracle_otp", user_id=user.id)
                    except Exception as e:
                        logger.error("user_create_failed_otp", error=str(e))
                        return Response({'success': False, 'message': f'Failed to create user: {str(e)}'}, status=500)

            # Check if user is active
            if not user.is_active:
                return Response({
                    'success': False,
                    'message': 'Your account is inactive. Please contact HR.'
                }, status=status.HTTP_403_FORBIDDEN)
            
            # Get or create token
            token, created = Token.objects.get_or_create(user=user)
            
            # Determine roles (unpublished mentors will get EMPLOYEE role until published)
            try:
                roles = user.get_roles()
                # Derive primary role from already-fetched list (avoids a second get_roles() call)
                if 'HR' in roles:
                    role = 'HR'
                elif 'MENTOR' in roles:
                    role = 'MENTOR'
                elif 'MENTEE' in roles:
                    role = 'MENTEE'
                else:
                    role = 'EMPLOYEE'

                # Log if user has unpublished mentor profile (for tracking, but allow login)
                mentor_profile = Mentor.objects.filter(user=user).first()
                if mentor_profile and mentor_profile.status != 'PUBLISHED':
                    logger.info("unpublished_mentor_otp_login",
                                 user_id=user.id,
                                 email=email,
                                 mentor_id=mentor_profile.id,
                                 roles=roles,
                                 note="User logged in via OTP as EMPLOYEE until mentor profile is published")
            except Exception:
                roles = ['EMPLOYEE'] if not user.is_staff else ['HR']
                role = roles[0]
            
            # Get active program
            active_program = Program.objects.filter(is_active=True).first()
            
            response_data = {
                'success': True,
                'token': token.key,
                'user': UserSerializer(user).data,
                'role': role,
                'roles': roles,
                'user_created': user_created
            }
            
            if oracle_mapped:
                oracle_mapped_copy = oracle_mapped.copy()
                oracle_mapped_copy.pop('profile_photo', None)
                response_data['oracle_profile'] = oracle_mapped_copy
            
            if active_program:
                response_data['active_program'] = ProgramSerializer(active_program).data
            
            return Response(response_data)
            
        except Exception as e:
            logger.error("otp_login_error",
                        email=email,
                        error=str(e),
                        traceback=traceback.format_exc())
            return Response({
                'success': False,
                'message': f'An error occurred during OTP login: {str(e)}'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)


class UserViewSet(viewsets.ModelViewSet):
    """ViewSet for User management (HR only)."""
    queryset = User.objects.all()
    serializer_class = UserSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        if not user.is_staff:
            return User.objects.none()
        return User.objects.all()

    @action(detail=True, methods=['get'], permission_classes=[IsAuthenticated], url_path='photo')
    def photo(self, request, pk=None):
        """Serve user profile photo from the media folder."""
        import os
        from django.conf import settings as django_settings
        from django.http import HttpResponse
        # Allow users to fetch their own photo; HR can fetch any
        if not request.user.is_staff and str(request.user.pk) != str(pk):
            return Response(status=status.HTTP_403_FORBIDDEN)
        user_obj = User.objects.filter(pk=pk).first()
        if not user_obj or not user_obj.profile_photo:
            return Response(status=status.HTTP_404_NOT_FOUND)
        full_path = os.path.join(django_settings.MEDIA_ROOT, user_obj.profile_photo)
        if not os.path.exists(full_path):
            return Response(status=status.HTTP_404_NOT_FOUND)
        with open(full_path, 'rb') as f:
            photo_data = f.read()
        ext = os.path.splitext(full_path)[1].lower()
        content_type = 'image/png' if ext == '.png' else 'image/jpeg'
        response = HttpResponse(photo_data, content_type=content_type)
        response['Cache-Control'] = 'private, max-age=86400'
        return response

    def update(self, request, *args, **kwargs):
        """Update user with support for profile_photo base64 encoding."""
        partial = kwargs.pop('partial', False)
        instance = self.get_object()
        
        # Only allow users to update their own profile, or HR to update any profile
        if instance != request.user and not request.user.is_staff:
            return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
        
        # Handle profile_photo if provided (base64 encoded) - do this before serializer
        if 'profile_photo' in request.data:
            photo_data = request.data.get('profile_photo')
            if photo_data:
                try:
                    # If it's a base64 string, decode it
                    if isinstance(photo_data, str) and photo_data.startswith('data:image'):
                        header, encoded = photo_data.split(',', 1)
                        photo_data = base64.b64decode(encoded)
                    elif isinstance(photo_data, str):
                        photo_data = base64.b64decode(photo_data)
                    instance.profile_photo = save_profile_photo(photo_data, instance.employee_code)
                except Exception as e:
                    logger.error("profile_photo_update_failed", error=str(e), user_id=instance.id)
                    return Response({
                        'error': f'Failed to process profile photo: {str(e)}'
                    }, status=status.HTTP_400_BAD_REQUEST)
        
        # Create a copy of request.data without profile_photo for serializer
        serializer_data = {k: v for k, v in request.data.items() if k != 'profile_photo'}
        serializer = self.get_serializer(instance, data=serializer_data, partial=partial)
        serializer.is_valid(raise_exception=True)
        
        # Save all fields including profile_photo
        self.perform_update(serializer)
        if 'profile_photo' in request.data:
            instance.save(update_fields=['profile_photo'])
        
        logger.info("user_profile_updated", user_id=instance.id, updated_fields=list(request.data.keys()))
        
        return Response(serializer.data)
    
    @action(detail=False, methods=['post'])
    def create_manual(self, request):
        """HR creates a user manually (without Oracle/LDAP)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        employee_code = request.data.get('employee_code')
        email = request.data.get('email')
        name = request.data.get('name')
        password = request.data.get('password', 'blackbox123')  # Default password for manual creation
        alias = request.data.get('alias', employee_code)
        contact_no = request.data.get('contact_no', '')
        auth_type = request.data.get('auth_type', 'LOCAL')
        
        if not employee_code or not email or not name:
            return Response({
                'error': 'employee_code, email, and name are required'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Check if user already exists
        existing_user = User.objects.filter(
            Q(employee_code=employee_code) | Q(email=email) | Q(alias=alias)
        ).first()
        
        if existing_user:
            # Return existing user instead of error
            return Response({
                'success': True,
                'message': 'User already exists',
                'user': UserSerializer(existing_user).data
            }, status=status.HTTP_200_OK)
        
        try:
            new_user = User.objects.create_user(
                employee_code=employee_code,
                email=email,
                password=password,
                name=name,
                alias=alias,
                contact_no=contact_no,
                auth_type=auth_type,
                is_active=True,
                created_by=user
            )
            
            return Response({
                'success': True,
                'message': 'User created successfully',
                'user': UserSerializer(new_user).data
            }, status=status.HTTP_201_CREATED)
        except Exception as e:
            logger.error("manual_user_creation_failed", error=str(e), employee_code=employee_code)
            return Response({
                'error': f'Failed to create user: {str(e)}'
            }, status=status.HTTP_400_BAD_REQUEST)


class ProgramViewSet(viewsets.ModelViewSet):
    """ViewSet for Program management (HR only)."""
    queryset = Program.objects.all()
    serializer_class = ProgramSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        # Only HR can see all programs, others see only active
        user = self.request.user
        logger.info("program_queryset_request",
                   user_id=user.id if hasattr(user, 'id') else None,
                   is_staff=getattr(user, 'is_staff', False),
                   is_superuser=getattr(user, 'is_superuser', False))
        
        if user.is_staff or user.is_superuser:
            return Program.objects.all()
        return Program.objects.filter(is_active=True)
    
    def create(self, request, *args, **kwargs):
        """Create program (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        
        # Set created_by to current user
        program = serializer.save(created_by=user)
        
        logger.info("program_created", 
                   program_id=program.id, 
                   title=program.title,
                   created_by=user.id)
        
        return Response(
            ProgramSerializer(program).data,
            status=status.HTTP_201_CREATED
        )
    
    def update(self, request, *args, **kwargs):
        """Update program (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        return super().update(request, *args, **kwargs)
    
    def destroy(self, request, *args, **kwargs):
        """Delete program (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        return super().destroy(request, *args, **kwargs)
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get active program."""
        program = Program.objects.filter(is_active=True).first()
        if program:
            return Response(ProgramSerializer(program).data)
        return Response({'message': 'No active program'}, status=status.HTTP_404_NOT_FOUND)


class MentorViewSet(viewsets.ModelViewSet):
    """ViewSet for Mentor management."""
    queryset = Mentor.objects.all()
    serializer_class = MentorSerializer
    permission_classes = [IsAuthenticated]
    
    def get_serializer_class(self):
        """Use lightweight serializer for list views."""
        if self.action == 'list':
            return MentorListSerializer
        return MentorSerializer

    @action(detail=True, methods=['get'], permission_classes=[AllowAny], url_path='photo')
    def photo(self, request, pk=None):
        """Serve mentor profile photo with caching. Public for published mentors so list view can use <img src> without auth header."""
        mentor = Mentor.objects.filter(pk=pk).select_related('user').first()
        if not mentor or mentor.status != 'PUBLISHED':
            return Response(status=status.HTTP_404_NOT_FOUND)
        photo_path = mentor.profile_photo or (mentor.user and mentor.user.profile_photo)
        if not photo_path:
            return Response(status=status.HTTP_404_NOT_FOUND)
        import os
        from django.conf import settings as django_settings
        from django.http import HttpResponse
        full_path = os.path.join(django_settings.MEDIA_ROOT, photo_path)
        if not os.path.exists(full_path):
            return Response(status=status.HTTP_404_NOT_FOUND)
        with open(full_path, 'rb') as f:
            photo_data = f.read()
        ext = os.path.splitext(full_path)[1].lower()
        content_type = 'image/png' if ext == '.png' else 'image/jpeg'
        response = HttpResponse(photo_data, content_type=content_type)
        response['Cache-Control'] = 'public, max-age=86400'
        return response

    def get_queryset(self):
        user = self.request.user
        role = user.get_role()

        if role == 'HR':
            qs = Mentor.objects.all()
        elif role == 'MENTOR':
            # Only published mentors can access their profile
            qs = Mentor.objects.filter(user=user, status='PUBLISHED')
        else:
            # Mentees and Employees see only published mentors
            qs = Mentor.objects.filter(status='PUBLISHED')

        # Avoid N+1: prefetch user and program for list (no extra queries per row)
        # Annotate accepted pairing count so serializer avoids a per-row DB query
        if self.action == 'list':
            qs = qs.select_related('user', 'program').annotate(
                accepted_pairing_count=Count('pairings', filter=Q(pairings__status='ACCEPTED'))
            )
        return qs
    
    @action(detail=False, methods=['post'])
    def search_employee(self, request):
        """Search employee by code or email and fetch from Oracle (HR only)."""
        try:
            user = request.user
            if not user.is_staff:
                return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
            
            employee_code = request.data.get('employee_code')
            email = request.data.get('email')
            
            if not employee_code and not email:
                return Response({'error': 'Either employee_code or email is required'}, status=status.HTTP_400_BAD_REQUEST)
            
            try:
                oracle_result = OracleService.get_employee_profile(employee_code=employee_code, email=email)
                
                if not oracle_result:
                    return Response({
                        'success': False,
                        'message': 'No response from Oracle service. Please try again or contact system administrator.'
                    }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                
                if oracle_result.get('success'):
                    oracle_data = oracle_result.get('data')
                    
                    if not oracle_data:
                        return Response({
                            'success': False,
                            'message': 'Employee not found in HR system. Please verify the employee code.'
                        }, status=status.HTTP_404_NOT_FOUND)
                    
                    # Validate that Oracle actually returned valid employee data
                    # Check for EMPLOYEE_NAME - if missing or empty, employee doesn't exist in Oracle
                    employee_name = oracle_data.get('EMPLOYEE_NAME', '').strip()
                    employee_id = oracle_data.get('EMPLOYEE_ID', '').strip()
                    
                    # Employee must have either EMPLOYEE_NAME or EMPLOYEE_ID to be considered valid
                    if not employee_name and not employee_id:
                        logger.warning("oracle_employee_no_valid_data",
                                     employee_code=employee_code,
                                     oracle_keys=list(oracle_data.keys()),
                                     oracle_employee_name=oracle_data.get('EMPLOYEE_NAME'),
                                     oracle_employee_id=oracle_data.get('EMPLOYEE_ID'),
                                     message="Oracle returned data but EMPLOYEE_NAME and EMPLOYEE_ID are both missing or empty")
                        return Response({
                            'success': False,
                            'message': 'Employee not found in HR system. Please verify the employee code.'
                        }, status=status.HTTP_404_NOT_FOUND)
                    
                    try:
                        mapped_data = OracleService.map_oracle_to_user(oracle_data)
                        
                        # Debug: Log what Oracle returned and what we mapped
                        logger.info("oracle_search_mapping_debug",
                                   employee_code=employee_code,
                                   oracle_keys=list(oracle_data.keys()),
                                   oracle_employee_name=oracle_data.get('EMPLOYEE_NAME'),
                                   oracle_designation=oracle_data.get('DESIGNATION'),
                                   oracle_department=oracle_data.get('DEPARTMENT'),
                                   oracle_w_email=oracle_data.get('W_EMAIL'),
                                   oracle_band=oracle_data.get('BAND'),
                                   mapped_keys=list(mapped_data.keys()),
                                   mapped_name=mapped_data.get('name'),
                                   mapped_designation=mapped_data.get('designation'),
                                   mapped_department=mapped_data.get('department'),
                                   mapped_email=mapped_data.get('email'),
                                   mapped_band=mapped_data.get('band'),
                                   has_department_in_oracle='DEPARTMENT' in oracle_data,
                                   has_email_in_oracle='W_EMAIL' in oracle_data or 'PERSONAL_EMAIL' in oracle_data)
                    except Exception as map_error:
                        logger.error("oracle_mapping_error",
                                   employee_code=employee_code,
                                   error=str(map_error),
                                   traceback=traceback.format_exc())
                        return Response({
                            'success': False,
                            'message': f'Error processing Oracle data: {str(map_error)}'
                        }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
                    
                    # Convert binary profile_photo to base64 before removing binary field
                    # Profile photo is binary data and will cause UnicodeDecodeError if sent as-is
                    if 'profile_photo' in mapped_data and mapped_data['profile_photo']:
                        import base64
                        try:
                            # Convert binary image data to base64 string
                            mapped_data['profile_photo_base64'] = base64.b64encode(mapped_data['profile_photo']).decode('utf-8')
                            logger.debug("profile_photo_converted_to_base64",
                                       employee_code=employee_code,
                                       photo_size=len(mapped_data['profile_photo']),
                                       base64_length=len(mapped_data['profile_photo_base64']))
                        except Exception as e:
                            logger.error("profile_photo_base64_conversion_failed",
                                       employee_code=employee_code,
                                       error=str(e))
                            # If conversion fails, just remove the binary field without base64
                            pass
                        # Remove binary field after converting to base64
                        del mapped_data['profile_photo']
                    
                    # CRITICAL: Extract employee_code from oracle_data with fallback logic
                    # When searching by W_EMAIL, P_NUMBER is blank, so use EMPLOYEE_CODE
                    # This matches the requirement: "find by W_EMAIL method return P_Number as blank so as decided we will use EMPLOYEE_CODE"
                    p_number = str(oracle_data.get('P_NUMBER') or '').strip()
                    employee_code_val = str(oracle_data.get('EMPLOYEE_CODE') or '').strip()
                    
                    # Use EMPLOYEE_CODE if P_NUMBER is blank (which happens when searching by email)
                    if p_number:
                        final_employee_code = p_number
                    elif employee_code_val:
                        final_employee_code = employee_code_val
                    else:
                        # Fallback to PERSON_NUMBER if available, or use the provided employee_code parameter
                        person_number = str(oracle_data.get('PERSON_NUMBER') or '').strip()
                        final_employee_code = person_number or employee_code or ''
                    
                    # Ensure employee_code is included in the response with correct value
                    mapped_data['employee_code'] = final_employee_code
                    
                    # Extract name from Oracle data
                    # If EMPLOYEE_NAME exists and is valid, use it
                    # Otherwise, if we have EMPLOYEE_ID, we can still proceed but name will be missing
                    if employee_name:
                        mapped_data['name'] = employee_name
                    elif not mapped_data.get('name'):
                        # If no name from Oracle and no name in mapped data, employee is invalid
                        logger.warning("oracle_employee_no_name_after_mapping",
                                     employee_code=employee_code,
                                     oracle_employee_name=oracle_data.get('EMPLOYEE_NAME'),
                                     mapped_name=mapped_data.get('name'),
                                     message="Employee name is missing after mapping")
                        return Response({
                            'success': False,
                            'message': 'Employee not found in HR system. Please verify the employee code.'
                        }, status=status.HTTP_404_NOT_FOUND)
                    
                    # Final validation: name must not be empty or just the employee code
                    final_name = mapped_data.get('name', '').strip()
                    if not final_name or final_name == employee_code:
                        logger.warning("oracle_employee_invalid_name_final",
                                     employee_code=employee_code,
                                     final_name=final_name,
                                     message="Employee name is invalid (empty or equals employee code)")
                        return Response({
                            'success': False,
                            'message': 'Employee not found in HR system. Please verify the employee code.'
                        }, status=status.HTTP_404_NOT_FOUND)
                    
                    # map_oracle_to_user now includes email and alias mapping from W_EMAIL (or PERSONAL_EMAIL fallback) and USERNAME
                    # Ensure all expected fields are present (even if empty) for frontend display
                    # This prevents frontend from showing N/A when fields exist but are empty in Oracle
                    
                    # Ensure core fields are always present
                    if 'email' not in mapped_data:
                        mapped_data['email'] = ''
                    if 'alias' not in mapped_data:
                        mapped_data['alias'] = ''
                    if 'designation' not in mapped_data:
                        mapped_data['designation'] = ''
                    if 'department' not in mapped_data:
                        mapped_data['department'] = ''
                    if 'band' not in mapped_data:
                        mapped_data['band'] = ''
                    if 'business_unit' not in mapped_data:
                        mapped_data['business_unit'] = ''
                    if 'location' not in mapped_data:
                        mapped_data['location'] = ''
                    
                    # Log what fields are available for debugging
                    logger.info("search_employee_response_fields",
                              employee_code=employee_code,
                              mapped_fields=list(mapped_data.keys()),
                              has_email='email' in mapped_data and mapped_data.get('email'),
                              has_department='department' in mapped_data and mapped_data.get('department'),
                              oracle_has_w_email=bool(oracle_data.get('W_EMAIL') or oracle_data.get('PERSONAL_EMAIL')),
                              oracle_has_department=bool(oracle_data.get('DEPARTMENT')),
                              oracle_keys=list(oracle_data.keys()))
                    
                    return Response({'success': True, 'data': mapped_data})
                else:
                    # Get the error message from Oracle result
                    error_message = oracle_result.get('message', 'Employee not found in HR system')
                    status_code = oracle_result.get('status_code', 404)
                    
                    # Determine appropriate HTTP status code
                    if status_code == 500:
                        http_status = status.HTTP_502_BAD_GATEWAY  # Bad Gateway for upstream server errors
                    elif status_code == 404:
                        http_status = status.HTTP_404_NOT_FOUND
                    else:
                        http_status = status.HTTP_500_INTERNAL_SERVER_ERROR
                    
                    return Response({
                        'success': False, 
                        'message': error_message,
                        'oracle_status_code': status_code
                    }, status=http_status)
            except Exception as e:
                logger.error("oracle_search_error", 
                           employee_code=employee_code, 
                           error=str(e),
                           traceback=traceback.format_exc())
                return Response({
                    'success': False,
                    'message': f'Error searching Oracle: {str(e)}'
                }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        except Exception as e:
            logger.error("search_employee_endpoint_error", 
                       error=str(e),
                       error_type=type(e).__name__,
                       traceback=traceback.format_exc())
            return Response({
                'success': False,
                'message': f'Internal server error: {str(e)}',
                'error_type': type(e).__name__
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    
    def create(self, request, *args, **kwargs):
        """Create mentor - supports both Oracle search and manual creation (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        serializer = self.get_serializer(data=request.data)
        try:
            serializer.is_valid(raise_exception=True)
        except DRFValidationError as e:
            logger.warning("mentor_create_validation_failed", errors=e.detail, request_data_keys=list(request.data.keys()))
            return Response(
                {'error': 'Validation failed', 'message': 'Check the form fields.', 'details': e.detail},
                status=status.HTTP_400_BAD_REQUEST
            )
        
        # Get user from validated data
        user_obj = serializer.validated_data.get('user')
        if not user_obj:
            return Response(
                {'error': 'user_id is required'}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        
        employee_code = getattr(user_obj, 'employee_code', None)
        if not employee_code:
            return Response(
                {'error': 'User must have an employee_code to create a mentor.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        employee_code = str(employee_code).strip()
        
        # Check if user is already a Mentee (Role Conflict)
        if Mentee.objects.filter(user=user_obj, is_active=True).exists():
            logger.warning("mentee_cannot_be_mentor", 
                         user_id=user_obj.id, 
                         employee_code=employee_code)
            return Response({
                'error': 'Role Conflict',
                'message': 'This user is already an active Mentee. Address this conflict before appointing them as a Mentor.'
            }, status=status.HTTP_400_BAD_REQUEST)
        program = serializer.validated_data.get('program')
        
        # Check if mentor already exists for this user and program
        existing_mentor = Mentor.objects.filter(user=user_obj, program=program).first()
        if existing_mentor:
            logger.info("mentor_already_exists", 
                       mentor_id=existing_mentor.id,
                       employee_code=employee_code,
                       program_id=program.id)
            # Update existing mentor with new data if provided (allow empty strings)
            if 'skills' in serializer.validated_data:
                existing_mentor.skills = serializer.validated_data.get('skills') or ''
            if 'major_achievements' in serializer.validated_data:
                existing_mentor.major_achievements = serializer.validated_data.get('major_achievements') or ''
            existing_mentor.save()
            
            response_serializer = MentorSerializer(existing_mentor)
            return Response(
                {
                    'success': True,
                    'message': 'Mentor already exists for this user and program. Updated existing mentor.',
                    'data': response_serializer.data
                },
                status=status.HTTP_200_OK
            )
        
        # STEP 1: Fetch Oracle profile data and update User (so Users table has Oracle data)
        oracle_user_data = {}
        oracle_profile_data = {}
        try:
            logger.info("fetching_oracle_profile_for_mentor", employee_code=employee_code)
            oracle_result = OracleService.get_employee_profile(employee_code=employee_code)
            
            if oracle_result and isinstance(oracle_result, dict) and oracle_result.get('success') and oracle_result.get('data'):
                oracle_data = oracle_result['data']
                
                # STEP 1a: Map Oracle data to User fields and update User (save Oracle data to Users table)
                oracle_user_data = OracleService.map_oracle_to_user(oracle_data)
                logger.info("oracle_user_data_mapped_for_mentor", 
                          employee_code=employee_code,
                          fields=list(oracle_user_data.keys()))
                
                # Update User with Oracle data (preserve existing email/alias if already set)
                user_updated = False
                for field, value in oracle_user_data.items():
                    if value is not None and hasattr(user_obj, field):
                        # Don't override email/alias if they're already set
                        if field in ['email', 'alias'] and getattr(user_obj, field):
                            continue
                        # Don't override name if it's already set and different from employee_code
                        if field == 'name' and getattr(user_obj, field) and str(getattr(user_obj, field)) != str(employee_code):
                            continue
                        if field == 'profile_photo' and value:
                            user_obj.profile_photo = value
                            user_updated = True
                            continue
                        setattr(user_obj, field, value)
                        user_updated = True
                
                if user_updated:
                    user_obj.save()
                    logger.info("user_updated_with_oracle_data", 
                              employee_code=employee_code,
                              updated_fields=list(oracle_user_data.keys()))
                
                # STEP 1b: Build mentor profile data from User (for mentor creation)
                oracle_profile_data = {
                    'employee_id': getattr(user_obj, 'employee_id', None) or '',
                    'designation': getattr(user_obj, 'designation', None) or '',
                    'business_unit': getattr(user_obj, 'business_unit', None) or '',
                    'department': getattr(user_obj, 'department', None) or '',
                    'location': getattr(user_obj, 'location', None) or '',
                    'band': getattr(user_obj, 'band', None) or '',
                    'essar_experience': getattr(user_obj, 'essar_experience', None),
                    'qualifications': getattr(user_obj, 'qualifications', None) or '',
                    'profile_photo': getattr(user_obj, 'profile_photo', None),
                    'reporting_manager_name': getattr(user_obj, 'reporting_manager_name', None) or '',
                    'reporting_manager_ecode': getattr(user_obj, 'reporting_manager_ecode', None) or '',
                }
                # Remove None/empty so we don't overwrite with empty strings where not desired
                oracle_profile_data = {k: v for k, v in oracle_profile_data.items() if v is not None and v != ''}
                
                logger.info("oracle_profile_data_mapped_from_user", 
                          employee_code=employee_code,
                          fields=list(oracle_profile_data.keys()))
            else:
                logger.warning("oracle_profile_not_success_for_mentor", 
                             employee_code=employee_code,
                             has_result=bool(oracle_result),
                             success=oracle_result.get('success') if isinstance(oracle_result, dict) else None)
        except Exception as e:
            logger.warning("oracle_profile_fetch_failed_for_mentor", 
                         error=str(e), 
                         employee_code=employee_code,
                         traceback=traceback.format_exc())
            # Continue without Oracle data for manual creation
        
        # STEP 2: Create mentor with data from User table (which now has Oracle data) and form data
        linkedin_url = serializer.validated_data.get('linkedin_url')
        if linkedin_url is not None and str(linkedin_url).strip() == '':
            linkedin_url = None
        try:
            mentor = Mentor.objects.create(
                user=user_obj,
                program=program,
                skills=serializer.validated_data.get('skills') or '',
                major_achievements=serializer.validated_data.get('major_achievements') or '',
                linkedin_url=linkedin_url,
                created_by=request.user,
                **oracle_profile_data
            )
        except Exception as e:
            # Handle any other database errors (e.g., unique constraint violation)
            logger.error("mentor_creation_failed",
                        employee_code=employee_code,
                        program_id=program.id,
                        error=str(e),
                        traceback=traceback.format_exc())
            return Response({
                'error': f'Failed to create mentor: {str(e)}',
                'detail': 'This user may already be a mentor for this program.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        logger.info("mentor_created", 
                   mentor_id=mentor.id, 
                   employee_code=employee_code,
                   has_oracle_data=bool(oracle_profile_data))
        
        # Serialize the created mentor instance (not dict)
        response_serializer = MentorSerializer(mentor)
        headers = self.get_success_headers(response_serializer.data)
        return Response(
            response_serializer.data,
            status=status.HTTP_201_CREATED,
            headers=headers
        )
    
    def update(self, request, *args, **kwargs):
        """Update mentor (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        return super().update(request, *args, **kwargs)
    
    def destroy(self, request, *args, **kwargs):
        """Delete mentor (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        return super().destroy(request, *args, **kwargs)
    
    @action(detail=True, methods=['post'])
    def publish(self, request, pk=None):
        """Publish individual mentor (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        mentor = self.get_object()
        
        # Validate profile is complete before publishing
        validation_errors = []
        
        # Check Oracle employee details are present
        if not mentor.user.designation or not mentor.user.designation.strip():
            validation_errors.append('Designation is required')
        if not mentor.user.department or not mentor.user.department.strip():
            validation_errors.append('Department is required')
        if not mentor.user.business_unit or not mentor.user.business_unit.strip():
            validation_errors.append('Business Unit is required')
        if not mentor.skills or not mentor.skills.strip():
            validation_errors.append('About Mentor is required')
        has_photo = bool(mentor.profile_photo) or bool(getattr(mentor.user, 'profile_photo', None))
        if not has_photo:
            validation_errors.append('Profile Photo is required')
        
        if validation_errors:
            return Response({
                'success': False,
                'error': 'Profile is incomplete. Cannot publish mentor.',
                'validation_errors': validation_errors,
                'message': 'Please complete the mentor profile before publishing. Required: basic details (Designation, Department, Business Unit), About Mentor, and Profile Photo.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Update status to PUBLISHED (only status field needed)
        mentor.status = 'PUBLISHED'
        mentor.save()
        
        logger.info("mentor_published",
                   mentor_id=mentor.id,
                   employee_code=mentor.user.employee_code,
                   published_by=user.id)
        
        return Response({
            'success': True,
            'message': 'Mentor published successfully',
            'mentor_id': mentor.id
        })
    
    @action(detail=False, methods=['post'])
    def bulk_publish(self, request):
        """Publish multiple mentors at once (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        mentor_ids = request.data.get('mentor_ids', [])
        if not mentor_ids:
            return Response({
                'error': 'mentor_ids is required. Provide a list of mentor IDs.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        if not isinstance(mentor_ids, list):
            return Response({
                'error': 'mentor_ids must be a list of mentor IDs.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Get mentors that exist and are not already published
        mentors = Mentor.objects.filter(
            id__in=mentor_ids,
            status='NOMINATED'
        ).select_related('user')
        
        if not mentors.exists():
            return Response({
                'error': 'No unpublished mentors found with the provided IDs.'
            }, status=status.HTTP_404_NOT_FOUND)
        
        # Validate each mentor profile is complete before publishing
        incomplete_mentors = []
        for mentor in mentors:
            validation_errors = []
            
            # Check Oracle employee details are present
            if not mentor.user.designation or not mentor.user.designation.strip():
                validation_errors.append('Designation')
            if not mentor.user.department or not mentor.user.department.strip():
                validation_errors.append('Department')
            if not mentor.user.business_unit or not mentor.user.business_unit.strip():
                validation_errors.append('Business Unit')
            if not mentor.skills or not mentor.skills.strip():
                validation_errors.append('About Mentor')
            has_photo = bool(mentor.profile_photo) or bool(getattr(mentor.user, 'profile_photo', None))
            if not has_photo:
                validation_errors.append('Profile Photo')
            
            if validation_errors:
                incomplete_mentors.append({
                    'mentor_id': mentor.id,
                    'mentor_name': mentor.user.name,
                    'employee_code': mentor.user.employee_code,
                    'missing_fields': validation_errors
                })
        
        if incomplete_mentors:
            return Response({
                'success': False,
                'error': 'Some mentor profiles are incomplete. Cannot publish.',
                'incomplete_mentors': incomplete_mentors,
                'message': f'{len(incomplete_mentors)} mentor(s) have incomplete profiles. Please complete basic details (Designation, Department, Business Unit), About Mentor, and Profile Photo before publishing.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Publish all mentors - update status to PUBLISHED
        updated_count = mentors.update(
            status='PUBLISHED'
        )
        
        logger.info("mentors_bulk_published",
                   mentor_ids=list(mentors.values_list('id', flat=True)),
                   count=updated_count,
                   published_by=user.id)
        
        return Response({
            'success': True,
            'message': f'Successfully published {updated_count} mentor(s)',
            'published_count': updated_count,
            'mentor_ids': list(mentors.values_list('id', flat=True))
        })
    
    @action(detail=False, methods=['post'])
    def bulk_unpublish(self, request):
        """Unpublish multiple mentors at once (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        mentor_ids = request.data.get('mentor_ids', [])
        if not mentor_ids:
            return Response({
                'error': 'mentor_ids is required. Provide a list of mentor IDs.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        if not isinstance(mentor_ids, list):
            return Response({
                'error': 'mentor_ids must be a list of mentor IDs.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Get mentors that exist and are published
        mentors = Mentor.objects.filter(
            id__in=mentor_ids,
            status='PUBLISHED'
        )
        
        if not mentors.exists():
            return Response({
                'error': 'No published mentors found with the provided IDs.'
            }, status=status.HTTP_404_NOT_FOUND)
        
        # Unpublish all mentors (set back to NOMINATED)
        updated_count = mentors.update(
            status='NOMINATED'
        )
        
        logger.info("mentors_bulk_unpublished",
                   mentor_ids=list(mentors.values_list('id', flat=True)),
                   count=updated_count,
                   unpublished_by=user.id)
        
        return Response({
            'success': True,
            'message': f'Successfully unpublished {updated_count} mentor(s)',
            'unpublished_count': updated_count,
            'mentor_ids': list(mentors.values_list('id', flat=True))
        })
    
    @action(detail=True, methods=['post'])
    def make_live(self, request, pk=None):
        """Make mentor live (HR only) - DEPRECATED: Use publish instead."""
        # This action is deprecated - publishing a mentor makes them available
        mentor = self.get_object()
        mentor.status = 'PUBLISHED'
        mentor.save()
        return Response({'message': 'Mentor is now published (make_live is deprecated, use publish instead)'})
    
    @action(detail=True, methods=['put', 'patch'])
    def update_profile(self, request, pk=None):
        """Update mentor profile (Skills, Trivia, Photo, LinkedIn URL)."""
        mentor = self.get_object()
        
        # Only mentor themselves or HR can update
        if mentor.user != request.user and not request.user.is_staff:
            return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
        
        # Update skills
        if 'skills' in request.data:
            mentor.skills = request.data.get('skills', mentor.skills)
        
        # Update major achievements
        if 'major_achievements' in request.data:
            mentor.major_achievements = request.data.get('major_achievements', mentor.major_achievements)
        
        # Update LinkedIn URL
        if 'linkedin_url' in request.data:
            mentor.linkedin_url = request.data.get('linkedin_url', mentor.linkedin_url)
        
        # Handle photo upload (base64 encoded or binary)
        if 'profile_photo' in request.data:
            photo_data = request.data.get('profile_photo')
            if photo_data:
                # If it's a base64 string, decode it
                if isinstance(photo_data, str) and photo_data.startswith('data:image'):
                    # Extract base64 data
                    header, encoded = photo_data.split(',', 1)
                    photo_data = base64.b64decode(encoded) if encoded else None
                elif isinstance(photo_data, str):
                    # Assume it's base64 without data URL prefix
                    photo_data = base64.b64decode(photo_data) if photo_data else None
                else:
                    photo_data = None
                # Only set if we got non-empty bytes (don't overwrite with empty)
                if photo_data:
                    mentor.profile_photo = save_profile_photo(photo_data, mentor.user.employee_code)
        
        if not mentor.profile_photo:
            return Response({'error': 'Profile photo is required. Please add or keep a profile photo.'}, status=status.HTTP_400_BAD_REQUEST)
        
        mentor.save()
        logger.info("mentor_profile_updated", mentor_id=mentor.id, updated_fields=list(request.data.keys()))
        
        return Response(MentorSerializer(mentor).data)
    
    @action(detail=False, methods=['post'])
    def bulk_upload(self, request):
        """Bulk upload mentors from CSV file (HR only)."""
        try:
            user = request.user
            if not user.is_staff:
                return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
            
            # Check if file is provided
            if 'file' not in request.FILES:
                return Response({
                    'error': 'CSV file is required',
                    'message': 'Please upload a CSV file with Employee Code and Name columns'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            csv_file = request.FILES['file']
            program_id = request.data.get('program_id') or request.POST.get('program_id')
            
            if not program_id:
                return Response({
                    'error': 'Program ID is required',
                    'message': 'Please select a program for the mentors'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Convert program_id to integer if it's a string
            try:
                program_id_int = int(program_id) if isinstance(program_id, str) else program_id
                program = Program.objects.get(id=program_id_int)
                # Note: We allow inactive programs for HR users (they can see all programs)
                # But we log a warning if program is inactive
                if not program.is_active:
                    logger.warning("bulk_upload_inactive_program",
                                 program_id=program_id_int,
                                 program_title=program.title)
            except (Program.DoesNotExist, ValueError, TypeError) as e:
                logger.error("bulk_upload_invalid_program",
                            program_id=program_id,
                            error=str(e))
                return Response({
                    'error': 'Invalid program',
                    'message': f'The selected program does not exist. Program ID: {program_id}'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Parse CSV file
            # Read file content (try multiple encodings for Excel/regional CSVs)
            raw_bytes = csv_file.read()
            file_content = None
            encodings_to_try = (
                'utf-8-sig', 'utf-8', 'cp1252', 'latin-1', 'iso-8859-1',
                'cp1256', 'utf-16', 'utf-16-le', 'utf-16-be',
            )
            for encoding in encodings_to_try:
                try:
                    file_content = raw_bytes.decode(encoding)
                    break
                except (UnicodeDecodeError, LookupError):
                    continue
            if file_content is None:
                # Last resort: decode with replacement so invalid bytes become
                try:
                    file_content = raw_bytes.decode('utf-8', errors='replace')
                except Exception:
                    return Response({
                        'error': 'File encoding error',
                        'message': 'The CSV file could not be read. Please save the file as UTF-8 or "CSV (Comma delimited)" from Excel and try again.',
                        'success': False
                    }, status=status.HTTP_400_BAD_REQUEST)
            csv_reader = csv.DictReader(io.StringIO(file_content))
            
            # Check if CSV has headers
            if csv_reader.fieldnames is None:
                return Response({
                    'error': 'Invalid CSV file',
                    'message': 'CSV file appears to be empty or invalid. Please ensure it has headers.'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Validate CSV has required columns
            required_columns = ['Employee Code', 'Name']
            # Optional columns that may be present
            optional_columns = ['About Mentor', 'Trivia', 'LinkedIn URL']
            
            # Normalize fieldnames for comparison (case-insensitive, handle spaces/underscores)
            fieldnames_normalized = {f.lower().replace(' ', '_').replace('-', '_'): f for f in csv_reader.fieldnames if f}
            
            # Check for required columns
            has_employee_code = any('employee' in k and 'code' in k for k in fieldnames_normalized.keys())
            has_name = 'name' in fieldnames_normalized
            
            if not has_employee_code or not has_name:
                return Response({
                    'error': 'Invalid CSV format',
                    'message': f'CSV must contain columns: {", ".join(required_columns)}',
                    'found_columns': csv_reader.fieldnames
                }, status=status.HTTP_400_BAD_REQUEST)
            
            results = {
                'success': [],
                'failed': [],
                'skipped': []
            }
            
            # Process each row
            for row_num, row in enumerate(csv_reader, start=2):  # Start at 2 (row 1 is header)
                try:
                    # Get employee code and name (handle different column name formats)
                    employee_code = None
                    name = None
                    skills = None  # About Mentor
                    major_achievements = None
                    linkedin_url = None
                    
                    # Try different column name variations
                    for key in row.keys():
                        key_lower = key.lower().replace(' ', '_').replace('-', '_')
                        if 'employee' in key_lower and 'code' in key_lower:
                            employee_code = row[key].strip() if row[key] else None
                        elif key_lower == 'name':
                            name = row[key].strip() if row[key] else None
                        elif 'about' in key_lower and 'mentor' in key_lower:
                            skills = row[key].strip() if row[key] else None
                        elif ('major' in key_lower and 'achievement' in key_lower) or key_lower == 'trivia':
                            major_achievements = row[key].strip() if row[key] else None
                        elif 'linkedin' in key_lower and 'url' in key_lower:
                            linkedin_url = row[key].strip() if row[key] else None
                    
                    if not employee_code:
                        results['failed'].append({
                            'row': row_num,
                            'employee_code': None,
                            'name': name or 'N/A',
                            'error': 'Employee Code is missing'
                        })
                        continue
                    
                    if not name:
                        name = employee_code  # Use employee code as fallback
                    
                    # Validate LinkedIn URL format if provided
                    if linkedin_url:
                        from django.core.validators import URLValidator
                        from django.core.exceptions import ValidationError
                        validator = URLValidator()
                        try:
                            validator(linkedin_url)
                        except ValidationError:
                            results['failed'].append({
                                'row': row_num,
                                'employee_code': employee_code,
                                'name': name,
                                'error': f'Invalid LinkedIn URL format: {linkedin_url}'
                            })
                            continue
                    
                    # Fetch Oracle profile data FIRST (before creating user)
                    # This ensures we only create users for valid, eligible mentors
                    try:
                        logger.info("bulk_upload_fetching_oracle", 
                                   employee_code=employee_code,
                                   row=row_num)
                        oracle_result = OracleService.get_employee_profile(employee_code)
                        
                        # Handle Oracle result structure (has 'success' and 'data' keys)
                        if isinstance(oracle_result, dict) and 'success' in oracle_result:
                            if not oracle_result.get('success'):
                                results['failed'].append({
                                    'row': row_num,
                                    'employee_code': employee_code,
                                    'name': name,
                                    'error': oracle_result.get('message', 'Employee not found in HR system')
                                })
                                continue
                            oracle_data = oracle_result.get('data', {})
                        else:
                            oracle_data = oracle_result
                        
                        if not oracle_data or not oracle_data.get('EMPLOYEE_NAME'):
                            results['failed'].append({
                                'row': row_num,
                                'employee_code': employee_code,
                                'name': name,
                                'error': 'Employee not found in HR system'
                            })
                            continue
                        
                        # HR Manage Mentors: do not validate band/grade for bulk upload (any band can be added)
                        
                        # Map Oracle data to User
                        oracle_user_data = OracleService.map_oracle_to_user(oracle_data)
                        oracle_profile_data = OracleService.map_oracle_to_profile(oracle_data)
                        
                        # NOW create/get user ONLY after all validations pass
                        user_obj, user_created = User.objects.get_or_create(
                            employee_code=employee_code,
                            defaults={
                                'name': name,
                                'email': f'{employee_code}@essar.com',
                                'alias': employee_code,
                                'auth_type': 'LOCAL'
                            }
                        )
                        
                        # Check if user is an active mentee (Role Conflict)
                        if Mentee.objects.filter(user=user_obj, is_active=True).exists():
                            results['skipped'].append({
                                'row': row_num,
                                'employee_code': employee_code,
                                'name': user_obj.name,
                                'reason': 'User is an active Mentee (Role Conflict)'
                            })
                            continue
                        
                        # Update user with Oracle data
                        for key, value in oracle_user_data.items():
                            if value:  # Only update if value is not empty
                                setattr(user_obj, key, value)
                        
                        # Preserve existing email/alias if already set
                        if not user_created and user_obj.email and user_obj.email != f'{employee_code}@essar.com':
                            pass  # Keep existing email
                        elif not user_obj.email:
                            user_obj.email = oracle_user_data.get('email', f'{employee_code}@essar.com')
                        
                        if not user_obj.alias:
                            user_obj.alias = oracle_user_data.get('alias', employee_code)
                        
                        user_obj.save()
                        
                        # Check if mentor already exists
                        existing_mentor = Mentor.objects.filter(user=user_obj, program=program).first()
                        if existing_mentor:
                            results['skipped'].append({
                                'row': row_num,
                                'employee_code': employee_code,
                                'name': user_obj.name,
                                'reason': 'Mentor already exists for this program'
                            })
                            continue
                        
                        # Create mentor with CSV data and Oracle data
                        mentor = Mentor.objects.create(
                            user=user_obj,
                            program=program,
                            skills=skills or '',  # About Mentor from CSV
                            major_achievements=major_achievements or '',  # Major Achievements from CSV
                            linkedin_url=linkedin_url or None,  # LinkedIn URL from CSV
                            designation=oracle_profile_data.get('designation', ''),
                            business_unit=oracle_profile_data.get('business_unit', ''),
                            department=oracle_profile_data.get('department', ''),
                            location=oracle_profile_data.get('location', ''),
                            band=oracle_profile_data.get('band', ''),
                            essar_experience=oracle_profile_data.get('essar_experience'),
                            qualifications=oracle_profile_data.get('qualifications', ''),
                            reporting_manager_name=oracle_profile_data.get('reporting_manager_name', ''),
                            reporting_manager_ecode=oracle_profile_data.get('reporting_manager_ecode', ''),
                            profile_photo=oracle_profile_data.get('profile_photo'),  # Photo from Oracle
                            status='NOMINATED',
                            created_by=user
                        )
                        
                        results['success'].append({
                            'row': row_num,
                            'employee_code': employee_code,
                            'name': user_obj.name,
                            'mentor_id': mentor.id
                        })
                        
                        logger.info("bulk_upload_mentor_created",
                                   employee_code=employee_code,
                                   mentor_id=mentor.id,
                                   row=row_num)
                        
                    except Exception as oracle_error:
                        logger.error("bulk_upload_oracle_error",
                                   employee_code=employee_code,
                                   row=row_num,
                                   error=str(oracle_error),
                                   traceback=traceback.format_exc())
                        results['failed'].append({
                            'row': row_num,
                            'employee_code': employee_code,
                            'name': name,
                            'error': f'Oracle fetch failed: {str(oracle_error)}'
                        })
                        continue
                        
                except Exception as row_error:
                    logger.error("bulk_upload_row_error",
                               row=row_num,
                               error=str(row_error),
                               traceback=traceback.format_exc())
                    results['failed'].append({
                        'row': row_num,
                        'employee_code': employee_code or 'N/A',
                        'name': name or 'N/A',
                        'error': f'Processing error: {str(row_error)}'
                    })
                    continue
            
            # Return results
            total_processed = len(results['success']) + len(results['failed']) + len(results['skipped'])
            
            return Response({
                'success': True,
                'message': f'Bulk upload completed. Processed {total_processed} records.',
                'summary': {
                    'total': total_processed,
                    'successful': len(results['success']),
                    'failed': len(results['failed']),
                    'skipped': len(results['skipped'])
                },
                'results': results
            }, status=status.HTTP_200_OK)
            
        except csv.Error as e:
            logger.error("bulk_upload_csv_error",
                        error=str(e),
                        traceback=traceback.format_exc())
            return Response({
                'error': 'Invalid CSV file',
                'message': f'Error parsing CSV file: {str(e)}. Please check the file format and try again.',
                'success': False
            }, status=status.HTTP_400_BAD_REQUEST)
        except UnicodeDecodeError as e:
            logger.error("bulk_upload_encoding_error",
                        error=str(e),
                        traceback=traceback.format_exc())
            return Response({
                'error': 'File encoding error',
                'message': 'The CSV file encoding is not supported. Please save the file as UTF-8 and try again.',
                'success': False
            }, status=status.HTTP_400_BAD_REQUEST)
        except Exception as e:
            logger.error("bulk_upload_unexpected_error",
                        error=str(e),
                        error_type=type(e).__name__,
                        traceback=traceback.format_exc())
            from .utils import handle_api_exception
            error_response, status_code = handle_api_exception(
                e,
                context={'endpoint': 'bulk_upload', 'action': 'process_upload'},
                user_message=f"An unexpected error occurred: {str(e)}"
            )
            error_response['error'] = 'Bulk upload failed'
            error_response['message'] = error_response.get('message', f'An error occurred: {str(e)}')
            return Response(error_response, status=status_code)


class MenteeViewSet(viewsets.ModelViewSet):
    """ViewSet for Mentee management."""
    queryset = Mentee.objects.all()
    serializer_class = MenteeSerializer
    permission_classes = [IsAuthenticated]
    
    def get_serializer_class(self):
        """Use lightweight serializer for list view."""
        if self.action == 'list':
            return MenteeListSerializer
        return MenteeSerializer
    
    def get_queryset(self):
        user = self.request.user
        
        # Log user information for debugging
        logger.info("mentee_queryset_request", 
                   user_id=user.id if hasattr(user, 'id') else None,
                   user_type=type(user).__name__,
                   is_authenticated=user.is_authenticated if hasattr(user, 'is_authenticated') else False,
                   employee_code=getattr(user, 'employee_code', None))
        
        # Base queryset with eager loading
        base_queryset = Mentee.objects.select_related('user', 'program')
        
        # ALWAYS check if user is in Mentee table first - if they are, return their mentee record
        # This ensures enrolled users can always see their mentee profile regardless of role
        if hasattr(user, 'id') and user.id:
            # Try querying by user object first; fall back to user_id if no results
            user_mentees = base_queryset.filter(user=user, is_active=True)
            user_mentees_found = user_mentees.exists()
            if not user_mentees_found:
                user_mentees = base_queryset.filter(user_id=user.id, is_active=True)
                user_mentees_found = user_mentees.exists()
        else:
            # User doesn't have an ID, return empty queryset
            logger.warning("user_has_no_id", user_type=type(user).__name__)
            return Mentee.objects.none()

        logger.info("mentee_query_result",
                   user_id=user.id if hasattr(user, 'id') else None,
                   has_mentee_record=user_mentees_found)

        if user_mentees_found:
            return user_mentees
        
        # If user is not a mentee, check their role for other access
        role = user.get_role()
        logger.info("user_role_determined", user_id=user.id if hasattr(user, 'id') else None, role=role)
        
        if role == 'HR':
            # Only mentees with valid user and program (avoid 500 when serializing)
            return base_queryset.filter(
                user__isnull=False,
                program__isnull=False
            ).select_related('user', 'program')
        elif role == 'MENTOR':
            # Mentors see mentees who selected them (Selected Me) + assigned mentees (pairings)
            mentor = Mentor.objects.filter(user=user).first()
            if mentor:
                pairing_mentee_ids = MentorMenteePairing.objects.filter(mentor=mentor).values_list('mentee_id', flat=True)
                selection_mentee_ids = MentorSelection.objects.filter(mentor=mentor).values_list('mentee_id', flat=True)
                all_mentee_ids = set(pairing_mentee_ids) | set(selection_mentee_ids)
                if all_mentee_ids:
                    return base_queryset.filter(id__in=all_mentee_ids)
        
        logger.warning("no_mentee_records_found", user_id=user.id if hasattr(user, 'id') else None)
        return Mentee.objects.none()
    
    def list(self, request, *args, **kwargs):
        """List mentees with explicit error handling to surface serialization issues."""
        try:
            return super().list(request, *args, **kwargs)
        except Exception as e:
            logger.error(
                "mentee_list_error",
                error=str(e),
                error_type=type(e).__name__,
                traceback=traceback.format_exc(),
            )
            return Response(
                {
                    "error": "Failed to load mentees list",
                    "detail": str(e),
                    "message": "Check server logs for full traceback.",
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
    
    @action(detail=True, methods=['get'], permission_classes=[IsAuthenticated], url_path='photo')
    def photo(self, request, pk=None):
        """Serve mentee profile photo from the media folder."""
        import os
        from django.conf import settings as django_settings
        from django.http import HttpResponse
        mentee = self.get_queryset().filter(pk=pk).select_related('user').first()
        if not mentee:
            return Response(status=status.HTTP_404_NOT_FOUND)
        photo_path = mentee.profile_photo or (mentee.user and mentee.user.profile_photo)
        if not photo_path:
            return Response(status=status.HTTP_404_NOT_FOUND)
        full_path = os.path.join(django_settings.MEDIA_ROOT, photo_path)
        if not os.path.exists(full_path):
            return Response(status=status.HTTP_404_NOT_FOUND)
        with open(full_path, 'rb') as f:
            photo_data = f.read()
        ext = os.path.splitext(full_path)[1].lower()
        content_type = 'image/png' if ext == '.png' else 'image/jpeg'
        response = HttpResponse(photo_data, content_type=content_type)
        response['Cache-Control'] = 'private, max-age=86400'
        return response

    @action(detail=False, methods=['post'])
    def enroll(self, request):
        """Enroll in active program and fetch Oracle profile data."""
        active_program = Program.objects.filter(is_active=True).first()
        if not active_program:
            return Response({'error': 'No active program'}, status=status.HTTP_404_NOT_FOUND)
        
        user = request.user
        employee_code = user.employee_code
        
        # Check if user is already a Mentor (Role Conflict)
        # Note: We check for PUBLISHED status because NOMINATED mentors might not be final
        if Mentor.objects.filter(user=user, status='PUBLISHED').exists():
            logger.warning("mentor_cannot_enroll_as_mentee", 
                         user_id=user.id, 
                         employee_code=employee_code)
            return Response({
                'error': 'Role Conflict',
                'message': 'You are already a Mentor. You cannot enroll as a Mentee.'
            }, status=status.HTTP_403_FORBIDDEN)
        
        # Check if already enrolled - return existing mentee instead of error
        existing_mentee = Mentee.objects.filter(user=user, program=active_program).first()
        if existing_mentee:
            logger.info("mentee_already_enrolled", 
                       mentee_id=existing_mentee.id,
                       employee_code=employee_code,
                       status=existing_mentee.status)
            return Response(MenteeSerializer(existing_mentee).data, status=status.HTTP_200_OK)
        
        # STEP 1: Fetch Oracle profile data and update User first
        oracle_user_data = {}
        oracle_profile_data = {}
        oracle_raw_data = {}
        user_band = None
        oracle_success = False
        
        try:
            logger.info("fetching_oracle_profile_for_mentee", employee_code=employee_code)
            oracle_result = OracleService.get_employee_profile(employee_code)
            oracle_success = oracle_result.get('success', False)
            
            if oracle_success:
                oracle_raw_data = oracle_result['data']
                
                # STEP 1a: Map Oracle data to User fields and update User
                oracle_user_data = OracleService.map_oracle_to_user(oracle_raw_data)
                logger.info("oracle_user_data_mapped_for_mentee", 
                          employee_code=employee_code,
                          fields=list(oracle_user_data.keys()))
                
                # Update User with Oracle data (preserve existing email/alias from LDAP if present)
                user_updated = False
                for field, value in oracle_user_data.items():
                    if value and hasattr(user, field):
                        # Don't override email/alias if they're already set (from LDAP)
                        if field in ['email', 'alias'] and getattr(user, field):
                            continue
                        # Don't override name if it's already set and different
                        if field == 'name' and getattr(user, field) and getattr(user, field) != employee_code:
                            continue
                        setattr(user, field, value)
                        user_updated = True
                
                if user_updated:
                    user.save()
                    logger.info("user_updated_with_oracle_data_for_mentee", 
                              employee_code=employee_code,
                              updated_fields=list(oracle_user_data.keys()))
                
                # Extract band from User (which now has Oracle data)
                user_band = user.band.strip() if user.band else ''
                
                # Normalize band (strip whitespace, handle case)
                if user_band:
                    user_band = user_band.strip().upper()
                
                # STEP 1b: Map User fields to Mentee fields (for mentee creation)
                # Extract mentee-specific fields from User model
                oracle_profile_data = {
                    'employee_id': user.employee_id,
                    'designation': user.designation,
                    'business_unit': user.business_unit,
                    'department': user.department,
                    'location': user.location,
                    'band': user.band,
                    'essar_experience': user.essar_experience,
                    'qualifications': user.qualifications,
                    'profile_photo': user.profile_photo,  # Binary field
                    'reporting_manager_name': user.reporting_manager_name,
                    'reporting_manager_ecode': user.reporting_manager_ecode,
                }
                # Remove None/empty values to avoid overwriting with empty strings
                oracle_profile_data = {k: v for k, v in oracle_profile_data.items() if v is not None and v != ''}
                
                logger.info("oracle_profile_fetched_for_mentee", 
                          employee_code=employee_code,
                          band=user_band,
                          fields=list(oracle_profile_data.keys()))
            else:
                logger.warning("oracle_profile_fetch_failed_for_mentee",
                             employee_code=employee_code,
                             message=oracle_result.get('message', 'Unknown error'))
        except Exception as e:
            logger.error("oracle_profile_fetch_exception_for_mentee", 
                       error=str(e), 
                       employee_code=employee_code,
                       traceback=traceback.format_exc())
            # Continue to check eligibility with user.band as fallback
        
        # If still no band, try user.band as fallback
        if not user_band:
            user_band = user.band.strip().upper() if user.band else None
            logger.info("using_user_band_as_fallback",
                       employee_code=employee_code,
                       user_band=user_band)
        
        # Normalize mentee_grades for comparison (strip and uppercase)
        normalized_mentee_grades = [grade.strip().upper() if isinstance(grade, str) else str(grade).strip().upper() 
                                    for grade in active_program.mentee_grades]
        
        # Log for debugging
        logger.info("eligibility_check_debug",
                   employee_code=employee_code,
                   user_band_raw=user_band,
                   user_band_from_model=user.band,
                   oracle_success=oracle_success,
                   mentee_grades_raw=active_program.mentee_grades,
                   normalized_mentee_grades=normalized_mentee_grades)
        
        # Check eligibility - band must be in mentee_grades
        if not user_band:
            logger.error("band_not_found_for_eligibility",
                       employee_code=employee_code,
                       oracle_success=oracle_success,
                       user_band_from_model=user.band)
            return Response({
                'error': 'Unable to determine your band from HR system. Please contact HR to update your profile.'
            }, status=status.HTTP_403_FORBIDDEN)
        
        # Normalize user_band for comparison
        normalized_user_band = user_band.strip().upper() if isinstance(user_band, str) else str(user_band).strip().upper()
        
        # Validate band is in eligible grades (case-insensitive, whitespace-insensitive)
        if normalized_user_band not in normalized_mentee_grades:
            logger.warning("band_not_eligible",
                         employee_code=employee_code,
                         user_band=normalized_user_band,
                         user_band_original=user_band,
                         eligible_bands=active_program.mentee_grades,
                         normalized_eligible_bands=normalized_mentee_grades,
                         comparison_result=False)
            return Response({
                'error': f'Your band ({user_band}) is not eligible for this program. Eligible bands: {", ".join(active_program.mentee_grades)}'
            }, status=status.HTTP_403_FORBIDDEN)
        
        logger.info("eligibility_check_passed",
                   employee_code=employee_code,
                   user_band=normalized_user_band,
                   eligible_bands=normalized_mentee_grades,
                   comparison_result=True)
        
        # Create mentee with Oracle profile data (including photo)
        try:
            mentee = Mentee.objects.create(
                user=user,
                program=active_program,
                status='ENROLLED',
                **oracle_profile_data
            )
            
            logger.info("mentee_enrolled_successfully", 
                       mentee_id=mentee.id, 
                       employee_code=employee_code,
                       band=user_band,
                       has_photo='profile_photo' in oracle_profile_data)
            
            return Response(MenteeSerializer(mentee).data, status=status.HTTP_201_CREATED)
        except Exception as e:
            logger.error("mentee_creation_failed",
                       employee_code=employee_code,
                       error=str(e),
                       traceback=traceback.format_exc())
            return Response({
                'error': f'Failed to create mentee profile: {str(e)}'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    
    @action(detail=True, methods=['post'])
    def complete_profile(self, request, pk=None):
        """Complete mentee profile (Skills, About Me, Photo)."""
        mentee = self.get_object()
        if mentee.user != request.user:
            return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
        
        # Validate required fields
        skills = request.data.get('skills', '').strip()
        about_me = request.data.get('about_me', '').strip()
        
        if not skills:
            return Response({'error': 'Skills are required'}, status=status.HTTP_400_BAD_REQUEST)
        
        if not about_me:
            return Response({'error': 'About Me is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        mentee.skills = skills
        mentee.about_me = about_me
        
        # LinkedIn URL (optional)
        if 'linkedin_url' in request.data:
            linkedin_url = request.data.get('linkedin_url') or ''
            mentee.linkedin_url = linkedin_url.strip() or None
        
        # Handle photo upload (base64 encoded or binary) - Profile photo is required
        if 'profile_photo' in request.data:
            photo_data = request.data.get('profile_photo')
            if photo_data:
                # If it's a base64 string, decode it
                if isinstance(photo_data, str) and photo_data.startswith('data:image'):
                    # Extract base64 data
                    header, encoded = photo_data.split(',', 1)
                    photo_data = base64.b64decode(encoded)
                elif isinstance(photo_data, str):
                    # Assume it's base64 without data URL prefix
                    photo_data = base64.b64decode(photo_data)
                photo_path = save_profile_photo(photo_data, mentee.user.employee_code)
                mentee.profile_photo = photo_path
                # Sync photo path to User table so it appears in user profile / sidebar
                if mentee.user_id:
                    mentee.user.profile_photo = photo_path
                    mentee.user.save(update_fields=['profile_photo'])

        # If no photo in request, allow existing photo from mentee or user (e.g. from Oracle/enrollment)
        if not mentee.profile_photo and mentee.user_id and mentee.user.profile_photo:
            mentee.profile_photo = mentee.user.profile_photo

        if not mentee.profile_photo:
            return Response({'error': 'Profile photo is required to complete your profile.'}, status=status.HTTP_400_BAD_REQUEST)
        
        mentee.status = 'PROFILE_COMPLETE'
        mentee.save()
        
        logger.info("mentee_profile_completed", mentee_id=mentee.id, has_photo=mentee.profile_photo is not None)
        
        return Response(MenteeSerializer(mentee).data)
    
    @action(detail=True, methods=['put', 'patch'])
    def update_profile(self, request, pk=None):
        """Update mentee profile (Skills, About Me, Photo)."""
        mentee = self.get_object()
        if mentee.user != request.user:
            return Response({'error': 'Not authorized'}, status=status.HTTP_403_FORBIDDEN)
        
        # Update skills
        if 'skills' in request.data:
            mentee.skills = request.data.get('skills', mentee.skills)
        
        # Update about me
        if 'about_me' in request.data:
            mentee.about_me = request.data.get('about_me', mentee.about_me)
        
        # Update LinkedIn URL (optional)
        if 'linkedin_url' in request.data:
            linkedin_url = request.data.get('linkedin_url') or ''
            mentee.linkedin_url = linkedin_url.strip() or None
        
        # Handle photo upload (base64 encoded or binary)
        if 'profile_photo' in request.data:
            photo_data = request.data.get('profile_photo')
            if photo_data:
                # If it's a base64 string, decode it
                if isinstance(photo_data, str) and photo_data.startswith('data:image'):
                    # Extract base64 data
                    header, encoded = photo_data.split(',', 1)
                    photo_data = base64.b64decode(encoded)
                elif isinstance(photo_data, str):
                    # Assume it's base64 without data URL prefix
                    photo_data = base64.b64decode(photo_data)
                photo_path = save_profile_photo(photo_data, mentee.user.employee_code)
                mentee.profile_photo = photo_path
                # Sync photo path to User table so it appears in user profile / sidebar
                if mentee.user_id:
                    mentee.user.profile_photo = photo_path
                    mentee.user.save(update_fields=['profile_photo'])

        if not mentee.profile_photo:
            return Response({'error': 'Profile photo is required. Please add or keep a profile photo.'}, status=status.HTTP_400_BAD_REQUEST)

        mentee.save()
        logger.info("mentee_profile_updated", mentee_id=mentee.id, updated_fields=list(request.data.keys()))
        
        return Response(MenteeSerializer(mentee).data)


class MentorSelectionViewSet(viewsets.ModelViewSet):
    """ViewSet for Mentor Selection by Mentees."""
    queryset = MentorSelection.objects.all()
    serializer_class = MentorSelectionSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        role = user.get_role()
        
        if role == 'HR':
            return MentorSelection.objects.all()
        elif role == 'MENTEE':
            mentee = Mentee.objects.filter(user=user).first()
            if mentee:
                return MentorSelection.objects.filter(mentee=mentee)
        elif role == 'MENTOR':
            # Mentors should see all selections where they are the selected mentor (only published mentors)
            mentor = Mentor.objects.filter(user=user, status='PUBLISHED').first()
            if mentor:
                return MentorSelection.objects.filter(mentor=mentor)
        return MentorSelection.objects.none()
    
    @action(detail=False, methods=['get'])
    def get_selected_mentors_details(self, request):
        """Get full mentor details for mentee's selected mentors, including NOMINATED ones."""
        user = request.user
        role = user.get_role()
        
        if role != 'MENTEE':
            return Response({
                'error': 'Mentee access required'
            }, status=status.HTTP_403_FORBIDDEN)
        
        mentee = Mentee.objects.filter(user=user).first()
        if not mentee:
            return Response({
                'error': 'Mentee profile not found'
            }, status=status.HTTP_404_NOT_FOUND)
        
        # Get all selections for this mentee
        selections = MentorSelection.objects.filter(mentee=mentee).select_related('mentor', 'mentor__user')
        
        # Get mentor IDs from selections
        mentor_ids = list(selections.values_list('mentor_id', flat=True))
        
        # Get full mentor details (including NOMINATED) for selected mentors
        mentors = Mentor.objects.filter(id__in=mentor_ids).select_related('user', 'program')
        
        # Serialize mentors with full details
        from .serializers import MentorSerializer
        serializer = MentorSerializer(mentors, many=True)
        
        return Response({
            'mentors': serializer.data,
            'count': len(serializer.data)
        })
    
    @action(detail=False, methods=['post'])
    def submit_selections(self, request):
        """Submit mentor selections with points."""
        user = request.user
        # Global toggle: allow HR to control when mentor selection window is open.
        # When disabled, mentees can still view published mentors but cannot submit selections.
        if not getattr(settings, 'MENTOR_SELECTION_ENABLED', False):
            # Use configurable human-readable start message from settings/env
            start_msg = getattr(settings, 'MENTOR_SELECTION_START_MESSAGE', '').strip()
            if start_msg:
                disabled_msg = (
                    'Mentor selection is currently disabled. '
                    f'{start_msg} '
                    'Please watch the dashboard for more information.'
                )
            else:
                disabled_msg = 'Mentor selection is currently disabled. Please contact HR or try again later.'

            return Response(
                {
                    'error': disabled_msg
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        # Allow submission if mentee exists and profile is complete (has skills and about_me)
        # Check both PROFILE_COMPLETE status and ENROLLED status with complete profile fields
        mentee = Mentee.objects.filter(user=user).first()
        
        if not mentee:
            return Response({'error': 'You must be enrolled as a mentee first'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Check if profile is complete (has required fields)
        if not mentee.skills or not mentee.skills.strip() or not mentee.about_me or not mentee.about_me.strip():
            return Response({'error': 'Complete your profile first. Skills and About Me are required.'}, status=status.HTTP_400_BAD_REQUEST)
        
        selections = request.data.get('selections', [])
        learning_goals = (request.data.get('learning_goals') or '').strip()
        if len(learning_goals) > LEARNING_GOALS_MAX_LENGTH:
            return Response({
                'error': f'Learning goals cannot exceed {LEARNING_GOALS_MAX_LENGTH} characters.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Filter out selections with 0 points - only count mentors with allocated points
        selections_with_points = [s for s in selections if s.get('points', 0) > 0]
        
        # Get existing FIND_MY_MENTOR selections to include in validation
        # Use select_for_update() and refresh to ensure we see the latest data
        # This is important because FIND_MY_MENTOR selections might have been created just before this call
        from django.db import transaction
        with transaction.atomic():
            # Refresh mentee to ensure we have latest data
            mentee.refresh_from_db()
            
            # Query FIND_MY_MENTOR selections - use select_related for efficiency
            existing_find_mentor_selections = list(MentorSelection.objects.filter(
                mentee=mentee, 
                source='FIND_MY_MENTOR',
                points_allocated__gt=0
            ).select_related('mentor', 'mentee'))
        
        # Calculate total selections (DIRECTORY being submitted + existing FIND_MY_MENTOR)
        directory_count = len(selections_with_points)
        find_mentor_count = len(existing_find_mentor_selections)
        total_selections_count = directory_count + find_mentor_count
        
        directory_points = sum(s.get('points', 0) for s in selections_with_points)
        find_mentor_points = sum(s.points_allocated for s in existing_find_mentor_selections)
        total_selections_points = directory_points + find_mentor_points
        
        # Log for debugging
        logger.info("submit_selections_validation",
                   mentee_id=mentee.id,
                   directory_count=directory_count,
                   find_mentor_count=find_mentor_count,
                   total_count=total_selections_count,
                   directory_points=directory_points,
                   find_mentor_points=find_mentor_points,
                   total_points=total_selections_points,
                   find_mentor_ids=[s.mentor_id for s in existing_find_mentor_selections])
        
        # Validation - check total count including FIND_MY_MENTOR selections
        # Note: Frontend has already validated using pendingSelections, so this is a secondary check
        if total_selections_count < 2:
            return Response({
                'error': f'Please allocate points to at least 2 mentors. Currently: {directory_count} from Available Mentors, {find_mentor_count} from Find Your Mentor (Total: {total_selections_count}). Please ensure all selections are saved before submitting.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        if total_selections_count > mentee.program.max_mentor_selection:
            return Response({
                'error': f'You can select a maximum of {mentee.program.max_mentor_selection} mentors'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Validate total points (including FIND_MY_MENTOR selections)
        if total_selections_points > mentee.program.token_points:
            return Response({
                'error': f'Total points cannot exceed {mentee.program.token_points}. You have allocated {total_selections_points} points.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Check max points per mentor (for DIRECTORY selections being submitted)
        for selection in selections_with_points:
            if selection.get('points', 0) > mentee.program.max_points_per_mentor:
                return Response({
                    'error': f'Cannot allocate more than {mentee.program.max_points_per_mentor} points to one mentor'
                }, status=status.HTTP_400_BAD_REQUEST)
        
        # Check hierarchy (same Business Unit + Department combination) - for DIRECTORY selections
        # Use mentor/mentee business_unit and department from mentors/mentees tables
        mentor_ids = [s.get('mentor_id') for s in selections_with_points]
        mentors = Mentor.objects.filter(id__in=mentor_ids, status='PUBLISHED')
        
        mentee_bu = (mentee.business_unit or '').strip()
        mentee_dept = (mentee.department or '').strip()
        
        for mentor in mentors:
            mentor_bu = (mentor.business_unit or '').strip()
            mentor_dept = (mentor.department or '').strip()
            if mentee_bu and mentor_bu and mentee_dept and mentor_dept and mentee_bu == mentor_bu and mentee_dept == mentor_dept:
                return Response({
                    'error': f'Cannot select mentor from same Business Unit and Department: {mentor.user.name}'
                }, status=status.HTTP_400_BAD_REQUEST)
        
        # Delete only DIRECTORY selections (preserve FIND_MY_MENTOR selections)
        # This allows FIND_MY_MENTOR selections created via nominate_mentor to be preserved
        MentorSelection.objects.filter(mentee=mentee, source='DIRECTORY').delete()
        
        # Create new DIRECTORY selections (only for mentors with points > 0)
        created_selections = []
        for selection in selections_with_points:
            # Only allow pairing with published mentors
            try:
                mentor = Mentor.objects.get(id=selection['mentor_id'], status='PUBLISHED')
            except Mentor.DoesNotExist:
                logger.warning("mentor_not_published_for_pairing",
                             mentor_id=selection['mentor_id'],
                             mentee_id=mentee.id,
                             message="Mentor is not published, skipping selection")
                continue
            
            # Create new DIRECTORY selection
            mentor_selection = MentorSelection.objects.create(
                mentee=mentee,
                mentor=mentor,
                points_allocated=selection['points'],
                learning_goals=learning_goals,
                source='DIRECTORY'
            )
            created_selections.append(mentor_selection)
        
        # Get all FIND_MY_MENTOR selections to include in the response
        existing_find_mentor_selections = MentorSelection.objects.filter(mentee=mentee, source='FIND_MY_MENTOR')
        created_selections.extend(existing_find_mentor_selections)
        
        mentee.status = 'MENTOR_SELECTED'
        mentee.learning_goals = learning_goals
        mentee.save()
        
        # Send notification to HR users about mentee submission
        try:
            hr_users = User.objects.filter(is_staff=True, is_active=True)
            NotificationHelper.notify_mentee_submits_selection(
                mentee=mentee,
                selections=created_selections,
                hr_users=hr_users
            )
        except Exception as e:
            logger.error("notification_send_failed_mentee_submission",
                        mentee_id=mentee.id,
                        error=str(e))
            # Don't fail the request if notification fails
        
        return Response({
            'message': 'Selections submitted successfully',
            'selections': MentorSelectionSerializer(created_selections, many=True).data
        })
    
    @action(detail=False, methods=['get'])
    def leaderboard(self, request):
        """Get leaderboard grouped by mentor with their mentee selections (HR only)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        # Get all active mentors first (to include mentors with 0 selections)
        from collections import defaultdict
        mentor_data = defaultdict(lambda: {
            'mentor_id': None,
            'mentor_name': None,
            'mentor_designation': None,
            'mentor_department': None,
            'mentor_business_unit': None,
            'total_points': 0,
            'mentee_count': 0,
            'selections': []
        })
        
        # Initialize all published (active) mentors in the leaderboard
        all_mentors = Mentor.objects.filter(status='PUBLISHED').select_related('user', 'program')
        for mentor in all_mentors:
            mentor_data[mentor.id]['mentor_id'] = mentor.id
            mentor_data[mentor.id]['mentor_name'] = mentor.user.name
            mentor_data[mentor.id]['mentor_designation'] = mentor.user.designation or ''
            mentor_data[mentor.id]['mentor_department'] = mentor.user.department or ''
            mentor_data[mentor.id]['mentor_business_unit'] = mentor.user.business_unit or ''
        
        # Get all mentor selections with related data - ONLY for PUBLISHED mentors
        selections = MentorSelection.objects.select_related(
            'mentee__user', 'mentor__user', 'mentor__program'
        ).filter(mentor__status='PUBLISHED').order_by('-points_allocated')
        
        # Add selections to mentor data
        for selection in selections:
            mentor = selection.mentor
            mentor_key = mentor.id
            
            # Mentor should already be in the data (since we filtered by PUBLISHED)
            # But keep this check as a safety measure
            if mentor_data[mentor_key]['mentor_id'] is None:
                mentor_data[mentor_key]['mentor_id'] = mentor.id
                mentor_data[mentor_key]['mentor_name'] = mentor.user.name
                mentor_data[mentor_key]['mentor_designation'] = mentor.user.designation or ''
                mentor_data[mentor_key]['mentor_department'] = mentor.user.department or ''
                mentor_data[mentor_key]['mentor_business_unit'] = mentor.user.business_unit or ''
            
            mentor_data[mentor_key]['total_points'] += selection.points_allocated
            mentor_data[mentor_key]['mentee_count'] += 1
            mentor_data[mentor_key]['selections'].append({
                'id': selection.id,
                'mentee_id': selection.mentee.id,
                'mentee_name': selection.mentee.user.name,
                'mentee_business_unit': selection.mentee.user.business_unit or '',
                'mentee_department': selection.mentee.user.department or '',
                'points_allocated': selection.points_allocated,
                'submitted_at': selection.submitted_at.isoformat(),
                'learning_goals': selection.learning_goals
            })
        
        # Convert to list and sort by total points descending
        leaderboard_list = list(mentor_data.values())
        leaderboard_list.sort(key=lambda x: x['total_points'], reverse=True)
        
        # Add rank
        for index, mentor_entry in enumerate(leaderboard_list):
            mentor_entry['rank'] = index + 1
            # Sort selections within each mentor by points descending
            mentor_entry['selections'].sort(key=lambda x: x['points_allocated'], reverse=True)
        
        # Add pairing info for each selection (to check if already assigned)
        # OPTIMIZATION: Pre-fetch all pairings for these mentors to avoid N+1 queries loop
        mentor_ids = [m['mentor_id'] for m in leaderboard_list]
        existing_pairings_qs = MentorMenteePairing.objects.filter(
            mentor_id__in=mentor_ids
        ).values('mentor_id', 'mentee_id', 'id')
        
        # Create lookup map: (mentor_id, mentee_id) -> pairing_id
        pairing_map = {
            (p['mentor_id'], p['mentee_id']): p['id'] 
            for p in existing_pairings_qs
        }
        
        for mentor_entry in leaderboard_list:
            for selection in mentor_entry['selections']:
                # Check lookup map instead of hitting DB
                pairing_id = pairing_map.get((mentor_entry['mentor_id'], selection['mentee_id']))
                
                if pairing_id:
                    selection['pairing_id'] = pairing_id
                    selection['is_sent'] = True
                else:
                    selection['pairing_id'] = None
                    selection['is_sent'] = False
        
        return Response({
            'success': True,
            'leaderboard': leaderboard_list,
            'total_mentors': len(leaderboard_list)
        })
    
    @action(detail=False, methods=['post'])
    def send_to_mentor(self, request):
        """HR sends a mentee to a mentor based on selection (creates pairing)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        selection_id = request.data.get('selection_id')
        if not selection_id:
            return Response({'error': 'selection_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            selection = MentorSelection.objects.select_related(
                'mentee', 'mentor', 'mentee__program', 'mentor__program'
            ).get(id=selection_id)
        except MentorSelection.DoesNotExist:
            return Response({'error': 'Selection not found'}, status=status.HTTP_404_NOT_FOUND)
        
        # Use get_or_create with transaction to prevent duplicates
        from django.db import transaction
        
        with transaction.atomic():
            # Check if pairing already exists (using select_for_update to lock)
            existing_pairing = MentorMenteePairing.objects.select_for_update().filter(
                mentor=selection.mentor,
                mentee=selection.mentee,
                program=selection.mentee.program
            ).first()
            
            if existing_pairing:
                if existing_pairing.status == 'PENDING':
                    return Response({
                        'error': 'Pairing already sent and pending mentor acceptance',
                        'pairing_id': existing_pairing.id
                    }, status=status.HTTP_400_BAD_REQUEST)
                elif existing_pairing.status == 'ACCEPTED':
                    return Response({
                        'error': 'Pairing already accepted',
                        'pairing_id': existing_pairing.id
                    }, status=status.HTTP_400_BAD_REQUEST)
                elif existing_pairing.status == 'DECLINED':
                    # Allow resending if declined - auto-accept since mentors can't accept/decline
                    existing_pairing.status = 'ACCEPTED'
                    existing_pairing.decline_reason = None
                    existing_pairing.declined_at = None
                    existing_pairing.is_manual_allocation = True
                    existing_pairing.accepted_at = timezone.now()
                    existing_pairing.save()
                    
                    # Send notification to mentor when HR resends mentee
                    try:
                        NotificationHelper.notify_hr_assigns_mentee_to_mentor(
                            mentor=selection.mentor,
                            mentee=selection.mentee,
                            pairing=existing_pairing
                        )
                    except Exception as e:
                        logger.error("notification_send_failed_send_to_mentor_resend",
                                    pairing_id=existing_pairing.id,
                                    error=str(e))
                    
                    return Response({
                        'success': True,
                        'message': 'Pairing resent to mentor',
                        'pairing': MentorMenteePairingSerializer(existing_pairing).data
                    })
            
            # Check mentor capacity
            if selection.mentor.get_remaining_capacity() <= 0:
                return Response({
                    'error': 'Mentor capacity is full'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Use get_or_create to prevent duplicates even in race conditions
            # Auto-accept since mentors don't have accept/decline functionality
            pairing, created = MentorMenteePairing.objects.get_or_create(
                mentor=selection.mentor,
                mentee=selection.mentee,
                program=selection.mentee.program,
                defaults={
                    'points_allocated': selection.points_allocated,
                    'status': 'ACCEPTED',  # Auto-accept since mentors can't accept/decline
                    'is_manual_allocation': True,
                    'accepted_at': timezone.now()
                }
            )
            
            if not created:
                # Pairing was created between our check and get_or_create
                if pairing.status == 'PENDING':
                    return Response({
                        'error': 'Pairing already sent and pending mentor acceptance',
                        'pairing_id': pairing.id
                    }, status=status.HTTP_400_BAD_REQUEST)
                elif pairing.status == 'ACCEPTED':
                    return Response({
                        'error': 'Pairing already accepted',
                        'pairing_id': pairing.id
                    }, status=status.HTTP_400_BAD_REQUEST)
                else:
                    # Update existing declined pairing - auto-accept since mentors can't accept/decline
                    pairing.status = 'ACCEPTED'
                    pairing.points_allocated = selection.points_allocated
                    pairing.decline_reason = None
                    pairing.declined_at = None
                    pairing.is_manual_allocation = True
                    pairing.accepted_at = timezone.now()
                    pairing.save()
                    
                    # Send notification to mentor when HR resends mentee
                    try:
                        NotificationHelper.notify_hr_assigns_mentee_to_mentor(
                            mentor=selection.mentor,
                            mentee=selection.mentee,
                            pairing=pairing
                        )
                    except Exception as e:
                        logger.error("notification_send_failed_send_to_mentor_resend",
                                    pairing_id=pairing.id,
                                    error=str(e))
                    
                    return Response({
                        'success': True,
                        'message': 'Pairing resent to mentor',
                        'pairing': MentorMenteePairingSerializer(pairing).data
                    })
        
        # Send notification to mentor when HR sends mentee
        try:
            NotificationHelper.notify_hr_assigns_mentee_to_mentor(
                mentor=selection.mentor,
                mentee=selection.mentee,
                pairing=pairing
            )
        except Exception as e:
            logger.error("notification_send_failed_send_to_mentor",
                        pairing_id=pairing.id,
                        error=str(e))
            # Don't fail the request if notification fails
        
        # Return success response for newly created pairing
        return Response({
            'success': True,
            'message': 'Pairing sent to mentor successfully',
            'pairing': MentorMenteePairingSerializer(pairing).data
        })
    
    @action(detail=False, methods=['post'])
    def search_employee(self, request):
        """Search employee by code or email using Oracle service (for mentees to find mentors)."""
        user = request.user
        mentee = Mentee.objects.filter(user=user).first()
        
        if not mentee:
            return Response({'error': 'You must be enrolled as a mentee'}, status=status.HTTP_400_BAD_REQUEST)
        
        employee_code = request.data.get('employee_code')
        email = request.data.get('email')
        
        if not employee_code and not email:
            return Response({'error': 'Either employee_code or email is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            oracle_result = OracleService.get_employee_profile(employee_code=employee_code, email=email)
            
            if not oracle_result:
                return Response({
                    'success': False,
                    'message': 'No response from Oracle service. Please try again or contact system administrator.'
                }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            
            if oracle_result.get('success'):
                oracle_data = oracle_result.get('data')
                
                # Check if employee is found in Oracle
                if not oracle_data:
                    return Response({
                        'success': False,
                        'message': 'Mentor not found in HR system.'
                    }, status=status.HTTP_404_NOT_FOUND)
                
                # Log raw Oracle data for debugging (especially important for email vs employee_code searches)
                logger.info("oracle_search_raw_data",
                           email=email,
                           employee_code_param=employee_code,
                           oracle_keys=list(oracle_data.keys()),
                           oracle_data_preview={k: str(v)[:100] if v else '' for k, v in list(oracle_data.items())[:20]})
                
                # Use the same mapping logic as login - map_oracle_to_user includes name, band, email
                mapped_data = OracleService.map_oracle_to_user(oracle_data)
                
                # Get band the SAME way as mentor search by email (OTP flow): from oracle_data first, then mapped_data
                # This ensures same employee returns same band whether searched by email or by employee code
                mentor_band = (
                    str(oracle_data.get('BAND') or oracle_data.get('band') or '').strip() or
                    str(oracle_data.get('GRADE') or oracle_data.get('GRADE_LEVEL') or '').strip() or
                    str(mapped_data.get('band') or '').strip()
                )
                if mentor_band and not mapped_data.get('band'):
                    mapped_data['band'] = mentor_band
                
                # When search was by employee code and band is missing, Oracle P_NUMBER report often omits BAND.
                # Re-fetch the same employee by email (exactly like "search by email") and use that profile's band.
                if not mentor_band and employee_code and not email:
                    # Search by employee code: email comes in WORK_EMAIL (do not rely on W_EMAIL)
                    fetch_email = (
                        (oracle_data.get('WORK_EMAIL') or '').strip() or
                        (oracle_data.get('W_EMAIL') or '').strip() or
                        (oracle_data.get('EMAIL') or '').strip() or
                        (oracle_data.get('OFFICIAL_EMAIL') or '').strip() or
                        (oracle_data.get('PERSONAL_EMAIL') or '').strip() or
                        (mapped_data.get('email') or '').strip()
                    )
                    if not fetch_email:
                        for k, v in oracle_data.items():
                            if v and isinstance(v, str) and ('EMAIL' in k.upper() or 'MAIL' in k.upper()):
                                fetch_email = v.strip()
                                if fetch_email:
                                    break
                    if fetch_email:
                        try:
                            # Same call as when user searches by email - gets full profile including BAND
                            email_result = OracleService.get_employee_profile(email=fetch_email.lower().strip())
                            if email_result.get('success') and email_result.get('data'):
                                email_data = email_result.get('data')
                                # Extract band exactly like email search: BAND/band first, then GRADE/GRADE_LEVEL, then any key containing BAND/GRADE
                                band_from_email = (
                                    str(email_data.get('BAND') or email_data.get('band') or '').strip() or
                                    str(email_data.get('GRADE') or email_data.get('GRADE_LEVEL') or '').strip()
                                )
                                if not band_from_email:
                                    for k, v in email_data.items():
                                        if v and isinstance(v, str) and ('BAND' in k.upper() or 'GRADE' in k.upper()):
                                            band_from_email = v.strip()
                                            if band_from_email:
                                                break
                                if band_from_email:
                                    mentor_band = band_from_email
                                    mapped_data['band'] = mentor_band
                                    logger.info("mentor_search_band_from_email_fallback",
                                               employee_code=employee_code,
                                               fetch_email=fetch_email[:50],
                                               mentor_band=mentor_band)
                        except Exception as e:
                            logger.warning("mentor_search_email_fallback_error",
                                         employee_code=employee_code,
                                         error=str(e))
                    # If still no band and no email in Oracle response, try DB: same employee may exist as User with email → re-fetch by email
                    if not mentor_band and employee_code and not email:
                        searched_ec = (
                            str(oracle_data.get('P_NUMBER') or '').strip() or
                            str(oracle_data.get('EMPLOYEE_CODE') or '').strip() or
                            str(oracle_data.get('PERSON_NUMBER') or '').strip() or
                            str(employee_code or '').strip()
                        )
                        if searched_ec:
                            existing_user = User.objects.filter(employee_code=searched_ec).first()
                            if existing_user and getattr(existing_user, 'email', None):
                                try:
                                    email_result = OracleService.get_employee_profile(email=(existing_user.email or '').strip().lower())
                                    if email_result.get('success') and email_result.get('data'):
                                        email_data = email_result.get('data')
                                        band_from_email = (
                                            str(email_data.get('BAND') or email_data.get('band') or '').strip() or
                                            str(email_data.get('GRADE') or email_data.get('GRADE_LEVEL') or '').strip()
                                        )
                                        if not band_from_email:
                                            for k, v in email_data.items():
                                                if v and isinstance(v, str) and ('BAND' in k.upper() or 'GRADE' in k.upper()):
                                                    band_from_email = v.strip()
                                                    if band_from_email:
                                                        break
                                        if band_from_email:
                                            mentor_band = band_from_email
                                            mapped_data['band'] = mentor_band
                                            logger.info("mentor_search_band_from_db_user_email",
                                                       employee_code=searched_ec,
                                                       mentor_band=mentor_band)
                                except Exception as e:
                                    logger.warning("mentor_search_db_email_fallback_error",
                                                 employee_code=searched_ec,
                                                 error=str(e))
                
                # Run eligibility check early so both email and employee_code search return same message when ineligible
                allowed_grades = list(mentee.program.mentor_grades or [])
                # When program has allowed grades: require band and check eligibility (never show "Available" without band)
                if allowed_grades:
                    if not mentor_band:
                        logger.warning("mentor_search_band_missing_for_eligibility",
                                     mentee_id=mentee.id,
                                     employee_code=employee_code,
                                     email=email,
                                     oracle_keys=list(oracle_data.keys()))
                        return Response({
                            'success': False,
                            'message': 'Employee found but we could not determine eligibility (band/grade information not available from HR system).'
                        }, status=status.HTTP_400_BAD_REQUEST)
                    import re
                    def _norm_band(b):
                        s = str(b).strip().upper()
                        m = re.match(r'^M-?(\d+)$', s, re.I)
                        return f'M-{m.group(1)}' if m else s
                    normalized_band = _norm_band(mentor_band)
                    normalized_allowed = [_norm_band(g) for g in allowed_grades]
                    if normalized_band not in normalized_allowed:
                        logger.warning("mentor_search_ineligible_band",
                                     mentee_id=mentee.id,
                                     mentor_band=mentor_band,
                                     allowed_grades=allowed_grades)
                        return Response({
                            'success': False,
                            'message': f'Employee found but not eligible as a mentor. Band "{mentor_band}" is not in the allowed list for this program.'
                        }, status=status.HTTP_400_BAD_REQUEST)
                
                # Validate that Oracle returned valid employee data (use fallbacks for employee_code search)
                employee_name = (
                    (oracle_data.get('EMPLOYEE_NAME') or oracle_data.get('NAME') or
                     oracle_data.get('FULL_NAME') or oracle_data.get('PERSON_NAME') or '')
                )
                if isinstance(employee_name, str):
                    employee_name = employee_name.strip()
                else:
                    employee_name = str(employee_name or '').strip()
                employee_id = (
                    (oracle_data.get('EMPLOYEE_ID') or oracle_data.get('P_NUMBER') or
                     oracle_data.get('EMPLOYEE_CODE') or oracle_data.get('PERSON_NUMBER') or '')
                )
                if isinstance(employee_id, str):
                    employee_id = employee_id.strip()
                else:
                    employee_id = str(employee_id or '').strip()
                
                if not employee_name and not employee_id:
                    logger.warning("oracle_employee_no_valid_data",
                                 employee_code=employee_code,
                                 email=email,
                                 oracle_keys=list(oracle_data.keys()),
                                 message="Oracle returned data but name/id missing after fallbacks")
                    return Response({
                        'success': False,
                        'message': 'Mentor not found in HR system.'
                    }, status=status.HTTP_404_NOT_FOUND)
                
                # Extract employee_code from oracle_data with fallback logic
                # CRITICAL: When searching by W_EMAIL, P_NUMBER is blank, so use EMPLOYEE_CODE
                # This matches the requirement: "find by W_EMAIL method return P_Number as blank so as decided we will use EMPLOYEE_CODE"
                p_number = str(oracle_data.get('P_NUMBER') or '').strip()
                employee_code_val = str(oracle_data.get('EMPLOYEE_CODE') or '').strip()
                
                # Use EMPLOYEE_CODE if P_NUMBER is blank (which happens when searching by email)
                if p_number:
                    searched_employee_code = p_number
                elif employee_code_val:
                    searched_employee_code = employee_code_val
                else:
                    # Fallback to PERSON_NUMBER if available
                    person_number = str(oracle_data.get('PERSON_NUMBER') or '').strip()
                    searched_employee_code = person_number or ''
                
                # Validate that we have at least employee_code or email (same validation as login)
                if not searched_employee_code and not oracle_data.get('W_EMAIL'):
                    logger.error("oracle_search_missing_employee_code_and_email",
                               employee_code_param=employee_code,
                               email_param=email,
                               oracle_keys=list(oracle_data.keys()),
                               oracle_data_preview={k: str(v)[:50] for k, v in list(oracle_data.items())[:10]})
                    return Response({
                        'success': False,
                        'message': 'Mentor not found in HR system.'
                    }, status=status.HTTP_404_NOT_FOUND)
                
                # Validation 1: Check if searching for self (self-employee)
                if searched_employee_code and user.employee_code and searched_employee_code == user.employee_code:
                    logger.warning("mentor_search_self_employee",
                                 mentee_id=mentee.id,
                                 mentee_employee_code=user.employee_code,
                                 searched_employee_code=searched_employee_code)
                    return Response({
                        'success': False,
                        'message': 'You cannot select yourself as a mentor'
                    }, status=status.HTTP_400_BAD_REQUEST)
                
                # Validation 2: Check if employee is already a published mentor (available in listing)
                try:
                    # Find user by employee_code
                    mentor_user = User.objects.filter(employee_code=searched_employee_code).first()
                    if mentor_user:
                        # Check if this user is a published mentor in the program
                        published_mentor = Mentor.objects.filter(
                            user=mentor_user, 
                            program=mentee.program,
                            status='PUBLISHED'
                        ).first()
                        if published_mentor:
                            logger.warning("mentor_search_already_published",
                                         mentee_id=mentee.id,
                                         mentor_id=published_mentor.id,
                                         mentor_user_id=mentor_user.id,
                                         mentor_name=mentor_user.name)
                            return Response({
                                'success': False,
                                'message': 'This mentor is already available in the Available Mentors listing. Please select from there.'
                            }, status=status.HTTP_400_BAD_REQUEST)
                        
                        # Check if this user is a mentor in the program (but not published yet)
                        existing_mentor = Mentor.objects.filter(user=mentor_user, program=mentee.program).first()
                        if existing_mentor:
                            # Check if this mentee has already selected this mentor
                            existing_selection = MentorSelection.objects.filter(
                                mentee=mentee,
                                mentor=existing_mentor
                            ).first()
                            if existing_selection:
                                logger.warning("mentor_search_already_selected",
                                             mentee_id=mentee.id,
                                             mentor_id=existing_mentor.id,
                                             mentor_user_id=mentor_user.id)
                                return Response({
                                    'success': False,
                                    'message': 'You have already selected this mentor'
                                }, status=status.HTTP_400_BAD_REQUEST)
                except Exception as e:
                    logger.warning("mentor_search_existing_mentor_check_error",
                                 error=str(e),
                                 searched_employee_code=searched_employee_code)
                    # Continue with search even if check fails
                
                # Log mapped data for debugging
                logger.info("oracle_search_mapped_data",
                           email=email,
                           employee_code_param=employee_code,
                           searched_employee_code=searched_employee_code,
                           mapped_keys=list(mapped_data.keys()),
                           mapped_name=mapped_data.get('name', ''),
                           mapped_email=mapped_data.get('email', ''),
                           mapped_designation=mapped_data.get('designation', ''),
                           mapped_business_unit=mapped_data.get('business_unit', ''),
                           mapped_department=mapped_data.get('department', ''),
                           mapped_band=mapped_data.get('band', ''))

                # Eligibility check (band in mentor_grades) is done earlier so email and employee_code return same message
                # Use mapped_data which already has all fields properly mapped (same as login)
                # map_oracle_to_user includes: name, email, designation, business_unit, department, etc.
                
                # Return comprehensive employee information (all fields from Oracle)
                # This ensures mentees can see all available mentor information
                # Use mapped_data which includes all fields from map_oracle_to_user
                employee_response = mapped_data.copy()
                
                # Ensure employee_code is set correctly (using EMPLOYEE_CODE when P_NUMBER is blank)
                employee_response['employee_code'] = searched_employee_code
                
                # Remove binary fields that can't be JSON-encoded
                if 'profile_photo' in employee_response:
                    del employee_response['profile_photo']
                
                return Response({
                    'success': True,
                    'employee': employee_response
                })
            else:
                # Oracle service returned failure - employee not found in Oracle/HR system
                error_message = oracle_result.get('message', 'Mentor not found in HR system.')
                return Response({
                    'success': False,
                    'message': 'Mentor not found in HR system.' if ('not found' in error_message.lower() or '404' in str(oracle_result.get('status_code', ''))) else error_message
                }, status=status.HTTP_404_NOT_FOUND)
                
        except Exception as e:
            logger.error("search_employee_for_mentee_error", 
                        error=str(e), 
                        traceback=traceback.format_exc(),
                        employee_code=employee_code,
                        email=email,
                        user_id=user.id)
            return Response({
                'success': False,
                'message': f'An error occurred while searching for employee: {str(e)}'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    
    @action(detail=False, methods=['post'])
    def nominate_mentor(self, request):
        """
        Find My Mentor:
        - Mentee nominates a mentor by searching (employee code/email -> employee_code used here)
        - Only ONE nomination allowed via this flow
        - If mentor is already PUBLISHED, auto-assign the mentee
        - If mentor is not published, create/ensure Mentor exists with status NOMINATED and create a request for HR
        """
        user = request.user
        mentee = Mentee.objects.filter(user=user).first()
        
        if not mentee:
            return Response({'error': 'You must be enrolled as a mentee first'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Check if profile is complete (has required fields)
        if not mentee.skills or not mentee.skills.strip() or not mentee.about_me or not mentee.about_me.strip():
            return Response({'error': 'Complete your profile first. Skills and About Me are required.'}, status=status.HTTP_400_BAD_REQUEST)

        # Only one selection allowed through Find My Mentor
        if MentorSelection.objects.filter(mentee=mentee, source='FIND_MY_MENTOR').exists():
            return Response({
                'error': 'Only one mentor selection is allowed through Find My Mentor.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        employee_code = request.data.get('employee_code')
        points = request.data.get('points', 0)
        learning_goals = (request.data.get('learning_goals') or '').strip()
        if len(learning_goals) > LEARNING_GOALS_MAX_LENGTH:
            return Response({
                'error': f'Learning goals cannot exceed {LEARNING_GOALS_MAX_LENGTH} characters.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        if not employee_code:
            return Response({'error': 'employee_code is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        if points < 10:
            return Response({'error': 'Points must be at least 10'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Check if employee exists in Oracle (search by employee_code)
        try:
            oracle_result = OracleService.get_employee_profile(employee_code=employee_code)
            
            if not oracle_result.get('success') or not oracle_result.get('data'):
                return Response({
                    'error': 'Employee not found in HR system. Please verify the employee code.'
                }, status=status.HTTP_404_NOT_FOUND)
            
            oracle_data = oracle_result.get('data')
            mapped_user_data = OracleService.map_oracle_to_user(oracle_data)
            
            # Validate Mentor Band eligibility
            # NOTE: This validation is ONLY for mentor search/selection by mentees.
            # mentor_grades is NOT used for role assignment - MENTOR role is only assigned
            # when a mentor is published by HR or approved via "Find My Mentor" request.
            mentor_band = str(mapped_user_data.get('band') or '').strip()
            allowed_grades = mentee.program.mentor_grades or []
            
            if allowed_grades and mentor_band not in allowed_grades:
                return Response({
                    'error': f'Employee found but not eligible as a mentor. Band "{mentor_band}" is not in the allowed list for this program.'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Extract employee_code from oracle_data with fallback logic
            # Use P_NUMBER if available and not blank, otherwise use EMPLOYEE_CODE
            p_number = str(oracle_data.get('P_NUMBER') or '').strip()
            employee_code_val = str(oracle_data.get('EMPLOYEE_CODE') or '').strip()
            oracle_employee_code = p_number or employee_code_val or ''
            
            if not oracle_employee_code:
                return Response({
                    'error': 'Employee code not found in HR System'
                }, status=status.HTTP_400_BAD_REQUEST)

            # Prevent selecting self
            if str(oracle_employee_code).strip() == str(user.employee_code).strip():
                return Response({
                    'error': 'You cannot nominate yourself as a mentor.'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Ensure User exists in our system (auto-create for nomination flow)
            mentor_user = User.objects.filter(employee_code=oracle_employee_code).first()
            if not mentor_user:
                # Need at least an email to create user record
                email_val = (mapped_user_data.get('email') or '').strip()
                name_val = (mapped_user_data.get('name') or '').strip() or f'Employee {oracle_employee_code}'
                alias_val = (mapped_user_data.get('alias') or '').strip()
                if not alias_val:
                    if email_val and '@' in email_val:
                        alias_val = email_val.split('@')[0].strip()
                    else:
                        alias_val = str(oracle_employee_code).strip()

                # Resolve uniqueness for alias
                alias_val = alias_val[:100]
                if User.objects.filter(alias=alias_val).exists():
                    alias_val = f"{alias_val[:80]}_{oracle_employee_code}"[:100]

                # Resolve uniqueness for email
                if not email_val:
                    return Response({
                        'error': 'Oracle did not return an email address for this employee. Please contact HR to add the mentor.'
                    }, status=status.HTTP_400_BAD_REQUEST)
                email_conflict = User.objects.filter(email=email_val).exclude(employee_code=oracle_employee_code).exists()
                if email_conflict:
                    return Response({
                        'error': f"Email '{email_val}' is already used by another user in LMS. Please contact HR to resolve duplicate email mapping."
                    }, status=status.HTTP_400_BAD_REQUEST)

                mentor_user = User(
                    employee_code=oracle_employee_code,
                    email=email_val,
                    name=name_val,
                    alias=alias_val,
                    auth_type='AD',
                    is_active=True,
                    created_by=user,
                    employee_id=mapped_user_data.get('employee_id') or None,
                    designation=mapped_user_data.get('designation') or None,
                    business_unit=mapped_user_data.get('business_unit') or None,
                    department=mapped_user_data.get('department') or None,
                    location=mapped_user_data.get('location') or None,
                    band=mapped_user_data.get('band') or None,
                    essar_experience=mapped_user_data.get('essar_experience') or None,
                    qualifications=mapped_user_data.get('qualifications') or None,
                    reporting_manager_name=mapped_user_data.get('reporting_manager_name') or None,
                    reporting_manager_ecode=mapped_user_data.get('reporting_manager_ecode') or None,
                )
                mentor_user.set_unusable_password()
                mentor_user.save()
            
            # Ensure Mentor exists for current program; if not, create as NOMINATED (employee request)
            mentor = Mentor.objects.filter(user=mentor_user, program=mentee.program).first()
            if not mentor:
                mentor = Mentor.objects.create(
                    user=mentor_user,
                    program=mentee.program,
                    status='NOMINATED',
                    created_by=user,  # requested by mentee/employee
                    employee_id=mapped_user_data.get('employee_id') or None,
                    designation=mapped_user_data.get('designation') or None,
                    business_unit=mapped_user_data.get('business_unit') or None,
                    department=mapped_user_data.get('department') or None,
                    location=mapped_user_data.get('location') or None,
                    band=mapped_user_data.get('band') or None,
                    essar_experience=mapped_user_data.get('essar_experience') or None,
                    qualifications=mapped_user_data.get('qualifications') or None,
                    reporting_manager_name=mapped_user_data.get('reporting_manager_name') or None,
                    reporting_manager_ecode=mapped_user_data.get('reporting_manager_ecode') or None,
                )
                # Keep deprecated flags consistent
                mentor.is_published = False
                mentor.is_live = False
                mentor.is_active = True
                mentor.save()
            
            # Get existing selections (both HR nominated and person nominated)
            existing_selections = MentorSelection.objects.filter(mentee=mentee)
            existing_selections_with_points = existing_selections.filter(points_allocated__gt=0)
            
            # Check if already selected
            if existing_selections.filter(mentor=mentor).exists():
                return Response({
                    'error': 'You have already selected this mentor'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Check max mentor selection (including HR nominated and person nominated)
            if existing_selections_with_points.count() >= mentee.program.max_mentor_selection:
                return Response({
                    'error': f'You can select a maximum of {mentee.program.max_mentor_selection} mentors. Please remove a mentor first.'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Check total points
            current_total = sum(s.points_allocated for s in existing_selections_with_points)
            if current_total + points > mentee.program.token_points:
                remaining = mentee.program.token_points - current_total
                return Response({
                    'error': f'Total points cannot exceed {mentee.program.token_points}. You have {current_total} points allocated. You can allocate up to {remaining} more points.'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Check max points per mentor
            if points > mentee.program.max_points_per_mentor:
                return Response({
                    'error': f'Cannot allocate more than {mentee.program.max_points_per_mentor} points to one mentor'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            # Check hierarchy (same Business Unit + Department combination)
            # Use mentor/mentee business_unit and department from mentors/mentees tables
            mentee_bu = (mentee.business_unit or '').strip()
            mentee_dept = (mentee.department or '').strip()
            mentor_bu = (mentor.business_unit or '').strip()
            mentor_dept = (mentor.department or '').strip()
            if mentee_bu and mentor_bu and mentee_dept and mentor_dept and mentee_bu == mentor_bu and mentee_dept == mentor_dept:
                return Response({
                    'error': f'Cannot select mentor from same Business Unit and Department: {mentor.user.name}'
                }, status=status.HTTP_400_BAD_REQUEST)
            
            logger.info("mentor_nominated_by_mentee",
                        mentee_id=mentee.id,
                        mentor_id=mentor.id,
                        points=points,
                        employee_code=employee_code,
                        mentor_status=mentor.status)

            # If mentor is already published, auto-assign immediately (do NOT leave orphan selection on failure)
            if mentor.status == 'PUBLISHED':
                from django.db import transaction
                with transaction.atomic():
                    existing_pairing = MentorMenteePairing.objects.select_for_update().filter(
                        mentor=mentor,
                        mentee=mentee,
                        program=mentee.program
                    ).first()

                    # Capacity check only if we need to create a new pairing
                    if not existing_pairing:
                        if mentor.get_remaining_capacity() <= 0 and not mentee.program.allow_extra_mentee_pairings:
                            return Response({
                                'error': 'Mentor capacity is full. Please choose another mentor or contact HR.'
                            }, status=status.HTTP_400_BAD_REQUEST)

                    # Create Find My Mentor selection
                    mentor_selection = MentorSelection.objects.create(
                        mentee=mentee,
                        mentor=mentor,
                        points_allocated=points,
                        learning_goals=learning_goals or mentee.learning_goals or '',
                        source='FIND_MY_MENTOR'
                    )

                    # Create/Update pairing (visible to mentee)
                    if not existing_pairing:
                        pairing = MentorMenteePairing.objects.create(
                            mentor=mentor,
                            mentee=mentee,
                            program=mentee.program,
                            points_allocated=points,
                            status='ACCEPTED',
                            is_manual_allocation=False,
                            is_published=True,
                            accepted_at=timezone.now(),
                            published_at=timezone.now()
                        )
                    else:
                        existing_pairing.status = 'ACCEPTED'
                        existing_pairing.points_allocated = points
                        existing_pairing.is_published = True
                        existing_pairing.accepted_at = existing_pairing.accepted_at or timezone.now()
                        existing_pairing.published_at = existing_pairing.published_at or timezone.now()
                        existing_pairing.save()
                        pairing = existing_pairing

                    mentee.status = 'PAIRED'
                    if learning_goals:
                        mentee.learning_goals = learning_goals
                    mentee.save()

                return Response({
                    'success': True,
                    'message': 'Mentor assigned successfully.',
                    'selection': MentorSelectionSerializer(mentor_selection).data,
                    'pairing': MentorMenteePairingSerializer(pairing).data
                })

            # Otherwise it's a nomination request awaiting HR approval
            mentor_selection = MentorSelection.objects.create(
                mentee=mentee,
                mentor=mentor,
                points_allocated=points,
                learning_goals=learning_goals or mentee.learning_goals or '',
                source='FIND_MY_MENTOR'
            )

            if mentee.status == 'PROFILE_COMPLETE':
                mentee.status = 'MENTOR_SELECTED'
                if learning_goals:
                    mentee.learning_goals = learning_goals
                mentee.save()

            return Response({
                'success': True,
                'message': 'Mentor request submitted to HR for approval.',
                'selection': MentorSelectionSerializer(mentor_selection).data
            })
            
        except Exception as e:
            logger.error("nominate_mentor_error",
                        error=str(e),
                        traceback=traceback.format_exc(),
                        employee_code=employee_code,
                        user_id=user.id)
            return Response({
                'error': f'An error occurred while nominating mentor: {str(e)}'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=False, methods=['get'])
    def pending_nominations(self, request):
        """HR: list mentee-submitted Find My Mentor requests waiting for approval."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)

        # Get pending nominations (not rejected)
        # Use try-except to handle case where rejected_at field doesn't exist yet (before migration)
        try:
            qs = MentorSelection.objects.filter(
                source='FIND_MY_MENTOR',
                mentor__status='NOMINATED',
                mentor__created_by__is_staff=False,  # requested by employees, not HR
                rejected_at__isnull=True,  # Not rejected
            ).select_related(
                'mentee__user', 'mentor__user', 'mentor__program', 'mentee__program'
            ).order_by('-submitted_at')
        except FieldError as e:
            # Fallback if rejected_at field doesn't exist yet (before migration)
            logger.warning("pending_nominations_field_missing", error=str(e))
            qs = MentorSelection.objects.filter(
                source='FIND_MY_MENTOR',
                mentor__status='NOMINATED',
                mentor__created_by__is_staff=False,  # requested by employees, not HR
            ).select_related(
                'mentee__user', 'mentor__user', 'mentor__program', 'mentee__program'
            ).order_by('-submitted_at')

        return Response({
            'success': True,
            'requests': MentorNominationRequestSerializer(qs, many=True).data,
            'count': qs.count()
        })
    
    @action(detail=False, methods=['get'])
    def rejected_nominations(self, request):
        """HR: list rejected Find My Mentor requests."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)

        # Get rejected nominations
        # First check if rejected_at field exists in database by trying a simple query
        from django.db import connection
        field_exists = False
        try:
            # Try to check if field exists by querying the database schema
            with connection.cursor() as cursor:
                cursor.execute("""
                    SELECT COUNT(*) 
                    FROM INFORMATION_SCHEMA.COLUMNS 
                    WHERE TABLE_NAME = 'mentor_selections' 
                    AND COLUMN_NAME = 'rejected_at'
                """)
                field_exists = cursor.fetchone()[0] > 0
        except Exception as schema_check_error:
            logger.warning("rejected_nominations_schema_check_failed", 
                          error=str(schema_check_error))
            # Try the query anyway - might work if using a different database backend
        
        if not field_exists:
            logger.warning("rejected_nominations_field_missing", 
                          user_id=user.id,
                          message="rejected_at field does not exist in database - migration may not have been run")
            return Response({
                'success': True,
                'requests': [],
                'count': 0,
                'message': 'Rejection tracking fields not found in database. Please run migration to add rejected_at, rejection_reason, and rejected_by_id fields.'
            })
        
        # Field exists, proceed with query
        try:
            qs = MentorSelection.objects.filter(
                source='FIND_MY_MENTOR',
                rejected_at__isnull=False,  # Rejected
            ).select_related(
                'mentee__user', 'mentor__user', 'mentor__program', 'mentee__program', 'rejected_by'
            ).order_by('-rejected_at')
            
            count = qs.count()
            logger.info("rejected_nominations_query", 
                       count=count,
                       user_id=user.id)
        except FieldError as e:
            # Fallback if rejected_at field doesn't exist yet - return empty queryset
            logger.warning("rejected_nominations_field_error", 
                          error=str(e),
                          user_id=user.id,
                          message="FieldError occurred - rejected_at field may not exist")
            return Response({
                'success': True,
                'requests': [],
                'count': 0,
                'message': 'Error querying rejected requests. Please ensure database migration has been run.'
            })
        except Exception as e:
            # Log any other errors
            logger.error("rejected_nominations_error",
                        error=str(e),
                        traceback=traceback.format_exc(),
                        user_id=user.id)
            return Response({
                'success': False,
                'error': f'Error loading rejected nominations: {str(e)}',
                'requests': [],
                'count': 0
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

        return Response({
            'success': True,
            'requests': MentorNominationRequestSerializer(qs, many=True).data,
            'count': qs.count()
        })

    @action(detail=False, methods=['post'])
    def approve_nomination(self, request):
        """HR: approve a Find My Mentor nomination (publish mentor + auto-assign requester)."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)

        selection_id = request.data.get('selection_id')
        if not selection_id:
            return Response({'error': 'selection_id is required'}, status=status.HTTP_400_BAD_REQUEST)

        from django.db import transaction
        with transaction.atomic():
            try:
                selection = MentorSelection.objects.select_for_update().select_related(
                    'mentee', 'mentee__user', 'mentee__program',
                    'mentor', 'mentor__user', 'mentor__program',
                ).get(id=selection_id)
            except MentorSelection.DoesNotExist:
                return Response({'error': 'Selection not found'}, status=status.HTTP_404_NOT_FOUND)

            if selection.source != 'FIND_MY_MENTOR':
                return Response({'error': 'This selection is not a Find My Mentor request'}, status=status.HTTP_400_BAD_REQUEST)

            mentor = selection.mentor
            mentee = selection.mentee

            if mentor.program_id != mentee.program_id:
                return Response({'error': 'Mentor and mentee are not in the same program'}, status=status.HTTP_400_BAD_REQUEST)

            if mentor.status != 'NOMINATED':
                return Response({'error': 'Mentor is not in NOMINATED status'}, status=status.HTTP_400_BAD_REQUEST)

            # Check if mentee already has any pairing assigned (published or unpublished, accepted or pending)
            existing_pairing = MentorMenteePairing.objects.filter(
                mentee=mentee,
                status__in=['ACCEPTED', 'PENDING']
            ).first()
            
            if existing_pairing:
                pairing_status = 'published' if existing_pairing.is_published else 'unpublished'
                pairing_state = existing_pairing.status.lower()
                return Response({
                    'error': 'Mentee already has an assigned mentor',
                    'message': f'Mentee {mentee.user.name} already has a {pairing_state} ({pairing_status}) pairing with mentor {existing_pairing.mentor.user.name}. Cannot approve this request.',
                    'existing_pairing_id': existing_pairing.id,
                    'existing_mentor_name': existing_pairing.mentor.user.name,
                    'pairing_status': existing_pairing.status,
                    'is_published': existing_pairing.is_published
                }, status=status.HTTP_400_BAD_REQUEST)

            # Validate mentor profile is complete before approving (same as publish)
            validation_errors = []
            if not mentor.user.designation or not mentor.user.designation.strip():
                validation_errors.append('Designation is required')
            if not mentor.user.department or not mentor.user.department.strip():
                validation_errors.append('Department is required')
            if not mentor.user.business_unit or not mentor.user.business_unit.strip():
                validation_errors.append('Business Unit is required')
            if not mentor.skills or not mentor.skills.strip():
                validation_errors.append('About Mentor is required')
            has_photo = bool(mentor.profile_photo) or bool(getattr(mentor.user, 'profile_photo', None))
            if not has_photo:
                validation_errors.append('Profile Photo is required')
            if validation_errors:
                return Response({
                    'success': False,
                    'error': 'Mentor profile is incomplete. Cannot approve and assign.',
                    'validation_errors': validation_errors,
                    'message': 'Please complete the mentor profile (basic details, About Mentor, and Profile Photo) before approving. Use "Edit" to update the mentor profile.'
                }, status=status.HTTP_400_BAD_REQUEST)

            # Publish mentor
            mentor.status = 'PUBLISHED'
            mentor.is_published = True
            mentor.is_live = True
            mentor.is_active = True
            mentor.save()

            # Create/Update pairing (auto-accept; make visible to mentee)
            if mentor.get_remaining_capacity() <= 0 and not mentee.program.allow_extra_mentee_pairings:
                return Response({'error': 'Mentor capacity is full'}, status=status.HTTP_400_BAD_REQUEST)

            pairing, created = MentorMenteePairing.objects.get_or_create(
                mentor=mentor,
                mentee=mentee,
                program=mentee.program,
                defaults={
                    'points_allocated': selection.points_allocated,
                    'status': 'ACCEPTED',
                    'is_manual_allocation': True,
                    'is_published': True,
                    'accepted_at': timezone.now(),
                    'published_at': timezone.now(),
                }
            )
            if not created:
                pairing.status = 'ACCEPTED'
                pairing.points_allocated = selection.points_allocated
                pairing.is_manual_allocation = True
                pairing.is_published = True
                pairing.accepted_at = pairing.accepted_at or timezone.now()
                pairing.published_at = pairing.published_at or timezone.now()
                pairing.save()

            mentee.status = 'PAIRED'
            mentee.save()

        return Response({
            'success': True,
            'message': 'Mentor request approved and mentee assigned.',
            'mentor_id': mentor.id,
            'pairing': MentorMenteePairingSerializer(pairing).data,
            'request': MentorNominationRequestSerializer(selection).data
        })
    
    @action(detail=False, methods=['post'])
    def reject_nomination(self, request):
        """HR: reject a Find My Mentor nomination with reason."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)

        selection_id = request.data.get('selection_id')
        rejection_reason = request.data.get('rejection_reason', '').strip()
        
        if not selection_id:
            return Response({'error': 'selection_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        if not rejection_reason:
            return Response({'error': 'rejection_reason is required'}, status=status.HTTP_400_BAD_REQUEST)

        from django.db import transaction
        with transaction.atomic():
            try:
                selection = MentorSelection.objects.select_related(
                    'mentee', 'mentee__user', 'mentor', 'mentor__user'
                ).get(id=selection_id)
            except MentorSelection.DoesNotExist:
                return Response({'error': 'Selection not found'}, status=status.HTTP_404_NOT_FOUND)

            if selection.source != 'FIND_MY_MENTOR':
                return Response({'error': 'This selection is not a Find My Mentor request'}, status=status.HTTP_400_BAD_REQUEST)

            mentor = selection.mentor
            mentee = selection.mentee
            
            # Mark the selection as rejected instead of deleting it
            mentor_name = mentor.user.name
            mentee_name = mentee.user.name
            
            # Check if fields exist (for backward compatibility before migration)
            if hasattr(selection, 'rejected_at'):
                selection.rejected_at = timezone.now()
                selection.rejection_reason = rejection_reason
                if hasattr(selection, 'rejected_by'):
                    selection.rejected_by = user
                selection.save()
            else:
                # Fallback: delete if fields don't exist yet (before migration)
                logger.warning("reject_nomination_fields_missing", selection_id=selection_id)
                selection.delete()
            
            # If mentor was only nominated for this request and has no other selections, 
            # we could optionally delete the mentor, but for now we'll keep it
            # (HR might want to publish it later for other mentees)
            
            logger.info("nomination_rejected",
                      selection_id=selection_id,
                      mentor_id=mentor.id,
                      mentee_id=mentee.id,
                      rejection_reason=rejection_reason,
                      hr_user_id=user.id)

        return Response({
            'success': True,
            'message': f'Mentor request rejected. Mentee {mentee_name} will not be assigned to {mentor_name}.',
            'rejection_reason': rejection_reason
        })
    
    @action(detail=False, methods=['post'])
    def select_mentor(self, request):
        """Select an existing published mentor (from Available Mentors) without Oracle lookup."""
        user = request.user
        mentee = Mentee.objects.filter(user=user, status__in=['PROFILE_COMPLETE', 'MENTOR_SELECTED']).first()
        
        if not mentee:
            return Response({'error': 'Complete your profile first'}, status=status.HTTP_400_BAD_REQUEST)
        
        mentor_id = request.data.get('mentor_id')
        points = request.data.get('points', 0)
        learning_goals = (request.data.get('learning_goals') or '').strip()
        if len(learning_goals) > LEARNING_GOALS_MAX_LENGTH:
            return Response({
                'error': f'Learning goals cannot exceed {LEARNING_GOALS_MAX_LENGTH} characters.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        if not mentor_id:
            return Response({'error': 'mentor_id is required'}, status=status.HTTP_400_BAD_REQUEST)
        
        if points < 10:
            return Response({'error': 'Points must be at least 10'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Get mentor directly (no Oracle lookup needed)
        try:
            mentor = Mentor.objects.get(id=mentor_id, program=mentee.program, status='PUBLISHED')
        except Mentor.DoesNotExist:
            return Response({
                'error': 'Mentor not found or not published'
            }, status=status.HTTP_404_NOT_FOUND)
        
        # Get existing selections (both HR nominated and person nominated)
        existing_selections = MentorSelection.objects.filter(mentee=mentee)
        existing_selections_with_points = existing_selections.filter(points_allocated__gt=0)
        
        # Check if already selected
        existing_selection = existing_selections.filter(mentor=mentor).first()
        if existing_selection:
            # Update existing selection
            existing_selection.points_allocated = points
            existing_selection.learning_goals = learning_goals
            existing_selection.save()
            
            logger.info("mentor_selection_updated",
                       mentee_id=mentee.id,
                       mentor_id=mentor.id,
                       points=points)
            
            return Response({
                'success': True,
                'message': 'Mentor selection updated successfully',
                'selection': MentorSelectionSerializer(existing_selection).data
            })
        
        # Check max mentor selection (including HR nominated and person nominated)
        if existing_selections_with_points.count() >= mentee.program.max_mentor_selection:
            return Response({
                'error': f'You can select a maximum of {mentee.program.max_mentor_selection} mentors. Please remove a mentor first.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Check total points
        current_total = sum(s.points_allocated for s in existing_selections_with_points)
        if current_total + points > mentee.program.token_points:
            remaining = mentee.program.token_points - current_total
            return Response({
                'error': f'Total points cannot exceed {mentee.program.token_points}. You have {current_total} points allocated. You can allocate up to {remaining} more points.'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Check max points per mentor
        if points > mentee.program.max_points_per_mentor:
            return Response({
                'error': f'Cannot allocate more than {mentee.program.max_points_per_mentor} points to one mentor'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Check hierarchy (same Business Unit + Department combination)
        # Use mentee/mentor business_unit and department from mentees/mentors tables
        mentee_bu = (mentee.business_unit or '').strip()
        mentee_dept = (mentee.department or '').strip()
        mentor_bu = (mentor.business_unit or mentor.user.business_unit or '').strip()
        mentor_dept = (mentor.department or mentor.user.department or '').strip()
        if mentee_bu and mentor_bu and mentee_dept and mentor_dept and mentee_bu == mentor_bu and mentee_dept == mentor_dept:
            return Response({
                'error': f'Cannot select mentor from same Business Unit and Department: {mentor.user.name}'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            # Create mentor selection
            mentor_selection = MentorSelection.objects.create(
                mentee=mentee,
                mentor=mentor,
                points_allocated=points,
                learning_goals=learning_goals
            )
            
            logger.info("mentor_selected",
                       mentee_id=mentee.id,
                       mentor_id=mentor.id,
                       points=points)
            
            return Response({
                'success': True,
                'message': 'Mentor selected successfully',
                'selection': MentorSelectionSerializer(mentor_selection).data
            })
        except Exception as e:
            logger.error("select_mentor_error",
                        error=str(e),
                        traceback=traceback.format_exc(),
                        mentor_id=mentor_id,
                        user_id=user.id)
            return Response({
                'error': f'An error occurred while selecting mentor: {str(e)}'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
    
    @action(detail=False, methods=['get'])
    def get_selection_summary(self, request):
        """Get summary of mentor selections including HR nominated and person nominated."""
        user = request.user
        mentee = Mentee.objects.filter(user=user).first()
        
        if not mentee:
            return Response({'error': 'You must be enrolled as a mentee'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Get all selections with points > 0
        selections = MentorSelection.objects.filter(mentee=mentee, points_allocated__gt=0)
        total_points = sum(s.points_allocated for s in selections)
        total_mentors = selections.count()
        
        return Response({
            'total_mentors': total_mentors,
            'max_mentors': mentee.program.max_mentor_selection,
            'total_points': total_points,
            'max_points': mentee.program.token_points,
            'remaining_points': mentee.program.token_points - total_points,
            'remaining_mentor_slots': mentee.program.max_mentor_selection - total_mentors,
            'selections': MentorSelectionSerializer(selections, many=True).data
        })


class MentorMenteePairingViewSet(viewsets.ModelViewSet):
    """ViewSet for Mentor-Mentee Pairing."""
    queryset = MentorMenteePairing.objects.all()
    serializer_class = MentorMenteePairingSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        user = self.request.user
        role = user.get_role()
        
        # Use select_related to avoid N+1 queries and prefetch_related for learning_goals lookup
        base_queryset = MentorMenteePairing.objects.select_related(
            'mentor', 'mentor__user', 'mentee', 'mentee__user', 'program'
        ).prefetch_related('mentee__mentor_selections')
        
        if role == 'HR':
            return base_queryset.all()
        elif role == 'MENTOR':
            # Get the mentor profile for the current user
            # Only published mentors can access their pairings
            mentor = Mentor.objects.filter(user=user, status='PUBLISHED').first()
            if not mentor:
                # If no published mentor profile found, return empty queryset
                logger.warning("mentor_not_found_for_pairings", user_id=user.id, user_email=user.email)
                return MentorMenteePairing.objects.none()
            
            # Explicitly filter by mentor ID to ensure only this mentor's pairings are returned
            # This ensures mentor H only sees pairings where mentor_id = mentor H's ID
            # No other mentor should see these pairings
            queryset = base_queryset.filter(mentor_id=mentor.id).distinct()
            logger.debug("mentor_pairings_query", mentor_id=mentor.id, user_id=user.id)
            return queryset
        elif role == 'MENTEE':
            mentee = Mentee.objects.filter(user=user).first()
            if mentee:
                # Mentees only see published and accepted pairings (not declined ones)
                return base_queryset.filter(
                    mentee=mentee,
                    is_published=True,
                    status='ACCEPTED'
                ).distinct()
        return MentorMenteePairing.objects.none()
    
    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        """Mentor accepts mentee."""
        pairing = self.get_object()
        # Get the mentor profile for the current user
        mentor = Mentor.objects.filter(user=request.user, status='PUBLISHED').first()
        
        # Verify that the pairing belongs to this mentor
        if not mentor or pairing.mentor_id != mentor.id:
            logger.warning("unauthorized_pairing_accept", 
                         user_id=request.user.id, 
                         pairing_id=pairing.id, 
                         pairing_mentor_id=pairing.mentor_id,
                         user_mentor_id=mentor.id if mentor else None)
            return Response({'error': 'Not authorized - this pairing does not belong to you'}, status=status.HTTP_403_FORBIDDEN)
        
        if pairing.status != 'PENDING':
            return Response({'error': 'Pairing is not pending'}, status=status.HTTP_400_BAD_REQUEST)
        
        # Check capacity
        if mentor.get_remaining_capacity() <= 0:
            return Response({'error': 'Mentor capacity full'}, status=status.HTTP_400_BAD_REQUEST)
        
        pairing.status = 'ACCEPTED'
        pairing.accepted_at = timezone.now()
        pairing.save()
        
        return Response({'message': 'Mentee accepted successfully'})
    
    @action(detail=True, methods=['post'])
    def decline(self, request, pk=None):
        """Mentor declines mentee."""
        pairing = self.get_object()
        # Get the mentor profile for the current user
        mentor = Mentor.objects.filter(user=request.user, status='PUBLISHED').first()
        
        # Verify that the pairing belongs to this mentor
        if not mentor or pairing.mentor_id != mentor.id:
            logger.warning("unauthorized_pairing_decline", 
                         user_id=request.user.id, 
                         pairing_id=pairing.id, 
                         pairing_mentor_id=pairing.mentor_id,
                         user_mentor_id=mentor.id if mentor else None)
            return Response({'error': 'Not authorized - this pairing does not belong to you'}, status=status.HTTP_403_FORBIDDEN)
        
        decline_reason = request.data.get('decline_reason', '')
        if not decline_reason or len(decline_reason) > 100:
            return Response({
                'error': 'Decline reason required (max 100 words)'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        pairing.status = 'DECLINED'
        pairing.decline_reason = decline_reason
        pairing.declined_at = timezone.now()
        pairing.save()
        
        return Response({'message': 'Mentee declined'})
    
    @action(detail=True, methods=['post'])
    def publish(self, request, pk=None):
        """HR publishes an accepted pairing to make it visible to mentee."""
        user = request.user
        if not user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        pairing = self.get_object()
        
        if pairing.status != 'ACCEPTED':
            return Response({
                'error': 'Only accepted pairings can be published'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        pairing.is_published = True
        pairing.published_at = timezone.now()
        pairing.save()
        
        # Send notifications to mentee and mentor
        try:
            # Notify mentee
            NotificationHelper.notify_pairing_published_to_mentee(
                mentee=pairing.mentee,
                pairing=pairing
            )
            
            # Notify mentor
            NotificationHelper.notify_pairing_published_to_mentor(
                mentor=pairing.mentor,
                pairing=pairing
            )
        except Exception as e:
            logger.error("notification_send_failed_pairing_published",
                        pairing_id=pairing.id,
                        error=str(e))
            # Don't fail the request if notification fails
        
        return Response({
            'message': 'Pairing published successfully',
            'pairing': MentorMenteePairingSerializer(pairing).data
        })
    
    @action(detail=False, methods=['post'])
    def run_matching_engine(self, request):
        """Run matching engine (HR only)."""
        if not (request.user.is_staff or request.user.is_superuser):
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        active_program = Program.objects.filter(is_active=True).first()
        if not active_program:
            return Response({'error': 'No active program'}, status=status.HTTP_404_NOT_FOUND)
        
        # Get all mentor selections
        selections = MentorSelection.objects.filter(
            mentee__program=active_program,
            mentee__status='MENTOR_SELECTED'
        ).order_by('-points_allocated', 'submitted_at')
        
        # Clear existing draft pairings
        MentorMenteePairing.objects.filter(
            program=active_program,
            status='DRAFT'
        ).delete()
        
        # Create pairings based on points and FIFO
        pairings_created = []
        mentee_processed = set()
        
        for selection in selections:
            mentee = selection.mentee
            mentor = selection.mentor
            
            # Skip if mentee already processed
            if mentee.id in mentee_processed:
                continue
            
            # Check mentor capacity
            if mentor.get_remaining_capacity() <= 0:
                continue
            
            # Create draft pairing
            pairing = MentorMenteePairing.objects.create(
                mentor=mentor,
                mentee=mentee,
                program=active_program,
                points_allocated=selection.points_allocated,
                status='DRAFT'
            )
            pairings_created.append(pairing)
            mentee_processed.add(mentee.id)
        
        return Response({
            'message': f'Matching engine completed. {len(pairings_created)} pairings created.',
            'pairings': MentorMenteePairingSerializer(pairings_created, many=True).data
        })
    
    @action(detail=False, methods=['post'])
    def release_to_mentors(self, request):
        """Release draft pairings to mentors (HR only)."""
        if not (request.user.is_staff or request.user.is_superuser):
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        active_program = Program.objects.filter(is_active=True).first()
        if not active_program:
            return Response({'error': 'No active program'}, status=status.HTTP_404_NOT_FOUND)
        
        # Update draft pairings to pending
        updated = MentorMenteePairing.objects.filter(
            program=active_program,
            status='DRAFT'
        ).update(status='PENDING')
        
        return Response({
            'message': f'{updated} pairings released to mentors for acceptance'
        })
    
    @action(detail=False, methods=['post'])
    def create_manual_pairing(self, request):
        """HR manually creates a pairing between mentor and mentee (HR only)."""
        if not (request.user.is_staff or request.user.is_superuser):
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        mentor_id = request.data.get('mentor_id')
        mentee_id = request.data.get('mentee_id')
        
        if not mentor_id or not mentee_id:
            return Response({
                'error': 'Both mentor_id and mentee_id are required'
            }, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            mentor = Mentor.objects.get(id=mentor_id, status='PUBLISHED')
            mentee = Mentee.objects.get(id=mentee_id, is_active=True)
        except Mentor.DoesNotExist:
            return Response({'error': 'Mentor not found'}, status=status.HTTP_404_NOT_FOUND)
        except Mentee.DoesNotExist:
            return Response({'error': 'Mentee not found'}, status=status.HTTP_404_NOT_FOUND)
        
        active_program = Program.objects.filter(is_active=True).first()
        if not active_program:
            return Response({'error': 'No active program'}, status=status.HTTP_404_NOT_FOUND)
        
        # Check if mentee already has an assignment
        existing_pairing = MentorMenteePairing.objects.filter(
            mentee=mentee,
            program=active_program,
            status__in=['PENDING', 'ACCEPTED']
        ).first()
        
        if existing_pairing:
            return Response({
                'error': 'Mentee already has an active pairing',
                'existing_pairing_id': existing_pairing.id,
                'existing_mentor_id': existing_pairing.mentor.id,
                'existing_mentor_name': existing_pairing.mentor.user.name
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Check mentor capacity (unless program allows extra pairings)
        remaining_capacity = mentor.get_remaining_capacity()
        if remaining_capacity <= 0 and not active_program.allow_extra_mentee_pairings:
            return Response({
                'error': 'Mentor is at full capacity',
                'current_count': mentor.current_mentee_count or 0,
                'max_capacity': active_program.max_mentee_per_mentor
            }, status=status.HTTP_400_BAD_REQUEST)
        
        # Create manual pairing (auto-accept since mentors don't have accept/decline)
        pairing, created = MentorMenteePairing.objects.get_or_create(
            mentor=mentor,
            mentee=mentee,
            program=active_program,
            defaults={
                'points_allocated': 0,  # Manual assignments have 0 points
                'status': 'ACCEPTED',
                'is_manual_allocation': True,
                'accepted_at': timezone.now()
            }
        )
        
        if not created:
            # Pairing already exists (maybe declined or draft)
            pairing.points_allocated = 0
            pairing.status = 'ACCEPTED'
            pairing.is_manual_allocation = True
            pairing.decline_reason = None
            pairing.declined_at = None
            pairing.accepted_at = timezone.now()
            pairing.save()
        
        # Send notification to mentor when HR assigns mentee (asynchronously to avoid blocking)
        def send_notification_async():
            try:
                NotificationHelper.notify_hr_assigns_mentee_to_mentor(
                    mentor=mentor,
                    mentee=mentee,
                    pairing=pairing
                )
            except Exception as e:
                logger.error("notification_send_failed_hr_assign",
                            pairing_id=pairing.id,
                            error=str(e))
                # Don't fail the request if notification fails
        
        # Start notification in background thread
        notification_thread = threading.Thread(target=send_notification_async, daemon=True)
        notification_thread.start()
        
        return Response({
            'success': True,
            'message': 'Manual pairing created successfully',
            'pairing': MentorMenteePairingSerializer(pairing).data
        })
    
    @action(detail=True, methods=['post'])
    def unassign(self, request, pk=None):
        """HR unassigns a mentee from a mentor (HR only)."""
        if not (request.user.is_staff or request.user.is_superuser):
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        pairing = self.get_object()
        active_program = Program.objects.filter(is_active=True).first()
        
        if not active_program:
            return Response({'error': 'No active program'}, status=status.HTTP_404_NOT_FOUND)
        
        # Check if program allows reassignment
        if not active_program.allow_reassignment:
            return Response({
                'error': 'Reassignment is not allowed for this program'
            }, status=status.HTTP_403_FORBIDDEN)
        
        # Store pairing data before deletion for notification
        pairing_id = pairing.id
        mentee = pairing.mentee
        mentor = pairing.mentor
        mentee_name = mentee.user.name
        mentor_name = mentor.user.name
        
        # Send notification to mentor when HR removes mentee (asynchronously to avoid blocking)
        def send_notification_async():
            try:
                NotificationHelper.notify_hr_removes_mentee_from_mentor(
                    mentor=mentor,
                    mentee=mentee,
                    pairing=pairing
                )
            except Exception as e:
                logger.error("notification_send_failed_hr_remove",
                            pairing_id=pairing_id,
                            error=str(e))
                # Don't fail the request if notification fails
        
        # Start notification in background thread
        notification_thread = threading.Thread(target=send_notification_async, daemon=True)
        notification_thread.start()
        
        # Delete the pairing (hard delete to completely remove the assignment)
        pairing.delete()
        
        return Response({
            'success': True,
            'message': f'Mentee {mentee_name} unassigned from mentor {mentor_name}',
            'pairing_id': pairing_id
        })


class NotificationViewSet(viewsets.ModelViewSet):
    """ViewSet for Notifications."""
    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        """Return notifications for the current user."""
        return Notification.objects.filter(user=self.request.user)
    
    @action(detail=False, methods=['get'])
    def unread_count(self, request):
        """Get count of unread notifications."""
        count = Notification.objects.filter(user=request.user, is_read=False).count()
        return Response({'unread_count': count})
    
    @action(detail=True, methods=['post'])
    def mark_as_read(self, request, pk=None):
        """Mark a notification as read."""
        notification = self.get_object()
        if notification.user != request.user:
            return Response({'error': 'Permission denied'}, status=status.HTTP_403_FORBIDDEN)
        
        notification.mark_as_read()
        return Response({
            'success': True,
            'message': 'Notification marked as read',
            'notification': NotificationSerializer(notification).data
        })
    
    @action(detail=False, methods=['post'])
    def mark_all_as_read(self, request):
        """Mark all notifications as read for the current user."""
        updated = Notification.objects.filter(user=request.user, is_read=False).update(
            is_read=True,
            read_at=timezone.now()
        )
        return Response({
            'success': True,
            'message': f'{updated} notifications marked as read'
        })
    
    @action(detail=False, methods=['get'])
    def unread(self, request):
        """Get all unread notifications."""
        notifications = Notification.objects.filter(user=request.user, is_read=False)
        serializer = self.get_serializer(notifications, many=True)
        return Response(serializer.data)


class UserNotificationSettingsViewSet(viewsets.ModelViewSet):
    """ViewSet for User Notification Settings."""
    serializer_class = UserNotificationSettingsSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        """Return notification settings for the current user."""
        return UserNotificationSettings.objects.filter(user=self.request.user)
    
    def get_object(self):
        """Get or create notification settings for the current user."""
        from .notification_service import NotificationService
        settings = NotificationService.get_or_create_user_settings(self.request.user)
        return settings


class EmailTemplateViewSet(viewsets.ModelViewSet):
    """ViewSet for Email Templates (HR only)."""
    queryset = EmailTemplate.objects.all()
    serializer_class = EmailTemplateSerializer
    permission_classes = [IsAuthenticated]
    
    def get_queryset(self):
        """Only HR can view/edit email templates."""
        user = self.request.user
        if not user.is_staff:
            return EmailTemplate.objects.none()
        return EmailTemplate.objects.all()
    
    @action(detail=True, methods=['post'])
    def activate(self, request, pk=None):
        """Activate an email template (HR only)."""
        if not request.user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        template = self.get_object()
        template.is_active = True
        template.save()
        
        logger.info("email_template_activated",
                   template_id=template.id,
                   template_type=template.template_type,
                   activated_by=request.user.id)
        
        return Response({
            'success': True,
            'message': 'Email template activated successfully',
            'template': EmailTemplateSerializer(template).data
        })
    
    @action(detail=True, methods=['post'])
    def deactivate(self, request, pk=None):
        """Deactivate an email template (HR only)."""
        if not request.user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        template = self.get_object()
        template.is_active = False
        template.save()
        
        logger.info("email_template_deactivated",
                   template_id=template.id,
                   template_type=template.template_type,
                   deactivated_by=request.user.id)
        
        return Response({
            'success': True,
            'message': 'Email template deactivated successfully',
            'template': EmailTemplateSerializer(template).data
        })
    
    @action(detail=False, methods=['get'])
    def active(self, request):
        """Get all active email templates (HR only)."""
        if not request.user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        templates = EmailTemplate.objects.filter(is_active=True)
        serializer = self.get_serializer(templates, many=True)
        return Response(serializer.data)
    
    @action(detail=False, methods=['get'])
    def inactive(self, request):
        """Get all inactive email templates (HR only)."""
        if not request.user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        
        templates = EmailTemplate.objects.filter(is_active=False)
        serializer = self.get_serializer(templates, many=True)
        return Response(serializer.data)


class ContactViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing contacts.
    
    Provides CRUD operations:
    - GET /api/contacts/ - List all contacts
    - POST /api/contacts/ - Create a new contact
    - GET /api/contacts/{id}/ - Retrieve a specific contact
    - PUT /api/contacts/{id}/ - Update a contact (full update)
    - PATCH /api/contacts/{id}/ - Update a contact (partial update)
    - DELETE /api/contacts/{id}/ - Delete a contact
    """
    queryset = Contact.objects.all()
    serializer_class = ContactSerializer
    permission_classes = [IsAuthenticated]


class EmployeeViewSet(viewsets.ModelViewSet):
    """ViewSet for central Employee data (HR only). Supports list, create, retrieve, update, delete and Excel upload."""
    queryset = Employee.objects.all()
    serializer_class = EmployeeSerializer
    permission_classes = [IsAuthenticated]
    filter_backends = [filters.SearchFilter]
    search_fields = ['employee_code', 'employee_id', 'employee_name', 'work_email', 'department', 'business_unit', 'designation']

    def get_queryset(self):
        if not self.request.user.is_staff:
            return Employee.objects.none()
        return Employee.objects.all()

    @action(detail=False, methods=['post'])
    def upload_excel(self, request):
        """Bulk upload employees from Excel file (.xlsx). HR only. First row = headers. Duplicate check on employee_id: update if exists, else insert."""
        if not request.user.is_staff:
            return Response({'error': 'HR access required'}, status=status.HTTP_403_FORBIDDEN)
        if 'file' not in request.FILES:
            return Response({
                'error': 'Excel file is required',
                'message': 'Upload an .xlsx file with employee data. First row must be headers (e.g. EMPLOYEE_ID, EMPLOYEE_NAME, ...).'
            }, status=status.HTTP_400_BAD_REQUEST)
        excel_file = request.FILES['file']
        if not excel_file.name.endswith(('.xlsx', '.xls')):
            return Response({
                'error': 'Invalid file type',
                'message': 'Please upload an .xlsx or .xls file.'
            }, status=status.HTTP_400_BAD_REQUEST)
        try:
            import openpyxl
            from decimal import Decimal, InvalidOperation
            from datetime import datetime
        except ImportError:
            return Response({
                'error': 'Excel support not installed',
                'message': 'Install openpyxl: pip install openpyxl'
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
        wb = openpyxl.load_workbook(excel_file, data_only=True)
        ws = wb.active
        rows = list(ws.iter_rows(values_only=True))
        if not rows:
            wb.close()
            return Response({'error': 'Empty file', 'message': 'Excel sheet has no rows.'}, status=status.HTTP_400_BAD_REQUEST)
        headers = [str(c).strip() if c is not None else '' for c in rows[0]]
        col_map = {h.upper().replace(' ', '_'): i for i, h in enumerate(headers) if h}
        # Required: EMPLOYEE_ID (used for duplicate check: update if exists, else insert)
        if 'EMPLOYEE_ID' not in col_map:
            return Response({
                'error': 'Missing column',
                'message': 'Excel must have a column EMPLOYEE_ID (used to detect duplicates: update if exists, else insert).',
                'found_columns': headers
            }, status=status.HTTP_400_BAD_REQUEST)
        # Optional column name -> Employee field
        field_cols = {
            'EMPLOYEE_ID': 'employee_id', 'EMPLOYEE_NAME': 'employee_name', 'ASSIGNMENT_TYPE': 'assignment_type',
            'ACTION_CODE': 'action_code', 'ACTION_OF_DATE': 'action_of_date', 'DATE_OF_JOINING': 'date_of_joining',
            'ENTERPRISE_HIRE_DATE': 'enterprise_hire_date', 'ESSAR_COMPANY': 'essar_company', 'BUSINESS_UNIT': 'business_unit',
            'USERNAME': 'username', 'WORK_EMAIL': 'work_email', 'COMPANY_ADDRESS': 'company_address',
            'COMPANY_COUNTRY': 'company_country', 'COMPANY_CITY': 'company_city', 'POSTAL_CODE': 'postal_code',
            'EMPLOYEE_GROUP': 'employee_group', 'ESSAR_EXP': 'essar_experience', 'DEPARTMENT': 'department',
            'BAND': 'band', 'DESIGNATION': 'designation', 'LOCATION_NAME': 'location_name', 'COMPANY_STATE': 'company_state',
            'BLOOD_GROUP': 'blood_group', 'PERSONAL_EMAIL': 'personal_email', 'MOBILE_NUMBER': 'mobile_number',
            'REPORTING_MANAGER_NAME': 'reporting_manager_name', 'REPORTING_MANAGER_ECODE': 'reporting_manager_ecode',
            'QUALIFICATION_DTL': 'qualification_dtl', 'EMERGENCY_CONTACT_NAME': 'emergency_contact_name',
            'EMERGENCY_CONTACT_NUMBER': 'emergency_contact_number', 'RELATIONSHIP': 'relationship',
        }
        def _cell(row, key, default=None):
            if key not in col_map:
                return default
            v = row[col_map[key]] if col_map[key] < len(row) else None
            if v is None or (isinstance(v, str) and not v.strip()):
                return default
            return v.strip() if isinstance(v, str) else v
        def _date(v):
            if v is None:
                return None
            if hasattr(v, 'date'):
                return v.date()
            if isinstance(v, str):
                try:
                    return datetime.strptime(v[:10], '%Y-%m-%d').date()
                except Exception:
                    return None
            return None
        def _decimal(v):
            if v is None or v == '':
                return None
            try:
                return Decimal(str(v))
            except (InvalidOperation, ValueError):
                return None
        success_list = []
        failed_list = []
        for row_idx, row in enumerate(rows[1:], start=2):
            row = list(row) if row else []
            employee_id_raw = _cell(row, 'EMPLOYEE_ID')
            if not employee_id_raw:
                failed_list.append({'row': row_idx, 'employee_id': None, 'error': 'EMPLOYEE_ID is missing'})
                continue
            employee_id = str(employee_id_raw).strip()
            employee_code_raw = _cell(row, 'EMPLOYEE_CODE')
            employee_code = (str(employee_code_raw).strip() if employee_code_raw else '') or employee_id
            data = {
                'employee_code': employee_code,
                'employee_name': _cell(row, 'EMPLOYEE_NAME') or '',
                'employee_id': employee_id,
                'username': _cell(row, 'USERNAME'),
                'assignment_type': _cell(row, 'ASSIGNMENT_TYPE'),
                'action_code': _cell(row, 'ACTION_CODE'),
                'action_of_date': _date(_cell(row, 'ACTION_OF_DATE')),
                'date_of_joining': _date(_cell(row, 'DATE_OF_JOINING')),
                'enterprise_hire_date': _date(_cell(row, 'ENTERPRISE_HIRE_DATE')),
                'essar_company': _cell(row, 'ESSAR_COMPANY'),
                'employee_group': _cell(row, 'EMPLOYEE_GROUP'),
                'business_unit': _cell(row, 'BUSINESS_UNIT'),
                'department': _cell(row, 'DEPARTMENT'),
                'designation': _cell(row, 'DESIGNATION'),
                'band': _cell(row, 'BAND'),
                'location_name': _cell(row, 'LOCATION_NAME'),
                'company_state': _cell(row, 'COMPANY_STATE'),
                'company_address': _cell(row, 'COMPANY_ADDRESS'),
                'company_country': _cell(row, 'COMPANY_COUNTRY'),
                'company_city': _cell(row, 'COMPANY_CITY'),
                'postal_code': _cell(row, 'POSTAL_CODE'),
                'essar_experience': _decimal(_cell(row, 'ESSAR_EXP')),
                'work_email': _cell(row, 'WORK_EMAIL'),
                'personal_email': _cell(row, 'PERSONAL_EMAIL'),
                'mobile_number': _cell(row, 'MOBILE_NUMBER'),
                'reporting_manager_name': _cell(row, 'REPORTING_MANAGER_NAME'),
                'reporting_manager_ecode': _cell(row, 'REPORTING_MANAGER_ECODE'),
                'qualification_dtl': _cell(row, 'QUALIFICATION_DTL'),
                'blood_group': _cell(row, 'BLOOD_GROUP'),
                'emergency_contact_name': _cell(row, 'EMERGENCY_CONTACT_NAME'),
                'emergency_contact_number': _cell(row, 'EMERGENCY_CONTACT_NUMBER'),
                'relationship': _cell(row, 'RELATIONSHIP'),
                'data_source': 'IMPORT',
            }
            try:
                # Duplicate check on employee_id: update if exists, else insert
                existing = Employee.objects.filter(employee_id=employee_id).first()
                if existing:
                    for k, v in data.items():
                        if k != 'employee_code':
                            setattr(existing, k, v)
                    existing.save()
                    success_list.append({'row': row_idx, 'employee_id': employee_id, 'employee_name': data.get('employee_name') or '', 'created': False})
                else:
                    obj = Employee.objects.create(**data)
                    success_list.append({'row': row_idx, 'employee_id': employee_id, 'employee_name': data.get('employee_name') or '', 'created': True})
            except Exception as e:
                logger.exception("employee_upload_row_error", row=row_idx, employee_id=employee_id, error=str(e))
                failed_list.append({'row': row_idx, 'employee_id': employee_id, 'error': str(e)})
        try:
            wb.close()
        except Exception:
            pass
        created_count = sum(1 for s in success_list if s.get('created'))
        updated_count = len(success_list) - created_count
        return Response({
            'success': True,
            'message': f'Processed {len(rows) - 1} row(s). Created: {created_count}, Updated: {updated_count}, Failed: {len(failed_list)}.',
            'summary': {
                'total_rows': len(rows) - 1,
                'successful': len(success_list),
                'created': created_count,
                'updated': updated_count,
                'failed': len(failed_list),
            },
            'results': {'success': success_list, 'failed': failed_list},
        })
