"""
Notification service for sending in-app and email notifications.
"""
from django.db import transaction
from django.utils import timezone
from django.conf import settings
from .models import Notification, UserNotificationSettings, EmailTemplate
from .email_service import EmailService
import structlog
import re

logger = structlog.get_logger(__name__)


class NotificationService:
    """Service for managing notifications."""
    
    @staticmethod
    def get_or_create_user_settings(user):
        """Get or create notification settings for a user."""
        settings, created = UserNotificationSettings.objects.get_or_create(
            user=user,
            defaults={
                'email_notifications_enabled': True,
                'in_app_notifications_enabled': True,
                'email_hr_assign_mentee': True,
                'email_mentee_submits': True,
                'email_pairing_published_mentee': True,
                'email_pairing_published_mentor': True,
                'email_hr_removes_mentee': True,
            }
        )
        return settings
    
    @staticmethod
    def create_in_app_notification(user, notification_type, title, message, pairing=None, mentor_selection=None):
        """Create an in-app notification."""
        try:
            settings = NotificationService.get_or_create_user_settings(user)
            
            if not settings.in_app_notifications_enabled:
                logger.debug("in_app_notifications_disabled", user_id=user.id, notification_type=notification_type)
                return None
            
            notification = Notification.objects.create(
                user=user,
                notification_type=notification_type,
                title=title,
                message=message,
                pairing=pairing,
                mentor_selection=mentor_selection
            )
            
            logger.info("in_app_notification_created",
                       notification_id=notification.id,
                       user_id=user.id,
                       notification_type=notification_type,
                       title=title)
            
            return notification
        except Exception as e:
            logger.error("in_app_notification_creation_failed",
                        user_id=user.id,
                        notification_type=notification_type,
                        error=str(e))
            return None
    
    @staticmethod
    def send_email_notification(user, notification_type, template_variables, pairing=None, mentor_selection=None):
        """Send email notification using template."""
        try:
            user_settings = NotificationService.get_or_create_user_settings(user)
            
            if not user_settings.email_notifications_enabled:
                logger.debug("email_notifications_disabled", user_id=user.id, notification_type=notification_type)
                return {'success': False, 'message': 'Email notifications disabled for user'}
            
            # Check per-type email settings
            type_enabled = {
                'HR_ASSIGN_MENTEE_TO_MENTOR': user_settings.email_hr_assign_mentee,
                'MENTEE_SUBMITS_SELECTION': user_settings.email_mentee_submits,
                'HR_PUBLISHES_PAIRING_MENTEE': user_settings.email_pairing_published_mentee,
                'HR_PUBLISHES_PAIRING_MENTOR': user_settings.email_pairing_published_mentor,
                'HR_REMOVES_MENTEE_FROM_MENTOR': user_settings.email_hr_removes_mentee,
            }
            
            if not type_enabled.get(notification_type, True):
                logger.debug("email_notification_type_disabled",
                           user_id=user.id,
                           notification_type=notification_type)
                return {'success': False, 'message': f'Email notification type {notification_type} disabled for user'}
            
            # Get email template
            try:
                template = EmailTemplate.objects.get(template_type=notification_type, is_active=True)
            except EmailTemplate.DoesNotExist:
                logger.warning("email_template_not_found",
                            notification_type=notification_type,
                            user_id=user.id)
                return {'success': False, 'message': f'Email template not found for {notification_type}'}
            
            # Render template with variables
            subject = NotificationService._render_template(template.subject, template_variables)
            body_html = NotificationService._render_template(template.body_html, template_variables)
            body_text = NotificationService._render_template(template.body_text, template_variables)
            
            # Send email using Django's email service
            from django.core.mail import EmailMultiAlternatives
            from_email = getattr(settings, 'DEFAULT_FROM_EMAIL', 'noreply@lms.com')
            
            if not getattr(settings, 'EMAIL_ENABLED', True):
                logger.warning("email_service_disabled",
                             user_id=user.id,
                             notification_type=notification_type)
                return {'success': False, 'message': 'Email service is disabled'}
            
            try:
                email = EmailMultiAlternatives(
                    subject=subject,
                    body=body_text,
                    from_email=from_email,
                    to=[user.email]
                )
                email.attach_alternative(body_html, "text/html")
                
                email.send()
                
                logger.info("email_notification_sent",
                           user_id=user.id,
                           user_email=user.email,
                           notification_type=notification_type,
                           subject=subject)
                
                return {'success': True, 'message': 'Email notification sent successfully'}
            except Exception as email_error:
                logger.error("email_send_error",
                           user_id=user.id,
                           notification_type=notification_type,
                           error=str(email_error))
                raise  # Re-raise to be caught by outer except
            
        except Exception as e:
            logger.error("email_notification_send_failed",
                        user_id=user.id,
                        notification_type=notification_type,
                        error=str(e))
            return {'success': False, 'message': f'Failed to send email notification: {str(e)}'}
    
    @staticmethod
    def _render_template(template_string, variables):
        """Render template string with variables."""
        try:
            result = template_string
            for key, value in variables.items():
                # Replace {{variable}} with value
                pattern = r'\{\{' + re.escape(str(key)) + r'\}\}'
                result = re.sub(pattern, str(value), result)
            return result
        except Exception as e:
            logger.error("template_rendering_failed",
                        template_preview=template_string[:100],
                        error=str(e))
            return template_string
    
    @staticmethod
    def send_notification(user, notification_type, title, message, template_variables=None, pairing=None, mentor_selection=None):
        """Send both in-app and email notifications."""
        results = {
            'in_app': None,
            'email': None
        }
        
        # Create in-app notification
        results['in_app'] = NotificationService.create_in_app_notification(
            user=user,
            notification_type=notification_type,
            title=title,
            message=message,
            pairing=pairing,
            mentor_selection=mentor_selection
        )
        
        # Send email notification if template variables provided
        if template_variables:
            results['email'] = NotificationService.send_email_notification(
                user=user,
                notification_type=notification_type,
                template_variables=template_variables,
                pairing=pairing,
                mentor_selection=mentor_selection
            )
        
        return results


class NotificationHelper:
    """Helper methods for specific notification scenarios."""
    
    @staticmethod
    def notify_hr_assigns_mentee_to_mentor(mentor, mentee, pairing):
        """Notify mentor when HR assigns a mentee."""
        notification_type = 'HR_ASSIGN_MENTEE_TO_MENTOR'
        
        # In-app notification
        title = "New Mentee Assigned"
        message = f"You have been assigned a new mentee: {mentee.user.name}"
        
        # Email template variables
        template_variables = {
            'mentor_name': mentor.user.name,
            'mentee_name': mentee.user.name,
            'mentee_email': mentee.user.email,
            'mentee_designation': mentee.user.designation or 'N/A',
            'mentee_department': mentee.user.department or 'N/A',
            'mentee_location': mentee.user.location or 'N/A',
            'mentee_band': mentee.user.band or 'N/A',
            'learning_goals': mentee.learning_goals or 'Not specified',
            'program_name': pairing.program.title if pairing.program else 'N/A',
        }
        
        return NotificationService.send_notification(
            user=mentor.user,
            notification_type=notification_type,
            title=title,
            message=message,
            template_variables=template_variables,
            pairing=pairing
        )
    
    @staticmethod
    def notify_mentee_submits_selection(mentee, selections, hr_users):
        """Notify HR when mentee submits selection."""
        notification_type = 'MENTEE_SUBMITS_SELECTION'
        
        # Prepare selected mentors info
        mentors_info = []
        for selection in selections:
            mentors_info.append({
                'name': selection.mentor.user.name,
                'points': selection.points_allocated,
                'designation': selection.mentor.user.designation or 'N/A',
                'department': selection.mentor.user.department or 'N/A',
            })
        
        mentors_list = "\n".join([
            f"- {m['name']} ({m['designation']}, {m['department']}) - {m['points']} points"
            for m in mentors_info
        ])
        
        # In-app notification
        title = "Mentee Selection Submitted"
        message = f"{mentee.user.name} has submitted their mentor selections"
        
        # Email template variables
        template_variables = {
            'mentee_name': mentee.user.name,
            'mentee_email': mentee.user.email,
            'mentee_employee_code': mentee.user.employee_code,
            'mentee_designation': mentee.user.designation or 'N/A',
            'mentee_department': mentee.user.department or 'N/A',
            'selected_mentors': mentors_list,
            'total_mentors': len(selections),
            'total_points': sum(s.points_allocated for s in selections),
            'learning_goals': mentee.learning_goals or 'Not specified',
            'program_name': mentee.program.title if mentee.program else 'N/A',
        }
        
        # Notify all HR users
        results = []
        for hr_user in hr_users:
            result = NotificationService.send_notification(
                user=hr_user,
                notification_type=notification_type,
                title=title,
                message=message,
                template_variables=template_variables,
                mentor_selection=selections[0] if selections else None
            )
            results.append(result)
        
        return results
    
    @staticmethod
    def notify_pairing_published_to_mentee(mentee, pairing):
        """Notify mentee when pairing is published."""
        notification_type = 'HR_PUBLISHES_PAIRING_MENTEE'
        
        # In-app notification
        title = "Mentor Assigned"
        message = f"Your mentor has been assigned: {pairing.mentor.user.name}"
        
        # Email template variables
        template_variables = {
            'mentee_name': mentee.user.name,
            'mentor_name': pairing.mentor.user.name,
            'mentor_email': pairing.mentor.user.email,
            'mentor_designation': pairing.mentor.user.designation or 'N/A',
            'mentor_department': pairing.mentor.user.department or 'N/A',
            'mentor_location': pairing.mentor.user.location or 'N/A',
            'program_name': pairing.program.title if pairing.program else 'N/A',
            'points_allocated': pairing.points_allocated,
        }
        
        return NotificationService.send_notification(
            user=mentee.user,
            notification_type=notification_type,
            title=title,
            message=message,
            template_variables=template_variables,
            pairing=pairing
        )
    
    @staticmethod
    def notify_pairing_published_to_mentor(mentor, pairing):
        """Notify mentor when pairing is published."""
        notification_type = 'HR_PUBLISHES_PAIRING_MENTOR'
        
        # In-app notification
        title = "Mentee Assigned"
        message = f"A mentee has been assigned to you: {pairing.mentee.user.name}"
        
        # Email template variables
        template_variables = {
            'mentor_name': mentor.user.name,
            'mentee_name': pairing.mentee.user.name,
            'mentee_email': pairing.mentee.user.email,
            'mentee_designation': pairing.mentee.user.designation or 'N/A',
            'mentee_department': pairing.mentee.user.department or 'N/A',
            'mentee_location': pairing.mentee.user.location or 'N/A',
            'mentee_band': pairing.mentee.user.band or 'N/A',
            'learning_goals': pairing.mentee.learning_goals or 'Not specified',
            'program_name': pairing.program.title if pairing.program else 'N/A',
            'points_allocated': pairing.points_allocated,
        }
        
        return NotificationService.send_notification(
            user=mentor.user,
            notification_type=notification_type,
            title=title,
            message=message,
            template_variables=template_variables,
            pairing=pairing
        )
    
    @staticmethod
    def notify_hr_removes_mentee_from_mentor(mentor, mentee, pairing):
        """Notify mentor when HR removes a mentee assignment."""
        notification_type = 'HR_REMOVES_MENTEE_FROM_MENTOR'
        
        # In-app notification
        title = "Mentee Assignment Removed"
        message = f"The assignment of {mentee.user.name} has been removed from your mentor profile"
        
        # Email template variables
        template_variables = {
            'mentor_name': mentor.user.name,
            'mentee_name': mentee.user.name,
            'mentee_email': mentee.user.email,
            'mentee_designation': mentee.user.designation or 'N/A',
            'mentee_department': mentee.user.department or 'N/A',
            'program_name': pairing.program.title if pairing.program else 'N/A',
        }
        
        return NotificationService.send_notification(
            user=mentor.user,
            notification_type=notification_type,
            title=title,
            message=message,
            template_variables=template_variables,
            pairing=pairing
        )
