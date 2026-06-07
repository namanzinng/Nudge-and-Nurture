from rest_framework import serializers
from django.contrib.auth import authenticate
from .models import (
    User, Program, Mentor, Mentee,
    MentorSelection, MentorMenteePairing, Contact,
    Notification, EmailTemplate, UserNotificationSettings,
    Employee,
)


def _photo_url(request, path):
    """Return absolute URL for a media photo path, or None."""
    if not path:
        return None
    if request:
        return request.build_absolute_uri(f'/media/{path}')
    return f'/media/{path}'


class UserSerializer(serializers.ModelSerializer):
    """Serializer for User model."""
    role = serializers.SerializerMethodField()
    profile_photo_url = serializers.SerializerMethodField()
    has_profile_photo = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'name', 'employee_code', 'alias', 'email', 'contact_no',
            'is_active', 'employee_id', 'designation', 'business_unit',
            'department', 'location', 'band', 'essar_experience',
            'qualifications', 'reporting_manager_name', 'reporting_manager_ecode',
            'created_at', 'role', 'profile_photo_url', 'has_profile_photo',
        ]
        read_only_fields = ['id', 'created_at', 'role', 'profile_photo_url', 'has_profile_photo']

    def get_role(self, obj):
        return obj.get_role()

    def get_profile_photo_url(self, obj):
        return _photo_url(self.context.get('request'), obj.profile_photo)

    def get_has_profile_photo(self, obj):
        return bool(obj.profile_photo)


class UserProfilePhotoSerializer(serializers.ModelSerializer):
    """Serializer for user profile photo."""
    profile_photo_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'profile_photo', 'profile_photo_url']
        read_only_fields = ['id']

    def get_profile_photo_url(self, obj):
        return _photo_url(self.context.get('request'), obj.profile_photo)


class ProgramSerializer(serializers.ModelSerializer):
    """Serializer for Program model."""
    created_by_name = serializers.CharField(source='created_by.name', read_only=True)
    mentor_selection_enabled = serializers.SerializerMethodField()
    mentor_selection_start_message = serializers.SerializerMethodField()
    
    def get_mentor_selection_enabled(self, obj):
        """Get mentor selection enabled status from Django settings."""
        from django.conf import settings
        return getattr(settings, 'MENTOR_SELECTION_ENABLED', False)
    
    def get_mentor_selection_start_message(self, obj):
        """Get mentor selection start message from Django settings."""
        from django.conf import settings
        return getattr(settings, 'MENTOR_SELECTION_START_MESSAGE', '')
    
    class Meta:
        model = Program
        fields = [
            'id', 'title', 'description', 'start_date', 'end_date',
            'mentor_grades', 'mentee_grades', 'token_points',
            'max_points_per_mentor', 'max_mentor_selection',
            'max_mentee_per_mentor', 'allow_extra_mentee_pairings',
            'allow_reassignment', 'is_active', 'created_at',
            'updated_at', 'created_by', 'created_by_name',
            'mentor_selection_enabled', 'mentor_selection_start_message'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'mentor_selection_enabled', 'mentor_selection_start_message']


class MentorSerializer(serializers.ModelSerializer):
    """Serializer for Mentor model."""
    user = UserSerializer(read_only=True)
    user_id = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), write_only=True, source='user')
    program_title = serializers.CharField(source='program.title', read_only=True)
    current_mentee_count = serializers.SerializerMethodField()
    remaining_capacity = serializers.SerializerMethodField()
    profile_photo_url = serializers.SerializerMethodField()
    has_profile_photo = serializers.SerializerMethodField()
    skills = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    major_achievements = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    linkedin_url = serializers.CharField(required=False, allow_blank=True, allow_null=True, max_length=500)

    class Meta:
        model = Mentor
        fields = [
            'id', 'user', 'user_id', 'program', 'program_title',
            'skills', 'major_achievements', 'status', 'is_active',
            'is_published', 'is_live', 'created_at', 'updated_at',
            'created_by', 'current_mentee_count', 'remaining_capacity',
            # Oracle profile fields
            'employee_id', 'designation', 'business_unit', 'department',
            'location', 'band', 'essar_experience', 'qualifications',
            'profile_photo', 'profile_photo_url', 'has_profile_photo',
            'reporting_manager_name', 'reporting_manager_ecode',
            'linkedin_url'
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at', 'status',
            'employee_id', 'designation', 'business_unit', 'department',
            'location', 'band', 'essar_experience', 'qualifications',
            'profile_photo', 'profile_photo_url', 'has_profile_photo',
            'reporting_manager_name', 'reporting_manager_ecode',
        ]

    def get_current_mentee_count(self, obj):
        if isinstance(obj, dict):
            return 0
        return obj.get_current_mentee_count()

    def get_remaining_capacity(self, obj):
        if isinstance(obj, dict):
            return 0
        return obj.get_remaining_capacity()

    def validate_linkedin_url(self, value):
        if not value or value.strip() == '':
            return None
        url = value.strip()
        from django.core.validators import URLValidator
        from django.core.exceptions import ValidationError
        validator = URLValidator()
        try:
            validator(url)
            return url
        except ValidationError:
            raise serializers.ValidationError(
                'Please enter a valid URL format (e.g., https://www.linkedin.com/in/yourprofile)'
            )

    def get_profile_photo_url(self, obj):
        if isinstance(obj, dict):
            return None
        path = obj.profile_photo or (obj.user and obj.user.profile_photo)
        return _photo_url(self.context.get('request'), path)

    def get_has_profile_photo(self, obj):
        if isinstance(obj, dict):
            return False
        return bool(obj.profile_photo or (obj.user and obj.user.profile_photo))





class MenteeSerializer(serializers.ModelSerializer):
    """Serializer for Mentee model."""
    user = UserSerializer(read_only=True)
    user_id = serializers.PrimaryKeyRelatedField(queryset=User.objects.all(), write_only=True, source='user')
    program_title = serializers.CharField(source='program.title', read_only=True)
    profile_photo_url = serializers.SerializerMethodField()
    has_profile_photo = serializers.SerializerMethodField()

    class Meta:
        model = Mentee
        fields = [
            'id', 'user', 'user_id', 'program', 'program_title',
            'skills', 'about_me', 'learning_goals', 'status',
            'is_active', 'enrolled_at', 'updated_at',
            # Oracle profile fields
            'employee_id', 'designation', 'business_unit', 'department',
            'location', 'band', 'essar_experience', 'qualifications',
            'profile_photo', 'profile_photo_url', 'has_profile_photo',
            'reporting_manager_name', 'reporting_manager_ecode',
            'linkedin_url'
        ]
        read_only_fields = [
            'id', 'enrolled_at', 'updated_at', 'status',
            'employee_id', 'designation', 'business_unit', 'department',
            'location', 'band', 'essar_experience', 'qualifications',
            'profile_photo', 'profile_photo_url', 'has_profile_photo',
            'reporting_manager_name', 'reporting_manager_ecode',
        ]

    def get_profile_photo_url(self, obj):
        path = obj.profile_photo or (obj.user and obj.user.profile_photo)
        return _photo_url(self.context.get('request'), path)

    def get_has_profile_photo(self, obj):
        return bool(obj.profile_photo or (obj.user and obj.user.profile_photo))


class MentorSelectionSerializer(serializers.ModelSerializer):
    """Serializer for MentorSelection model."""
    mentee_name = serializers.CharField(source='mentee.user.name', read_only=True)
    mentor_name = serializers.CharField(source='mentor.user.name', read_only=True)
    mentor_designation = serializers.CharField(source='mentor.user.designation', read_only=True)
    mentor_department = serializers.CharField(source='mentor.user.department', read_only=True)
    
    class Meta:
        model = MentorSelection
        fields = [
            'id', 'mentee', 'mentee_name', 'mentor', 'mentor_name',
            'mentor_designation', 'mentor_department', 'points_allocated',
            'learning_goals', 'source', 'submitted_at'
        ]
        read_only_fields = ['id', 'submitted_at']


class MentorNominationRequestSerializer(serializers.ModelSerializer):
    """HR view: mentee-requested mentor nominations pending approval."""
    mentee = MenteeSerializer(read_only=True)
    mentor = MentorSerializer(read_only=True)
    mentee_name = serializers.CharField(source='mentee.user.name', read_only=True)
    mentee_employee_code = serializers.CharField(source='mentee.user.employee_code', read_only=True)
    mentor_name = serializers.CharField(source='mentor.user.name', read_only=True)
    mentor_employee_code = serializers.CharField(source='mentor.user.employee_code', read_only=True)
    mentor_status = serializers.CharField(source='mentor.status', read_only=True)
    rejected_by_name = serializers.SerializerMethodField()
    
    def get_rejected_by_name(self, obj):
        """Get rejected by name, handling None values."""
        if hasattr(obj, 'rejected_by') and obj.rejected_by:
            return obj.rejected_by.name
        return None

    class Meta:
        model = MentorSelection
        fields = [
            'id',
            'source',
            'points_allocated',
            'learning_goals',
            'submitted_at',
            'mentee',
            'mentor',
            'mentee_name',
            'mentee_employee_code',
            'mentor_name',
            'mentor_employee_code',
            'mentor_status',
            'rejected_at',
            'rejection_reason',
            'rejected_by',
            'rejected_by_name',
        ]
        read_only_fields = fields


class MentorMenteePairingSerializer(serializers.ModelSerializer):
    """Serializer for MentorMenteePairing model."""
    mentor_name = serializers.CharField(source='mentor.user.name', read_only=True)
    mentor_designation = serializers.CharField(source='mentor.user.designation', read_only=True)
    mentor_department = serializers.CharField(source='mentor.user.department', read_only=True)
    mentor_business_unit = serializers.CharField(source='mentor.user.business_unit', read_only=True)
    mentee_name = serializers.CharField(source='mentee.user.name', read_only=True)
    mentee_designation = serializers.CharField(source='mentee.user.designation', read_only=True)
    mentee_department = serializers.CharField(source='mentee.user.department', read_only=True)
    mentee_business_unit = serializers.CharField(source='mentee.user.business_unit', read_only=True)
    program_title = serializers.CharField(source='program.title', read_only=True)
    learning_goals = serializers.SerializerMethodField()
    
    class Meta:
        model = MentorMenteePairing
        fields = [
            'id', 'mentor', 'mentor_name', 'mentor_designation', 'mentor_department', 'mentor_business_unit',
            'mentee', 'mentee_name', 'mentee_designation', 'mentee_department', 'mentee_business_unit',
            'program', 'program_title', 'points_allocated', 'status',
            'decline_reason', 'is_manual_allocation', 'is_published',
            'created_at', 'updated_at', 'accepted_at', 'declined_at', 'published_at',
            'learning_goals'
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at', 'accepted_at', 'declined_at', 'published_at'
        ]
    
    def get_learning_goals(self, obj):
        """Get learning goals from the related MentorSelection."""
        try:
            # Use prefetched mentor_selections if the queryset used prefetch_related
            for sel in obj.mentee.mentor_selections.all():
                if sel.mentor_id == obj.mentor_id:
                    return sel.learning_goals
        except Exception:
            pass
        return None


class LoginSerializer(serializers.Serializer):
    """Serializer for LDAP authentication."""
    user_id = serializers.CharField()
    password = serializers.CharField(write_only=True, required=False)
    
    def validate(self, attrs):
        user_id = attrs.get('user_id')
        password = attrs.get('password')
        
        if user_id and password:
            # LDAP authentication will be handled in the view
            return attrs
        else:
            raise serializers.ValidationError('Must include "user_id" and "password".')


class OTPRequestSerializer(serializers.Serializer):
    """Serializer for OTP request."""
    email = serializers.EmailField()
    
    def validate_email(self, value):
        """Validate email format."""
        if not value:
            raise serializers.ValidationError('Email is required.')
        return value.lower().strip()


class OTPVerifySerializer(serializers.Serializer):
    """Serializer for OTP verification."""
    email = serializers.EmailField()
    otp_code = serializers.CharField(max_length=6, min_length=6)
    
    def validate(self, attrs):
        email = attrs.get('email')
        otp_code = attrs.get('otp_code')
        
        if not email or not otp_code:
            raise serializers.ValidationError('Email and OTP code are required.')
        
        if not otp_code.isdigit():
            raise serializers.ValidationError('OTP code must be numeric.')
        
        return attrs


class ContactSerializer(serializers.ModelSerializer):
    """Serializer for Contact model."""
    
    class Meta:
        model = Contact
        fields = ['id', 'name', 'phone_number', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class NotificationSerializer(serializers.ModelSerializer):
    """Serializer for Notification model."""
    notification_type_display = serializers.CharField(source='get_notification_type_display', read_only=True)
    pairing_id = serializers.IntegerField(source='pairing.id', read_only=True, allow_null=True)
    mentor_selection_id = serializers.IntegerField(source='mentor_selection.id', read_only=True, allow_null=True)
    
    class Meta:
        model = Notification
        fields = [
            'id', 'notification_type', 'notification_type_display', 'title', 'message',
            'is_read', 'read_at', 'pairing_id', 'mentor_selection_id', 'created_at'
        ]
        read_only_fields = ['id', 'created_at', 'read_at']


class UserNotificationSettingsSerializer(serializers.ModelSerializer):
    """Serializer for UserNotificationSettings model."""
    class Meta:
        model = UserNotificationSettings
        fields = [
            'id', 'email_notifications_enabled', 'in_app_notifications_enabled',
            'email_hr_assign_mentee', 'email_mentee_submits',
            'email_pairing_published_mentee', 'email_pairing_published_mentor',
            'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class EmailTemplateSerializer(serializers.ModelSerializer):
    """Serializer for EmailTemplate model."""
    template_type_display = serializers.CharField(source='get_template_type_display', read_only=True)
    
    class Meta:
        model = EmailTemplate
        fields = [
            'id', 'template_type', 'template_type_display', 'subject',
            'body_html', 'body_text', 'is_active', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'template_type']


class UserListSerializer(serializers.ModelSerializer):
    """Lightweight Serializer for User model (list view). Excludes role to avoid 2 DB queries per row."""

    class Meta:
        model = User
        fields = [
            'id', 'name', 'employee_code', 'alias', 'email', 'contact_no',
            'is_active', 'employee_id', 'designation', 'business_unit',
            'department', 'location', 'band', 'essar_experience',
            'qualifications', 'reporting_manager_name', 'reporting_manager_ecode',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at']


class MentorListSerializer(serializers.ModelSerializer):
    """Lightweight Serializer for Mentor model (list view). Excludes profile_photo_base64 for performance; use has_profile_photo + /api/mentors/{id}/photo/ for images."""
    user = UserListSerializer(read_only=True)
    program_title = serializers.CharField(source='program.title', read_only=True)
    current_mentee_count = serializers.SerializerMethodField()
    remaining_capacity = serializers.SerializerMethodField()
    has_profile_photo = serializers.SerializerMethodField()

    class Meta:
        model = Mentor
        fields = [
            'id', 'user', 'program', 'program_title',
            'skills', 'major_achievements', 'status', 'is_active',
            'is_published', 'is_live', 'created_at', 'updated_at',
            'created_by', 'current_mentee_count', 'remaining_capacity',
            # Oracle profile fields
            'employee_id', 'designation', 'business_unit', 'department',
            'location', 'band', 'essar_experience', 'qualifications',
            'reporting_manager_name', 'reporting_manager_ecode',
            'has_profile_photo', 'linkedin_url'
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'status', 'has_profile_photo']

    def get_current_mentee_count(self, obj):
        if isinstance(obj, dict):
            return 0
        # Use annotation from queryset if available (avoids per-row DB query)
        if hasattr(obj, 'accepted_pairing_count'):
            return obj.accepted_pairing_count
        return obj.get_current_mentee_count()

    def get_remaining_capacity(self, obj):
        if isinstance(obj, dict):
            return 0
        # Use annotation from queryset if available (avoids per-row DB query)
        if hasattr(obj, 'accepted_pairing_count'):
            return obj.program.max_mentee_per_mentor - obj.accepted_pairing_count
        return obj.get_remaining_capacity()

    def get_has_profile_photo(self, obj):
        if isinstance(obj, dict):
            return False
        return bool(obj.profile_photo or (obj.user and obj.user.profile_photo))


class MenteeListSerializer(serializers.ModelSerializer):
    """Lightweight Serializer for Mentee model (list view). Uses photo URL endpoint instead of base64."""
    user = UserListSerializer(read_only=True, allow_null=True)
    program_title = serializers.SerializerMethodField()
    profile_photo_url = serializers.SerializerMethodField()
    has_profile_photo = serializers.SerializerMethodField()

    class Meta:
        model = Mentee
        fields = [
            'id', 'user', 'program', 'program_title',
            'skills', 'about_me', 'learning_goals', 'status',
            'is_active', 'enrolled_at', 'updated_at',
            # Oracle profile fields
            'employee_id', 'designation', 'business_unit', 'department',
            'location', 'band', 'essar_experience', 'qualifications',
            'reporting_manager_name', 'reporting_manager_ecode',
            'profile_photo_url', 'has_profile_photo', 'linkedin_url'
        ]
        read_only_fields = ['id', 'enrolled_at', 'updated_at', 'status', 'profile_photo_url', 'has_profile_photo']

    def get_program_title(self, obj):
        try:
            return obj.program.title if obj.program_id and obj.program else None
        except Exception:
            return None

    def get_profile_photo_url(self, obj):
        try:
            path = obj.profile_photo or (obj.user and obj.user.profile_photo)
            return _photo_url(self.context.get('request'), path)
        except Exception:
            return None

    def get_has_profile_photo(self, obj):
        try:
            return bool(obj.profile_photo or (obj.user and obj.user.profile_photo))
        except Exception:
            return False


class EmployeeSerializer(serializers.ModelSerializer):
    """Serializer for Employee (central employee data)."""
    class Meta:
        model = Employee
        fields = [
            'id', 'employee_code', 'employee_id', 'employee_name', 'username',
            'assignment_type', 'action_code', 'action_of_date', 'date_of_joining',
            'enterprise_hire_date', 'essar_company', 'employee_group',
            'business_unit', 'department', 'designation', 'band', 'location_name',
            'company_state', 'company_address', 'company_country', 'company_city', 'postal_code',
            'essar_experience', 'work_email', 'personal_email', 'mobile_number',
            'reporting_manager_name', 'reporting_manager_ecode', 'qualification_dtl',
            'blood_group', 'emergency_contact_name', 'emergency_contact_number', 'relationship',
            'data_source', 'last_synced_at', 'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']

