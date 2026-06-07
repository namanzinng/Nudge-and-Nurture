from django.db import migrations, models


class Migration(migrations.Migration):
    """
    Step 1 of 3: Add profile_photo_path CharField alongside the existing
    BinaryField in users, mentors, and mentees tables.
    SQL Server cannot ALTER a VARBINARY column to VARCHAR in-place, so we
    add the new column first, migrate data in the next step, then drop the
    old column in step 3.
    """

    dependencies = [
        ('n2n_api', '0015_employee_dedup_by_employee_id_only'),
    ]

    operations = [
        migrations.AddField(
            model_name='user',
            name='profile_photo_path',
            field=models.CharField(blank=True, max_length=500, null=True),
        ),
        migrations.AddField(
            model_name='mentor',
            name='profile_photo_path',
            field=models.CharField(blank=True, max_length=500, null=True),
        ),
        migrations.AddField(
            model_name='mentee',
            name='profile_photo_path',
            field=models.CharField(blank=True, max_length=500, null=True),
        ),
    ]
