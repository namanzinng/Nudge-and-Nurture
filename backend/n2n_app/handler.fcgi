import os
import sys
import django.core.handlers.wsgi

os.environ['DJANGO_SETTINGS_MODULE'] = 'lms_app.settings'
sys.path.insert(0, os.path.dirname(__file__))

application = django.core.handlers.wsgi.WSGIHandler()
