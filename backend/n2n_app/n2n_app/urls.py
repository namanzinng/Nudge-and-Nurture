"""
URL configuration for lms_app project.
"""
from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from rest_framework.routers import DefaultRouter
from drf_spectacular.views import (
    SpectacularAPIView,
    SpectacularRedocView,
    SpectacularSwaggerView,
)
from n2n_api.views import (
    api_root, LoginView, OTPRequestView, OTPVerifyView, UserViewSet, ProgramViewSet, MentorViewSet,
    MenteeViewSet, MentorSelectionViewSet, MentorMenteePairingViewSet,
    ContactViewSet, NotificationViewSet, UserNotificationSettingsViewSet, EmailTemplateViewSet,
    EmployeeViewSet,
)

# Create a router and register our viewsets
router = DefaultRouter()
router.register(r'users', UserViewSet, basename='user')
router.register(r'programs', ProgramViewSet, basename='program')
router.register(r'mentors', MentorViewSet, basename='mentor')
router.register(r'mentees', MenteeViewSet, basename='mentee')
router.register(r'mentor-selections', MentorSelectionViewSet, basename='mentor-selection')
router.register(r'pairings', MentorMenteePairingViewSet, basename='pairing')
router.register(r'contacts', ContactViewSet, basename='contact')
router.register(r'notifications', NotificationViewSet, basename='notification')
router.register(r'notification-settings', UserNotificationSettingsViewSet, basename='notification-settings')
router.register(r'email-templates', EmailTemplateViewSet, basename='email-template')
router.register(r'employees', EmployeeViewSet, basename='employee')

urlpatterns = [
    path('', api_root, name='api-root'),
    path('admin/', admin.site.urls),
    # Authentication
    path('api/login/', LoginView.as_view(), name='login'),
    path('api/otp/request/', OTPRequestView.as_view(), name='otp-request'),
    path('api/otp/verify/', OTPVerifyView.as_view(), name='otp-verify'),
    # API endpoints
    path('api/', include(router.urls)),
    # Swagger/OpenAPI endpoints
    path('api/schema/', SpectacularAPIView.as_view(), name='schema'),
    path('api/docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('api/redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),
] + static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
