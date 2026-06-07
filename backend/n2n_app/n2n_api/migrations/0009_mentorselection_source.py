from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('n2n_api', '0008_otp'),
    ]

    operations = [
        migrations.AddField(
            model_name='mentorselection',
            name='source',
            field=models.CharField(
                choices=[
                    ('DIRECTORY', 'Available Mentors Directory'),
                    ('FIND_MY_MENTOR', 'Find My Mentor (Manual Search)'),
                ],
                db_index=True,
                default='DIRECTORY',
                max_length=20,
            ),
        ),
    ]

