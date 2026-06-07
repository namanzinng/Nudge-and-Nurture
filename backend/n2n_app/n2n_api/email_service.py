"""
Email service for sending OTP emails.
"""
import logging
import socket
from django.core.mail import send_mail, get_connection
from django.conf import settings
from django.utils import timezone
import structlog

logger = structlog.get_logger(__name__)

class EmailService:
    """Service for sending emails via SMTP."""
    
    @staticmethod
    def send_otp_email(email: str, otp_code: str) -> dict:
        """
        Send OTP code to user's email asynchronously.
        
        Args:
            email: Recipient email address
            otp_code: OTP code to send
            
        Returns:
            Dict with success status (always True if thread starts)
        """
        if not settings.EMAIL_ENABLED:
            logger.warning("email_disabled", email=email)
            return {
                'success': False,
                'message': 'Email service is disabled'
            }
            
        import threading
        
        # Start email sending in a separate thread
        email_thread = threading.Thread(
            target=EmailService._send_email_thread,
            args=(email, otp_code)
        )
        email_thread.daemon = True
        email_thread.start()
        
        logger.info("otp_email_thread_started", email=email)
        
        return {
            'success': True,
            'message': f'OTP sent to {email}'
        }

    @staticmethod
    def _send_email_thread(email: str, otp_code: str):
        """Internal method to send email in a thread."""
        try:
            subject = f'{settings.EMAIL_FROM_NAME} - OTP for Login'
            message = f"""Hello Essar User,

Welcome to Nudge & Nurture.

This email is for the verification of your email id.
Otp for email verification is {otp_code}
This OTP is valid for {settings.OTP_EXPIRY_MINUTES} minutes.

Please do not share it with anyone. 
Thank you.

Best Regards, 
Team Nudge & Nurture

Note: This is a system generated e-mail, please do not reply to it
"""
            
            from_email = settings.DEFAULT_FROM_EMAIL
            recipient_list = [email]
            
            logger.info("sending_otp_email_async", 
                       email=email,
                       smtp_server=settings.EMAIL_HOST)
            
            # Create connection with timeout settings
            connection = get_connection(
                host=settings.EMAIL_HOST,
                port=settings.EMAIL_PORT,
                username=settings.EMAIL_HOST_USER if settings.EMAIL_HOST_USER else None,
                password=settings.EMAIL_HOST_PASSWORD if settings.EMAIL_HOST_PASSWORD else None,
                use_tls=settings.EMAIL_USE_TLS,
                use_ssl=settings.EMAIL_USE_SSL,
                timeout=settings.EMAIL_TIMEOUT,
                fail_silently=False,
            )
            
            try:
                connection.open()
                send_mail(
                    subject=subject,
                    message=message,
                    from_email=from_email,
                    recipient_list=recipient_list,
                    connection=connection,
                    fail_silently=False,
                )
                logger.info("otp_email_sent_successfully_async", email=email)
            except Exception as e:
                logger.error("otp_email_send_failed_async", 
                           email=email, 
                           error=str(e),
                           traceback=__import__('traceback').format_exc())
            finally:
                try:
                    connection.close()
                except:
                    pass
                    
        except Exception as e:
            logger.error("otp_email_thread_failed", error=str(e))
