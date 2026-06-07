"""
Management command to initialize default email templates.
"""
from django.core.management.base import BaseCommand
from n2n_api.models import EmailTemplate


class Command(BaseCommand):
    help = 'Initialize default email templates for notifications'

    def handle(self, *args, **options):
        templates = [
            {
                'template_type': 'HR_ASSIGN_MENTEE_TO_MENTOR',
                'subject': 'New Mentee Assigned - {{mentee_name}}',
                'body_html': '''
                <html>
                <body>
                    <h2>New Mentee Assigned</h2>
                    <p>Dear {{mentor_name}},</p>
                    <p>You have been assigned a new mentee in the Learning Management System.</p>
                    <h3>Mentee Details:</h3>
                    <ul>
                        <li><strong>Name:</strong> {{mentee_name}}</li>
                        <li><strong>Email:</strong> {{mentee_email}}</li>
                        <li><strong>Designation:</strong> {{mentee_designation}}</li>
                        <li><strong>Department:</strong> {{mentee_department}}</li>
                        <li><strong>Location:</strong> {{mentee_location}}</li>
                        <li><strong>Band:</strong> {{mentee_band}}</li>
                    </ul>
                    <h3>Learning Goals:</h3>
                    <p>{{learning_goals}}</p>
                    <p><strong>Program:</strong> {{program_name}}</p>
                    <p>Please log in to the LMS portal to view the complete mentee profile and start the mentoring relationship.</p>
                    <p>Best regards,<br>LMS Team</p>
                </body>
                </html>
                ''',
                'body_text': '''
New Mentee Assigned

Dear {{mentor_name}},

You have been assigned a new mentee in the Learning Management System.

Mentee Details:
- Name: {{mentee_name}}
- Email: {{mentee_email}}
- Designation: {{mentee_designation}}
- Department: {{mentee_department}}
- Location: {{mentee_location}}
- Band: {{mentee_band}}

Learning Goals:
{{learning_goals}}

Program: {{program_name}}

Please log in to the LMS portal to view the complete mentee profile and start the mentoring relationship.

Best regards,
LMS Team
                '''
            },
            {
                'template_type': 'MENTEE_SUBMITS_SELECTION',
                'subject': 'Mentee Selection Submitted - {{mentee_name}}',
                'body_html': '''
                <html>
                <body>
                    <h2>Mentee Selection Submitted</h2>
                    <p>Dear HR Team,</p>
                    <p>A mentee has submitted their mentor selections.</p>
                    <h3>Mentee Details:</h3>
                    <ul>
                        <li><strong>Name:</strong> {{mentee_name}}</li>
                        <li><strong>Email:</strong> {{mentee_email}}</li>
                        <li><strong>Employee Code:</strong> {{mentee_employee_code}}</li>
                        <li><strong>Designation:</strong> {{mentee_designation}}</li>
                        <li><strong>Department:</strong> {{mentee_department}}</li>
                    </ul>
                    <h3>Selected Mentors ({{total_mentors}}):</h3>
                    <pre>{{selected_mentors}}</pre>
                    <p><strong>Total Points Allocated:</strong> {{total_points}}</p>
                    <h3>Learning Goals:</h3>
                    <p>{{learning_goals}}</p>
                    <p><strong>Program:</strong> {{program_name}}</p>
                    <p>Please review the selections in the LMS portal.</p>
                    <p>Best regards,<br>LMS Team</p>
                </body>
                </html>
                ''',
                'body_text': '''
Mentee Selection Submitted

Dear HR Team,

A mentee has submitted their mentor selections.

Mentee Details:
- Name: {{mentee_name}}
- Email: {{mentee_email}}
- Employee Code: {{mentee_employee_code}}
- Designation: {{mentee_designation}}
- Department: {{mentee_department}}

Selected Mentors ({{total_mentors}}):
{{selected_mentors}}

Total Points Allocated: {{total_points}}

Learning Goals:
{{learning_goals}}

Program: {{program_name}}

Please review the selections in the LMS portal.

Best regards,
LMS Team
                '''
            },
            {
                'template_type': 'HR_PUBLISHES_PAIRING_MENTEE',
                'subject': 'Mentor Assigned - {{mentor_name}}',
                'body_html': '''
                <html>
                <body>
                    <h2>Mentor Assigned</h2>
                    <p>Dear {{mentee_name}},</p>
                    <p>Your mentor has been assigned in the Learning Management System.</p>
                    <h3>Mentor Details:</h3>
                    <ul>
                        <li><strong>Name:</strong> {{mentor_name}}</li>
                        <li><strong>Email:</strong> {{mentor_email}}</li>
                        <li><strong>Designation:</strong> {{mentor_designation}}</li>
                        <li><strong>Department:</strong> {{mentor_department}}</li>
                        <li><strong>Location:</strong> {{mentor_location}}</li>
                    </ul>
                    <p><strong>Points Allocated:</strong> {{points_allocated}}</p>
                    <p><strong>Program:</strong> {{program_name}}</p>
                    <p>Please log in to the LMS portal to view your mentor's profile and start your mentoring journey.</p>
                    <p>Best regards,<br>LMS Team</p>
                </body>
                </html>
                ''',
                'body_text': '''
Mentor Assigned

Dear {{mentee_name}},

Your mentor has been assigned in the Learning Management System.

Mentor Details:
- Name: {{mentor_name}}
- Email: {{mentor_email}}
- Designation: {{mentor_designation}}
- Department: {{mentor_department}}
- Location: {{mentor_location}}

Points Allocated: {{points_allocated}}
Program: {{program_name}}

Please log in to the LMS portal to view your mentor's profile and start your mentoring journey.

Best regards,
LMS Team
                '''
            },
            {
                'template_type': 'HR_PUBLISHES_PAIRING_MENTOR',
                'subject': 'Mentee Assigned - {{mentee_name}}',
                'body_html': '''
                <html>
                <body>
                    <h2>Mentee Assigned</h2>
                    <p>Dear {{mentor_name}},</p>
                    <p>A mentee has been assigned to you in the Learning Management System.</p>
                    <h3>Mentee Details:</h3>
                    <ul>
                        <li><strong>Name:</strong> {{mentee_name}}</li>
                        <li><strong>Email:</strong> {{mentee_email}}</li>
                        <li><strong>Designation:</strong> {{mentee_designation}}</li>
                        <li><strong>Department:</strong> {{mentee_department}}</li>
                        <li><strong>Location:</strong> {{mentee_location}}</li>
                        <li><strong>Band:</strong> {{mentee_band}}</li>
                    </ul>
                    <h3>Learning Goals:</h3>
                    <p>{{learning_goals}}</p>
                    <p><strong>Points Allocated:</strong> {{points_allocated}}</p>
                    <p><strong>Program:</strong> {{program_name}}</p>
                    <p>Please log in to the LMS portal to view the complete mentee profile and start the mentoring relationship.</p>
                    <p>Best regards,<br>LMS Team</p>
                </body>
                </html>
                ''',
                'body_text': '''
Mentee Assigned

Dear {{mentor_name}},

A mentee has been assigned to you in the Learning Management System.

Mentee Details:
- Name: {{mentee_name}}
- Email: {{mentee_email}}
- Designation: {{mentee_designation}}
- Department: {{mentee_department}}
- Location: {{mentee_location}}
- Band: {{mentee_band}}

Learning Goals:
{{learning_goals}}

Points Allocated: {{points_allocated}}
Program: {{program_name}}

Please log in to the LMS portal to view the complete mentee profile and start the mentoring relationship.

Best regards,
LMS Team
                '''
            },
            {
                'template_type': 'HR_REMOVES_MENTEE_FROM_MENTOR',
                'subject': 'Mentee Assignment Removed - {{mentee_name}}',
                'body_html': '''
                <html>
                <body>
                    <h2>Mentee Assignment Removed</h2>
                    <p>Dear {{mentor_name}},</p>
                    <p>The assignment of the following mentee has been removed from your mentor profile.</p>
                    <h3>Mentee Details:</h3>
                    <ul>
                        <li><strong>Name:</strong> {{mentee_name}}</li>
                        <li><strong>Email:</strong> {{mentee_email}}</li>
                        <li><strong>Designation:</strong> {{mentee_designation}}</li>
                        <li><strong>Department:</strong> {{mentee_department}}</li>
                    </ul>
                    <p><strong>Program:</strong> {{program_name}}</p>
                    <p>This mentee is no longer assigned to you. If you have any questions, please contact the HR team.</p>
                    <p>Best regards,<br>LMS Team</p>
                </body>
                </html>
                ''',
                'body_text': '''
Mentee Assignment Removed

Dear {{mentor_name}},

The assignment of the following mentee has been removed from your mentor profile.

Mentee Details:
- Name: {{mentee_name}}
- Email: {{mentee_email}}
- Designation: {{mentee_designation}}
- Department: {{mentee_department}}

Program: {{program_name}}

This mentee is no longer assigned to you. If you have any questions, please contact the HR team.

Best regards,
LMS Team
                '''
            },
        ]
        
        created_count = 0
        updated_count = 0
        
        for template_data in templates:
            template, created = EmailTemplate.objects.update_or_create(
                template_type=template_data['template_type'],
                defaults={
                    'subject': template_data['subject'],
                    'body_html': template_data['body_html'],
                    'body_text': template_data['body_text'],
                    'is_active': True
                }
            )
            
            if created:
                created_count += 1
                self.stdout.write(self.style.SUCCESS(f'Created template: {template.get_template_type_display()}'))
            else:
                updated_count += 1
                self.stdout.write(self.style.SUCCESS(f'Updated template: {template.get_template_type_display()}'))
        
        self.stdout.write(self.style.SUCCESS(
            f'\nCompleted: {created_count} created, {updated_count} updated'
        ))
