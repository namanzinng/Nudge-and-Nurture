from django.db import migrations, models


class Migration(migrations.Migration):
    """
    Step 3 of 3: Drop the old BinaryField column and rename the new
    CharField so that profile_photo now stores a file path string.
    """

    dependencies = [
        ('n2n_api', '0017_migrate_binary_photos_to_files'),
    ]

    operations = [
        # Drop old binary columns
        migrations.RemoveField(model_name='user', name='profile_photo'),
        migrations.RemoveField(model_name='mentor', name='profile_photo'),
        migrations.RemoveField(model_name='mentee', name='profile_photo'),
        # Rename new path columns to profile_photo
        migrations.RenameField(model_name='user', old_name='profile_photo_path', new_name='profile_photo'),
        migrations.RenameField(model_name='mentor', old_name='profile_photo_path', new_name='profile_photo'),
        migrations.RenameField(model_name='mentee', old_name='profile_photo_path', new_name='profile_photo'),
    ]
