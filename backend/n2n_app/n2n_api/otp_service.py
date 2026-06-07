"""
OTP service for generating and validating OTPs.
"""
import random
import string
from django.utils import timezone
from datetime import timedelta
from django.conf import settings
from .models import OTP
import structlog

logger = structlog.get_logger(__name__)

class OTPService:
    """Service for OTP generation and validation."""
    
    @staticmethod
    def generate_otp(length: int = None) -> str:
        """
        Generate a random OTP code.
        
        Args:
            length: Length of OTP (defaults to settings.OTP_LENGTH)
            
        Returns:
            OTP code as string
        """
        if length is None:
            length = settings.OTP_LENGTH
        
        # Generate numeric OTP
        otp = ''.join(random.choices(string.digits, k=length))
        logger.debug("otp_generated", length=length)
        return otp
    
    @staticmethod
    def create_otp(email: str, ip_address: str = None) -> OTP:
        """
        Create and save an OTP for the given email.
        
        Args:
            email: Email address for OTP
            ip_address: IP address of the requester (optional)
            
        Returns:
            OTP model instance
        """
        # Invalidate any existing unused OTPs for this email
        OTP.objects.filter(email=email, is_used=False).update(is_used=True)
        
        # Generate new OTP
        otp_code = OTPService.generate_otp()
        expires_at = timezone.now() + timedelta(minutes=settings.OTP_EXPIRY_MINUTES)
        
        otp = OTP.objects.create(
            email=email,
            otp_code=otp_code,
            expires_at=expires_at,
            ip_address=ip_address
        )
        
        logger.info("otp_created",
                   email=email,
                   otp_id=otp.id,
                   expires_at=expires_at,
                   ip_address=ip_address)
        
        return otp
    
    @staticmethod
    def validate_otp(email: str, otp_code: str) -> dict:
        """
        Validate an OTP code for the given email.
        
        Args:
            email: Email address
            otp_code: OTP code to validate
            
        Returns:
            Dict with validation result
        """
        try:
            # Get the most recent unused OTP for this email
            otp = OTP.objects.filter(
                email=email,
                is_used=False
            ).order_by('-created_at').first()
            
            if not otp:
                logger.warning("otp_not_found", email=email)
                return {
                    'success': False,
                    'message': 'No OTP found for this email. Please request a new OTP.',
                    'valid': False
                }
            
            # Check if expired
            if otp.is_expired():
                logger.warning("otp_expired", email=email, otp_id=otp.id)
                otp.is_used = True
                otp.save()
                return {
                    'success': False,
                    'message': 'OTP has expired. Please request a new OTP.',
                    'valid': False
                }
            
            # Increment attempts
            otp.attempts += 1
            otp.save()
            
            # Check max attempts
            if otp.attempts > settings.OTP_MAX_ATTEMPTS:
                logger.warning("otp_max_attempts_exceeded",
                             email=email,
                             otp_id=otp.id,
                             attempts=otp.attempts)
                otp.is_used = True
                otp.save()
                return {
                    'success': False,
                    'message': f'Maximum verification attempts ({settings.OTP_MAX_ATTEMPTS}) exceeded. Please request a new OTP.',
                    'valid': False
                }
            
            # Validate OTP code
            if otp.otp_code != otp_code:
                logger.warning("otp_validation_failed",
                             email=email,
                             otp_id=otp.id,
                             attempts=otp.attempts)
                return {
                    'success': False,
                    'message': f'Invalid OTP code. {settings.OTP_MAX_ATTEMPTS - otp.attempts} attempt(s) remaining.',
                    'valid': False,
                    'attempts_remaining': settings.OTP_MAX_ATTEMPTS - otp.attempts
                }
            
            # Mark OTP as used
            otp.is_used = True
            otp.save()
            
            logger.info("otp_validated_successfully",
                       email=email,
                       otp_id=otp.id)
            
            return {
                'success': True,
                'message': 'OTP validated successfully',
                'valid': True,
                'otp': otp
            }
            
        except Exception as e:
            logger.error("otp_validation_error",
                        email=email,
                        error=str(e),
                        traceback=__import__('traceback').format_exc())
            return {
                'success': False,
                'message': f'Error validating OTP: {str(e)}',
                'valid': False
            }
    
    @staticmethod
    def cleanup_expired_otps():
        """Clean up expired and used OTPs (can be called by a scheduled task)."""
        from django.utils import timezone
        from django.db.models import Q
        deleted_count = OTP.objects.filter(
            Q(is_used=True) | Q(expires_at__lt=timezone.now())
        ).delete()[0]
        
        logger.info("otp_cleanup_completed", deleted_count=deleted_count)
        return deleted_count
