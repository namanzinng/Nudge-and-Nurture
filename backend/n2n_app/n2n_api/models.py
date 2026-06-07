from django.db import models
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.validators import MinValueValidator, MaxValueValidator


class UserManager(BaseUserManager):
    def create_user(self, employee_code, email, password=None, **extra_fields):
        if not employee_code:
            raise ValueError('The Employee Code must be set')
        email = self.normalize_email(email)
        user = self.model(employee_code=employee_code, email=email, **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, employee_code, email, password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        return self.create_user(employee_code, email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    """User model for HR, Mentor, Mentee, and Employee roles."""
    ROLE_CHOICES = [
        ('HR', 'HR Admin'),
        ('MENTOR', 'Mentor'),
        ('MENTEE', 'Mentee'),
        ('EMPLOYEE', 'Employee'),
    ]
    
    AUTH_TYPE_CHOICES = [
        ('LOCAL', 'Local'),
        ('AD', 'Active Directory'),
    ]
    
    id = models.AutoField(primary_key=True)
    name = models.CharField(max_length=255)
    employee_code = models.CharField(max_length=50, unique=True)
    alias = models.CharField(max_length=100, unique=True)
    email = models.EmailField(unique=True)
    contact_no = models.CharField(max_length=20, blank=True, null=True)
    auth_type = models.CharField(max_length=10, choices=AUTH_TYPE_CHOICES, default='LOCAL', help_text="Authentication type: Local or Active Directory")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='created_users')
    
    # Oracle Employee Profile fields (from API)
    employee_id = models.CharField(max_length=50, blank=True, null=True)
    designation = models.CharField(max_length=255, blank=True, null=True)
    business_unit = models.CharField(max_length=255, blank=True, null=True)
    department = models.CharField(max_length=255, blank=True, null=True)
    location = models.CharField(max_length=255, blank=True, null=True)
    band = models.CharField(max_length=50, blank=True, null=True)
    essar_experience = models.DecimalField(max_digits=5, decimal_places=2, blank=True, null=True)
    qualifications = models.TextField(blank=True, null=True)
    profile_photo = models.CharField(max_length=500, blank=True, null=True)
    reporting_manager_name = models.CharField(max_length=255, blank=True, null=True)
    reporting_manager_ecode = models.CharField(max_length=50, blank=True, null=True)
    
    is_staff = models.BooleanField(default=False)
    is_superuser = models.BooleanField(default=False)
    
    objects = UserManager()
    
    USERNAME_FIELD = 'employee_code'
    REQUIRED_FIELDS = ['email', 'name']
    
    class Meta:
        db_table = 'users'
        ordering = ['-created_at']
    
    @property
    def username(self):
        """Alias for employee_code to support Django admin compatibility."""
        return self.employee_code
    
    @username.setter
    def username(self, value):
        """Setter for username to support Django admin compatibility."""
        self.employee_code = value
    
    def __str__(self):
        return f"{self.name} ({self.employee_code})"
    
    def get_role(self):
        """Determine primary user role (for backward compatibility)."""
        roles = self.get_roles()
        # Return priority: HR > MENTOR > MENTEE > EMPLOYEE
        if 'HR' in roles:
            return 'HR'
        elif 'MENTOR' in roles:
            return 'MENTOR'
        elif 'MENTEE' in roles:
            return 'MENTEE'
        return 'EMPLOYEE'
    
    def get_roles(self):
        """
        Determine all user roles based on active status in related tables.
        
        IMPORTANT: Mentor role is ONLY assigned when:
        1. User has a Mentor record with status='PUBLISHED' (published by HR), OR
        2. HR approves a "Find My Mentor" nomination (which publishes the mentor)
        
        Mentor role is NOT assigned based on:
        - mentor_grades in Program (this field is only used for validation when mentees search for mentors)
        - User's band matching eligible mentor grades
        - Any automatic eligibility checks
        
        Only explicit publication/approval by HR assigns the MENTOR role.
        """
        roles = []
        try:
            # Check if user is HR (staff only)
            if self.is_staff:
                roles.append('HR')
            
            # Check if user is a Mentor - only published mentors are considered active
            # NOTE: This checks Mentor.status='PUBLISHED', NOT mentor_grades eligibility
            if Mentor.objects.filter(user=self, status='PUBLISHED').exists():
                roles.append('MENTOR')
            
            # Check if user is a Mentee
            if Mentee.objects.filter(user=self, is_active=True).exists():
                roles.append('MENTEE')
            
            # If no specific roles, user is an EMPLOYEE
            if not roles:
                roles.append('EMPLOYEE')
                
        except Exception as e:
            # If tables don't exist yet, return default based on staff status
            import structlog
            logger = structlog.get_logger(__name__)
            logger.warning("role_determination_exception", error=str(e), user_id=self.id)
            if self.is_staff:
                roles.append('HR')
            else:
                roles.append('EMPLOYEE')
        
        return roles


class Program(models.Model):
    """Mentorship Program model."""
    title = models.CharField(max_length=255)
    description = models.TextField()
    start_date = models.DateField()
    end_date = models.DateField()
    mentor_grades = models.JSONField(default=list, help_text="List of eligible mentor bands/grades")
    mentee_grades = models.JSONField(default=list, help_text="List of eligible mentee bands/grades")
    token_points = models.IntegerField(default=100, validators=[MinValueValidator(1)], 
                                      help_text="Points given to Mentee to select Mentor")
    max_points_per_mentor = models.IntegerField(default=60, validators=[MinValueValidator(1)],
                                                help_text="Maximum points a mentee can allocate to one mentor")
    max_mentor_selection = models.IntegerField(default=3, validators=[MinValueValidator(1)],
                                              help_text="Maximum mentors a mentee can select")
    max_mentee_per_mentor = models.IntegerField(default=2, validators=[MinValueValidator(1)],
                                               help_text="Maximum mentees under one mentor")
    allow_extra_mentee_pairings = models.BooleanField(default=False,
                                                      help_text="Allow HR to assign mentees even if mentor is at capacity")
    allow_reassignment = models.BooleanField(default=False,
                                            help_text="Allow HR to reassign or unassign mentees from mentors")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='created_programs')
    
    class Meta:
        db_table = 'programs'
        ordering = ['-created_at']
    
    def __str__(self):
        return self.title
    
    def save(self, *args, **kwargs):
        # Ensure only one active program exists
        if self.is_active:
            Program.objects.filter(is_active=True).exclude(pk=self.pk).update(is_active=False)
        super().save(*args, **kwargs)


class Mentor(models.Model):
    """Mentor profile model."""
    STATUS_CHOICES = [
        ('NOMINATED', 'Nominated'),  # When HR adds mentors
        ('PUBLISHED', 'Published'),  # When HR publishes the record
    ]
    
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='mentor_profile')
    program = models.ForeignKey(Program, on_delete=models.CASCADE, related_name='mentors')
    skills = models.TextField(blank=True, null=True, help_text="Comma-separated or JSON list of skills")
    major_achievements = models.TextField(blank=True, null=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='NOMINATED')
    # Deprecated fields - kept for migration compatibility, use status instead
    is_active = models.BooleanField(default=True, help_text="DEPRECATED: Use status='PUBLISHED' instead")
    is_published = models.BooleanField(default=False, help_text="DEPRECATED: Use status='PUBLISHED' instead")
    is_live = models.BooleanField(default=False, help_text="DEPRECATED: Use status field instead")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, related_name='nominated_mentors')
    
    # Oracle Employee Profile fields (saved when mentor is created)
    employee_id = models.CharField(max_length=50, blank=True, null=True)
    designation = models.CharField(max_length=255, blank=True, null=True)
    business_unit = models.CharField(max_length=255, blank=True, null=True)
    department = models.CharField(max_length=255, blank=True, null=True)
    location = models.CharField(max_length=255, blank=True, null=True)
    band = models.CharField(max_length=50, blank=True, null=True)
    essar_experience = models.DecimalField(max_digits=5, decimal_places=2, blank=True, null=True)
    qualifications = models.TextField(blank=True, null=True)
    profile_photo = models.CharField(max_length=500, blank=True, null=True)
    reporting_manager_name = models.CharField(max_length=255, blank=True, null=True)
    reporting_manager_ecode = models.CharField(max_length=50, blank=True, null=True)
    linkedin_url = models.URLField(max_length=500, blank=True, null=True, help_text="LinkedIn profile URL (optional)")
    
    class Meta:
        db_table = 'mentors'
        ordering = ['-created_at']
        unique_together = ['user', 'program']
    
    def __str__(self):
        return f"{self.user.name} - {self.program.title}"
    
    def save(self, *args, **kwargs):
        # Validation: User cannot be a Mentee if they are a Mentor
        if Mentee.objects.filter(user=self.user, is_active=True).exists():
             raise ValueError("Role Conflict: User cannot be a Mentor and Mentee simultaneously.")
        super().save(*args, **kwargs)
    
    def get_current_mentee_count(self):
        """Get current number of accepted mentees."""
        return MentorMenteePairing.objects.filter(
            mentor=self,
            status='ACCEPTED'
        ).count()
    
    def get_remaining_capacity(self):
        """Get remaining capacity for mentees."""
        return self.program.max_mentee_per_mentor - self.get_current_mentee_count()


class Mentee(models.Model):
    """Mentee profile and enrollment model."""
    STATUS_CHOICES = [
        ('ENROLLED', 'Enrolled'),
        ('PROFILE_COMPLETE', 'Profile Complete'),
        ('MENTOR_SELECTED', 'Mentor Selected'),
        ('PAIRED', 'Paired'),
    ]
    
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='mentee_profile')
    program = models.ForeignKey(Program, on_delete=models.CASCADE, related_name='mentees')
    skills = models.TextField(blank=True, null=True)
    about_me = models.TextField(blank=True, null=True)
    learning_goals = models.TextField(blank=True, null=True, max_length=300)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='ENROLLED')
    is_active = models.BooleanField(default=True)
    enrolled_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    # Oracle Employee Profile fields (saved when mentee enrolls)
    employee_id = models.CharField(max_length=50, blank=True, null=True)
    designation = models.CharField(max_length=255, blank=True, null=True)
    business_unit = models.CharField(max_length=255, blank=True, null=True)
    department = models.CharField(max_length=255, blank=True, null=True)
    location = models.CharField(max_length=255, blank=True, null=True)
    band = models.CharField(max_length=50, blank=True, null=True)
    essar_experience = models.DecimalField(max_digits=5, decimal_places=2, blank=True, null=True)
    qualifications = models.TextField(blank=True, null=True)
    profile_photo = models.CharField(max_length=500, blank=True, null=True)
    reporting_manager_name = models.CharField(max_length=255, blank=True, null=True)
    reporting_manager_ecode = models.CharField(max_length=50, blank=True, null=True)
    linkedin_url = models.URLField(max_length=500, blank=True, null=True, help_text="LinkedIn profile URL (optional)")
    
    class Meta:
        db_table = 'mentees'
        ordering = ['-enrolled_at']
        unique_together = ['user', 'program']
    
    def __str__(self):
        return f"{self.user.name} - {self.program.title}"

    def save(self, *args, **kwargs):
        # Validation: User cannot be a Mentor if they are a Mentee
        if Mentor.objects.filter(user=self.user, status='PUBLISHED').exists():
             raise ValueError("Role Conflict: User cannot be a Mentee and Mentor simultaneously.")
        super().save(*args, **kwargs)


class MentorSelection(models.Model):
    """Mentee's mentor selection with points allocation."""
    SOURCE_CHOICES = [
        ('DIRECTORY', 'Available Mentors Directory'),
        ('FIND_MY_MENTOR', 'Find My Mentor (Manual Search)'),
    ]

    mentee = models.ForeignKey(Mentee, on_delete=models.CASCADE, related_name='mentor_selections')
    mentor = models.ForeignKey(Mentor, on_delete=models.CASCADE, related_name='mentee_selections')
    points_allocated = models.IntegerField(validators=[MinValueValidator(1), MaxValueValidator(100)])
    learning_goals = models.TextField(max_length=300, help_text="Learning goals for this specific mentor")
    # Tracks which UI/flow created this selection (used for restrictions and HR approvals)
    source = models.CharField(max_length=20, choices=SOURCE_CHOICES, default='DIRECTORY', db_index=True)
    submitted_at = models.DateTimeField(auto_now_add=True)
    # Rejection tracking fields
    rejected_at = models.DateTimeField(blank=True, null=True, help_text="Timestamp when this nomination was rejected by HR")
    rejection_reason = models.TextField(max_length=500, blank=True, null=True, help_text="Reason for rejection provided by HR")
    rejected_by = models.ForeignKey(User, on_delete=models.SET_NULL, null=True, blank=True, related_name='rejected_nominations', help_text="HR user who rejected this nomination")
    
    class Meta:
        db_table = 'mentor_selections'
        ordering = ['-points_allocated', 'submitted_at']
        unique_together = ['mentee', 'mentor']
    
    def __str__(self):
        return f"{self.mentee.user.name} -> {self.mentor.user.name} ({self.points_allocated} pts)"


class MentorMenteePairing(models.Model):
    """Mentor-Mentee pairing after matching engine."""
    STATUS_CHOICES = [
        ('DRAFT', 'Draft'),
        ('PENDING', 'Pending Mentor Acceptance'),
        ('ACCEPTED', 'Accepted'),
        ('DECLINED', 'Declined'),
    ]
    
    mentor = models.ForeignKey(Mentor, on_delete=models.CASCADE, related_name='pairings')
    mentee = models.ForeignKey(Mentee, on_delete=models.CASCADE, related_name='pairings')
    program = models.ForeignKey(Program, on_delete=models.CASCADE, related_name='pairings')
    points_allocated = models.IntegerField(default=0, help_text="Points allocated by mentee")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='DRAFT')
    decline_reason = models.TextField(max_length=100, blank=True, null=True)
    is_manual_allocation = models.BooleanField(default=False, help_text="Manually allocated by HR")
    is_published = models.BooleanField(default=False, help_text="Published to mentee by HR")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    accepted_at = models.DateTimeField(blank=True, null=True)
    declined_at = models.DateTimeField(blank=True, null=True)
    published_at = models.DateTimeField(blank=True, null=True)
    
    class Meta:
        db_table = 'mentor_mentee_pairings'
        ordering = ['-points_allocated', 'created_at']
        unique_together = ['mentor', 'mentee', 'program']
    
    def __str__(self):
        return f"{self.mentor.user.name} <-> {self.mentee.user.name} ({self.status})"


# Keep the Contact model for backward compatibility
class Contact(models.Model):
    """Simple model to store name and phone number."""
    name = models.CharField(max_length=200)
    phone_number = models.CharField(max_length=20)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'contacts'
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.name} - {self.phone_number}"


class OTP(models.Model):
    """Model to store OTP for email-based authentication."""
    email = models.EmailField(db_index=True)
    otp_code = models.CharField(max_length=6)
    ip_address = models.GenericIPAddressField(null=True, blank=True, help_text="IP address of the requester")
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    is_used = models.BooleanField(default=False)
    attempts = models.IntegerField(default=0, help_text="Number of verification attempts")
    
    class Meta:
        db_table = 'otps'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['email', 'is_used']),
            models.Index(fields=['ip_address', 'created_at']),
        ]
    
    def __str__(self):
        return f"OTP for {self.email} - {self.otp_code}"
    
    def is_expired(self):
        """Check if OTP has expired."""
        from django.utils import timezone
        return timezone.now() > self.expires_at
    
    def is_valid(self):
        """Check if OTP is valid (not used and not expired)."""
        return not self.is_used and not self.is_expired()


class EmailTemplate(models.Model):
    """Email template for notifications."""
    TEMPLATE_TYPE_CHOICES = [
        ('HR_ASSIGN_MENTEE_TO_MENTOR', 'HR Assigns Mentee to Mentor'),
        ('MENTEE_SUBMITS_SELECTION', 'Mentee Submits Selection'),
        ('HR_PUBLISHES_PAIRING_MENTEE', 'HR Publishes Pairing - Mentee Notification'),
        ('HR_PUBLISHES_PAIRING_MENTOR', 'HR Publishes Pairing - Mentor Notification'),
        ('HR_REMOVES_MENTEE_FROM_MENTOR', 'HR Removes Mentee from Mentor'),
    ]
    
    template_type = models.CharField(max_length=50, choices=TEMPLATE_TYPE_CHOICES, unique=True)
    subject = models.CharField(max_length=255, help_text="Email subject template (supports variables)")
    body_html = models.TextField(help_text="HTML email body template (supports variables)")
    body_text = models.TextField(help_text="Plain text email body template (supports variables)")
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        db_table = 'email_templates'
        ordering = ['template_type']
    
    def __str__(self):
        return f"{self.get_template_type_display()}"


class UserNotificationSettings(models.Model):
    """User notification preferences."""
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='notification_settings')
    email_notifications_enabled = models.BooleanField(default=True, help_text="Enable email notifications")
    in_app_notifications_enabled = models.BooleanField(default=True, help_text="Enable in-app notifications")
    # Per-type email notification settings
    email_hr_assign_mentee = models.BooleanField(default=True, help_text="Email when HR assigns mentee to mentor")
    email_mentee_submits = models.BooleanField(default=True, help_text="Email when mentee submits selection")
    email_pairing_published_mentee = models.BooleanField(default=True, help_text="Email when pairing published (mentee)")
    email_pairing_published_mentor = models.BooleanField(default=True, help_text="Email when pairing published (mentor)")
    email_hr_removes_mentee = models.BooleanField(default=True, help_text="Email when HR removes mentee from mentor")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    class Meta:
        db_table = 'user_notification_settings'
    
    def __str__(self):
        return f"Notification settings for {self.user.name}"


class Notification(models.Model):
    """In-app notification model."""
    NOTIFICATION_TYPE_CHOICES = [
        ('HR_ASSIGN_MENTEE_TO_MENTOR', 'HR Assigns Mentee to Mentor'),
        ('MENTEE_SUBMITS_SELECTION', 'Mentee Submits Selection'),
        ('HR_PUBLISHES_PAIRING_MENTEE', 'HR Publishes Pairing - Mentee Notification'),
        ('HR_PUBLISHES_PAIRING_MENTOR', 'HR Publishes Pairing - Mentor Notification'),
    ]
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='notifications')
    notification_type = models.CharField(max_length=50, choices=NOTIFICATION_TYPE_CHOICES)
    title = models.CharField(max_length=255)
    message = models.TextField()
    is_read = models.BooleanField(default=False)
    read_at = models.DateTimeField(null=True, blank=True)
    # Related objects (for linking to specific entities)
    pairing = models.ForeignKey('MentorMenteePairing', on_delete=models.CASCADE, null=True, blank=True, related_name='notifications')
    mentor_selection = models.ForeignKey('MentorSelection', on_delete=models.CASCADE, null=True, blank=True, related_name='notifications')
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        db_table = 'notifications'
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['user', 'is_read']),
            models.Index(fields=['user', 'created_at']),
        ]
    
    def __str__(self):
        return f"{self.title} - {self.user.name} ({'Read' if self.is_read else 'Unread'})"
    
    def mark_as_read(self):
        """Mark notification as read."""
        from django.utils import timezone
        self.is_read = True
        self.read_at = timezone.now()
        self.save()


class Employee(models.Model):
    """
    Central employee data table. Source of truth for employee master data
    (e.g. synced from Oracle/HR). Used for lookups and reporting.
    """
    DATA_SOURCE_CHOICES = [
        ('ORACLE', 'Oracle'),
        ('MANUAL', 'Manual'),
        ('IMPORT', 'Import'),
    ]

    # Primary identifier for deduplication (insert/update by employee_id only)
    employee_code = models.CharField(max_length=50, blank=True, null=True, db_index=True)
    employee_id = models.CharField(max_length=50, unique=True, blank=True, null=True, db_index=True)
    employee_name = models.CharField(max_length=255, blank=True, null=True)
    username = models.CharField(max_length=100, blank=True, null=True, db_index=True)

    # Assignment & status
    assignment_type = models.CharField(max_length=50, blank=True, null=True)
    action_code = models.CharField(max_length=50, blank=True, null=True)
    action_of_date = models.DateField(blank=True, null=True)
    date_of_joining = models.DateField(blank=True, null=True)
    enterprise_hire_date = models.DateField(blank=True, null=True)
    essar_company = models.CharField(max_length=255, blank=True, null=True)
    employee_group = models.CharField(max_length=100, blank=True, null=True)

    # Org structure
    business_unit = models.CharField(max_length=255, blank=True, null=True, db_index=True)
    department = models.CharField(max_length=255, blank=True, null=True, db_index=True)
    designation = models.CharField(max_length=255, blank=True, null=True)
    band = models.CharField(max_length=50, blank=True, null=True, db_index=True)
    location_name = models.CharField(max_length=255, blank=True, null=True)
    company_state = models.CharField(max_length=100, blank=True, null=True)
    company_address = models.TextField(blank=True, null=True)
    company_country = models.CharField(max_length=100, blank=True, null=True)
    company_city = models.CharField(max_length=100, blank=True, null=True)
    postal_code = models.CharField(max_length=20, blank=True, null=True)

    # Experience
    essar_experience = models.DecimalField(max_digits=5, decimal_places=2, blank=True, null=True)

    # Contact
    work_email = models.EmailField(blank=True, null=True, db_index=True)
    personal_email = models.EmailField(blank=True, null=True)
    mobile_number = models.CharField(max_length=20, blank=True, null=True)

    # Manager
    reporting_manager_name = models.CharField(max_length=255, blank=True, null=True)
    reporting_manager_ecode = models.CharField(max_length=50, blank=True, null=True)

    # Qualifications & other
    qualification_dtl = models.TextField(blank=True, null=True)
    blood_group = models.CharField(max_length=20, blank=True, null=True)
    emergency_contact_name = models.CharField(max_length=255, blank=True, null=True)
    emergency_contact_number = models.CharField(max_length=20, blank=True, null=True)
    relationship = models.CharField(max_length=100, blank=True, null=True, help_text="Relationship to emergency contact")

    # Tracking fields
    data_source = models.CharField(max_length=20, choices=DATA_SOURCE_CHOICES, default='ORACLE')
    last_synced_at = models.DateTimeField(blank=True, null=True, help_text="Last sync from source (e.g. Oracle)")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'employees'
        ordering = ['employee_name', 'employee_code']
        indexes = [
            models.Index(fields=['work_email']),
            models.Index(fields=['assignment_type']),
        ]

    def __str__(self):
        return f"{self.employee_name or 'Unknown'} ({self.employee_code})"
