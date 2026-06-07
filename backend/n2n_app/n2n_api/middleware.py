"""
Custom middleware for error tracking, logging, and dev CORS.
"""
import structlog
import traceback
from django.utils.deprecation import MiddlewareMixin
from django.http import JsonResponse, HttpResponse
from django.conf import settings
from django.utils import timezone as django_tz

logger = structlog.get_logger(__name__)


class TimezoneMiddleware(MiddlewareMixin):
    """
    Activate the app timezone (IST) for each request so that datetime fields
    are serialized in IST in API responses. Data remains stored in UTC in the DB.
    """
    def process_request(self, request):
        tz_name = getattr(settings, 'TIME_ZONE', 'Asia/Kolkata')
        try:
            from zoneinfo import ZoneInfo
            django_tz.activate(ZoneInfo(tz_name))
        except ImportError:
            import pytz
            django_tz.activate(pytz.timezone(tz_name))
        return None


def _is_local_origin(origin):
    """True if origin is localhost or 127.0.0.1 (any port)."""
    if not origin or not isinstance(origin, str):
        return False
    return origin.startswith('http://localhost:') or origin.startswith('http://127.0.0.1:')


class DevCORSMiddleware(MiddlewareMixin):
    """
    Handle CORS for local dev: OPTIONS preflight and add CORS headers for requests from
    localhost/127.0.0.1 so http://localhost:5173 (Vite) can call the API.
    Placed first in MIDDLEWARE so OPTIONS is answered before CSRF or other middleware.
    """
    def process_request(self, request):
        origin = request.META.get('HTTP_ORIGIN') or ''
        # Only handle CORS for localhost origins (dev) or when DEBUG is True
        if not _is_local_origin(origin) and not getattr(settings, 'DEBUG', False):
            return None
        if request.method == 'OPTIONS':
            response = HttpResponse(status=200)
            response['Access-Control-Allow-Origin'] = origin or '*'
            response['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
            response['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-CSRFToken, Accept'
            response['Access-Control-Max-Age'] = '86400'
            return response
        return None

    def process_response(self, request, response):
        origin = request.META.get('HTTP_ORIGIN') or ''
        if not _is_local_origin(origin) and not getattr(settings, 'DEBUG', False):
            return response
        if 'Access-Control-Allow-Origin' not in response:
            response['Access-Control-Allow-Origin'] = origin or '*'
        return response


class ErrorTrackingMiddleware(MiddlewareMixin):
    """
    Middleware to track and log errors with structured logging.
    """
    
    def process_exception(self, request, exception):
        """
        Log exceptions with full context.
        """
        logger.error(
            "exception_occurred",
            exception_type=type(exception).__name__,
            exception_message=str(exception),
            path=request.path,
            method=request.method,
            user=getattr(request, 'user', None).id if hasattr(request, 'user') and request.user.is_authenticated else None,
            traceback=traceback.format_exc(),
            extra={
                'request_path': request.path,
                'request_method': request.method,
                'request_user': getattr(request, 'user', None).username if hasattr(request, 'user') and request.user.is_authenticated else 'anonymous',
            }
        )
        return None  # Let Django handle the exception


class RequestLoggingMiddleware(MiddlewareMixin):
    """
    Middleware to log all HTTP requests with structured logging.
    """
    
    def process_request(self, request):
        """
        Log incoming requests.
        """
        logger.info(
            "request_received",
            method=request.method,
            path=request.path,
            query_params=dict(request.GET),
            user=getattr(request, 'user', None).id if hasattr(request, 'user') and request.user.is_authenticated else None,
            ip_address=self.get_client_ip(request),
        )
        return None
    
    def process_response(self, request, response):
        """
        Log outgoing responses.
        """
        logger.info(
            "request_completed",
            method=request.method,
            path=request.path,
            status_code=response.status_code,
            user=getattr(request, 'user', None).id if hasattr(request, 'user') and request.user.is_authenticated else None,
        )
        return response
    
    def get_client_ip(self, request):
        """
        Get client IP address from request.
        """
        x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded_for:
            ip = x_forwarded_for.split(',')[0]
        else:
            ip = request.META.get('REMOTE_ADDR')
        return ip
