from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from .models import (
    User, Program, Mentor, Mentee,
    MentorSelection, MentorMenteePairing, Contact,
    Notification, EmailTemplate, UserNotificationSettings,
    Employee,
)


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ('name', 'employee_code', 'alias', 'email', 'auth_type', 'is_active', 'get_role', 'created_at')
    search_fields = ('name', 'employee_code', 'alias', 'email')
    list_filter = ('is_active', 'is_staff', 'is_superuser', 'auth_type', 'created_at')
    ordering = ('employee_code',)  # Override default ordering that uses 'username'
    fieldsets = (
        (None, {'fields': ('employee_code', 'password')}),
        ('Personal Info', {'fields': ('name', 'alias', 'email', 'contact_no', 'auth_type')}),
        ('Oracle Profile', {'fields': (
            'employee_id', 'designation', 'business_unit', 'department', 
            'location', 'band', 'essar_experience', 'qualifications',
            'reporting_manager_name', 'reporting_manager_ecode'
        )}),
        ('Permissions', {'fields': ('is_active', 'is_staff', 'is_superuser', 'groups', 'user_permissions')}),
        ('Important dates', {'fields': ('last_login', 'created_at')}),
    )
    add_fieldsets = (
        (None, {
            'classes': ('wide',),
            'fields': ('employee_code', 'email', 'name', 'password1', 'password2'),
        }),
    )
    readonly_fields = ('created_at', 'last_login')
    
    def get_role(self, obj):
        return obj.get_role()
    get_role.short_description = 'Role'
    
    def get_queryset(self, request):
        """Override to avoid username-related issues."""
        qs = super().get_queryset(request)
        return qs


@admin.register(Program)
class ProgramAdmin(admin.ModelAdmin):
    list_display = ('title', 'start_date', 'end_date', 'is_active', 'created_at')
    search_fields = ('title', 'description')
    list_filter = ('is_active', 'start_date', 'end_date', 'created_at')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(Mentor)
class MentorAdmin(admin.ModelAdmin):
    list_display = ('user', 'program', 'status', 'is_active', 'is_published', 'is_live', 'created_at')
    search_fields = ('user__name', 'user__employee_code', 'program__title')
    list_filter = ('status', 'is_active', 'is_published', 'is_live', 'program', 'created_at')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(Mentee)
class MenteeAdmin(admin.ModelAdmin):
    list_display = ('user', 'program', 'status', 'is_active', 'enrolled_at')
    search_fields = ('user__name', 'user__employee_code', 'program__title')
    list_filter = ('status', 'is_active', 'program', 'enrolled_at')
    readonly_fields = ('enrolled_at', 'updated_at')


@admin.register(MentorSelection)
class MentorSelectionAdmin(admin.ModelAdmin):
    list_display = ('mentee', 'mentor', 'points_allocated', 'submitted_at')
    search_fields = ('mentee__user__name', 'mentor__user__name')
    list_filter = ('submitted_at',)
    readonly_fields = ('submitted_at',)


@admin.register(MentorMenteePairing)
class MentorMenteePairingAdmin(admin.ModelAdmin):
    list_display = ('mentor', 'mentee', 'program', 'status', 'points_allocated', 'is_manual_allocation', 'created_at')
    search_fields = ('mentor__user__name', 'mentee__user__name', 'program__title')
    list_filter = ('status', 'is_manual_allocation', 'program', 'created_at')
    readonly_fields = ('created_at', 'updated_at', 'accepted_at', 'declined_at')


@admin.register(Contact)
class ContactAdmin(admin.ModelAdmin):
    list_display = ('name', 'phone_number', 'created_at', 'updated_at')
    search_fields = ('name', 'phone_number')
    list_filter = ('created_at',)


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ('user', 'notification_type', 'title', 'is_read', 'created_at')
    search_fields = ('user__name', 'user__email', 'title', 'message')
    list_filter = ('notification_type', 'is_read', 'created_at')
    readonly_fields = ('created_at', 'read_at')
    date_hierarchy = 'created_at'


@admin.register(EmailTemplate)
class EmailTemplateAdmin(admin.ModelAdmin):
    list_display = ('template_type', 'subject', 'is_active', 'created_at', 'updated_at')
    search_fields = ('template_type', 'subject')
    list_filter = ('is_active', 'template_type', 'created_at')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(UserNotificationSettings)
class UserNotificationSettingsAdmin(admin.ModelAdmin):
    list_display = ('user', 'email_notifications_enabled', 'in_app_notifications_enabled', 'created_at')
    search_fields = ('user__name', 'user__email')
    list_filter = ('email_notifications_enabled', 'in_app_notifications_enabled', 'created_at')
    readonly_fields = ('created_at', 'updated_at')


@admin.register(Employee)
class EmployeeAdmin(admin.ModelAdmin):
    list_display = ('employee_code', 'employee_name', 'work_email', 'department', 'business_unit', 'band', 'data_source', 'last_synced_at', 'created_at')
    search_fields = ('employee_code', 'employee_id', 'employee_name', 'username', 'work_email', 'personal_email', 'department', 'business_unit')
    list_filter = ('data_source', 'assignment_type', 'business_unit', 'department', 'band', 'created_at')
    readonly_fields = ('created_at', 'updated_at', 'last_synced_at')
    ordering = ('employee_name', 'employee_code')
    fieldsets = (
        (None, {'fields': ('employee_code', 'employee_id', 'employee_name', 'username', 'data_source')}),
        ('Assignment', {'fields': ('assignment_type', 'action_code', 'action_of_date', 'date_of_joining', 'enterprise_hire_date', 'essar_company', 'employee_group')}),
        ('Org structure', {'fields': ('business_unit', 'department', 'designation', 'band', 'location_name', 'company_state', 'company_address', 'company_country', 'company_city', 'postal_code')}),
        ('Experience & contact', {'fields': ('essar_experience', 'work_email', 'personal_email', 'mobile_number', 'reporting_manager_name', 'reporting_manager_ecode')}),
        ('Other', {'fields': ('qualification_dtl', 'blood_group', 'emergency_contact_name', 'emergency_contact_number', 'relationship')}),
        ('Tracking', {'fields': ('last_synced_at', 'created_at', 'updated_at')}),
    )
