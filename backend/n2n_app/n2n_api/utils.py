"""
Utility functions for error handling and logging.
"""
import traceback
import structlog

logger = structlog.get_logger(__name__)


def handle_api_exception(exception, context=None, user_message="Something went wrong, try again."):
    """
    Centralized error handling for API endpoints.
    
    Args:
        exception: The exception that occurred
        context: Optional dictionary with context information (e.g., {'endpoint': 'login', 'user_id': '123'})
        user_message: Message to display to the user (default: generic message)
    
    Returns:
        tuple: (error_response_dict, http_status_code)
    """
    # Log detailed error information
    error_details = {
        'error_type': type(exception).__name__,
        'error_message': str(exception),
        'traceback': traceback.format_exc()
    }
    
    if context:
        error_details.update(context)
    
    # Log to error log file
    logger.error(
        "api_exception_occurred",
        **error_details
    )
    
    # Return generic error message for user
    return {
        'success': False,
        'message': user_message
    }, 500


def handle_validation_error(exception, field_errors=None, user_message="Invalid input provided."):
    """
    Handle validation errors (e.g., from serializers).
    
    Args:
        exception: The validation exception
        field_errors: Optional dictionary of field-specific errors
        user_message: Message to display to the user
    
    Returns:
        tuple: (error_response_dict, http_status_code)
    """
    error_details = {
        'error_type': type(exception).__name__,
        'error_message': str(exception),
        'field_errors': field_errors or {}
    }
    
    logger.error(
        "validation_error",
        **error_details
    )
    
    response = {
        'success': False,
        'message': user_message
    }
    
    if field_errors:
        response['errors'] = field_errors
    
    return response, 400
