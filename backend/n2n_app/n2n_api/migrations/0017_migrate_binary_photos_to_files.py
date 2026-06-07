import os
import sys
from django.db import migrations


def _detect_ext(binary_data: bytes) -> str:
    """Return file extension based on image magic bytes."""
    if binary_data[:4] == b'\x89PNG':
        return '.png'
    if binary_data[:3] == b'GIF':
        return '.gif'
    if binary_data[:2] == b'BM':
        return '.bmp'
    return '.jpg'  # default to JPEG


def migrate_binary_photos_to_files(apps, schema_editor):
    """
    Step 2 of 3: Read binary photo data from the old BinaryField columns,
    write each photo to media/photos/{employee_code}.ext, and store the
    relative path in the new profile_photo_path CharField.
    """
    from django.conf import settings

    photos_dir = os.path.join(settings.MEDIA_ROOT, 'photos')
    os.makedirs(photos_dir, exist_ok=True)

    ok_count = 0
    skip_count = 0
    fail_count = 0

    # ── Users ────────────────────────────────────────────────────────────────
    User = apps.get_model('n2n_api', 'User')
    for user in User.objects.exclude(profile_photo__isnull=True):
        try:
            binary = bytes(user.profile_photo)
            if not binary:
                skip_count += 1
                continue
            ext = _detect_ext(binary)
            filename = f"{user.employee_code}{ext}"
            with open(os.path.join(photos_dir, filename), 'wb') as f:
                f.write(binary)
            user.profile_photo_path = f"photos/{filename}"
            user.save(update_fields=['profile_photo_path'])
            ok_count += 1
        except Exception as e:
            fail_count += 1
            print(f"  [WARN] User {getattr(user, 'employee_code', '?')}: failed to migrate photo — {e}",
                  file=sys.stderr)

    # ── Mentors ───────────────────────────────────────────────────────────────
    Mentor = apps.get_model('n2n_api', 'Mentor')
    for mentor in Mentor.objects.select_related('user').exclude(profile_photo__isnull=True):
        try:
            binary = bytes(mentor.profile_photo)
            if not binary:
                skip_count += 1
                continue
            ext = _detect_ext(binary)
            filename = f"{mentor.user.employee_code}{ext}"
            filepath = os.path.join(photos_dir, filename)
            # Don't overwrite if the user's photo was already written for same employee
            if not os.path.exists(filepath):
                with open(filepath, 'wb') as f:
                    f.write(binary)
            mentor.profile_photo_path = f"photos/{filename}"
            mentor.save(update_fields=['profile_photo_path'])
            ok_count += 1
        except Exception as e:
            fail_count += 1
            ecode = getattr(getattr(mentor, 'user', None), 'employee_code', '?')
            print(f"  [WARN] Mentor (user {ecode}): failed to migrate photo — {e}",
                  file=sys.stderr)

    # ── Mentees ───────────────────────────────────────────────────────────────
    Mentee = apps.get_model('n2n_api', 'Mentee')
    for mentee in Mentee.objects.select_related('user').exclude(profile_photo__isnull=True):
        try:
            binary = bytes(mentee.profile_photo)
            if not binary:
                skip_count += 1
                continue
            ext = _detect_ext(binary)
            filename = f"{mentee.user.employee_code}{ext}"
            filepath = os.path.join(photos_dir, filename)
            if not os.path.exists(filepath):
                with open(filepath, 'wb') as f:
                    f.write(binary)
            mentee.profile_photo_path = f"photos/{filename}"
            mentee.save(update_fields=['profile_photo_path'])
            ok_count += 1
        except Exception as e:
            fail_count += 1
            ecode = getattr(getattr(mentee, 'user', None), 'employee_code', '?')
            print(f"  [WARN] Mentee (user {ecode}): failed to migrate photo — {e}",
                  file=sys.stderr)

    print(f"\n  Photo migration: {ok_count} saved, {skip_count} skipped (empty), "
          f"{fail_count} failed\n  Files written to: {photos_dir}")


def reverse_migration(apps, schema_editor):
    # Reversing this migration clears the path fields only;
    # the physical files are left in place (safe to keep).
    User = apps.get_model('n2n_api', 'User')
    User.objects.update(profile_photo_path=None)
    Mentor = apps.get_model('n2n_api', 'Mentor')
    Mentor.objects.update(profile_photo_path=None)
    Mentee = apps.get_model('n2n_api', 'Mentee')
    Mentee.objects.update(profile_photo_path=None)


class Migration(migrations.Migration):
    """
    Step 2 of 3: Convert existing binary photo data to physical files.
    """

    dependencies = [
        ('n2n_api', '0016_add_profile_photo_path_fields'),
    ]

    operations = [
        migrations.RunPython(migrate_binary_photos_to_files, reverse_migration),
    ]
