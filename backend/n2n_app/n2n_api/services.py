"""
Services for external API integrations (LDAP and Oracle).
"""
import requests
import base64
import xml.etree.ElementTree as ET
from typing import Dict, Optional
import structlog
import os
import traceback
from django.conf import settings

logger = structlog.get_logger(__name__)


def save_profile_photo(binary_data: bytes, employee_code: str) -> str:
    """
    Save binary image data to media/photos/{employee_code}.ext on disk.
    Returns the relative media path (e.g. 'photos/12345.jpg') suitable
    for storing in the profile_photo CharField.
    """
    ext = '.jpg'
    if binary_data[:4] == b'\x89PNG':
        ext = '.png'
    elif binary_data[:3] == b'GIF':
        ext = '.gif'

    photos_dir = os.path.join(settings.MEDIA_ROOT, 'photos')
    os.makedirs(photos_dir, exist_ok=True)
    file_path = os.path.join(photos_dir, f"{employee_code}{ext}")
    with open(file_path, 'wb') as f:
        f.write(binary_data)

    logger.info("profile_photo_saved", employee_code=employee_code, path=f"photos/{employee_code}{ext}")
    return f"photos/{employee_code}{ext}"


# Optional cryptography import for decryption
# Don't log at module import time to avoid log rotation issues
try:
    from cryptography.fernet import Fernet
    CRYPTOGRAPHY_AVAILABLE = True
except ImportError:
    CRYPTOGRAPHY_AVAILABLE = False
    Fernet = None  # Set to None to avoid NameError
    # Log warning only when cryptography is actually needed (in the method that uses it)


class LDAPService:
    """Service for LDAP authentication."""

    AD_API_URL = "https://mobileservices.essar.com/prod/web/ldap/api/AuthAPI/IsAccountAuthorized/"

    @staticmethod
    def authenticate(user_id: str, password: str) -> Dict:
        """
        Authenticate user with LDAP.

        Args:
            user_id: User alias/ID
            password: User password

        Returns:
            Dict with authentication result
        """
        try:
            # Encode credentials as base64 strings for LDAP API
            # Frontend sends plain text (over HTTPS), backend encodes before LDAP call
            encoded_user = base64.b64encode(user_id.encode('utf-8')).decode('utf-8')
            encoded_pass = base64.b64encode(password.encode('utf-8')).decode('utf-8')

            logger.debug(
                "ldap_authentication_attempt",
                user_id=user_id,
                encoded_user_length=len(encoded_user),
                password_encoded=True
            )

            headers = {
                "UserID": encoded_user,
                "Password": encoded_pass
            }

            response = requests.get(LDAPService.AD_API_URL, headers=headers, timeout=30)
            response.raise_for_status()

            data = response.json()

            if data.get('isSuccess', False):
                return {
                    'success': True,
                    'data': data.get('result', {}),
                    'token': data.get('token', ''),
                    'message': data.get('message', '')
                }
            else:
                return {
                    'success': False,
                    'message': data.get('message', 'Authentication failed'),
                    'data': None
                }

        except requests.exceptions.RequestException as e:
            logger.error("LDAP authentication error", error=str(e))
            return {
                'success': False,
                'message': f'LDAP service error: {str(e)}',
                'data': None
            }
        except Exception as e:
            logger.error("Unexpected error in LDAP authentication", error=str(e))
            return {
                'success': False,
                'message': f'Unexpected error: {str(e)}',
                'data': None
            }


class OracleService:
    """Service for Oracle Employee Profile API."""

    @staticmethod
    def _get_environment():
        """Get Oracle environment from settings (single source of truth)."""
        return getattr(settings, 'ORACLE_ENVIRONMENT', 'PROD').upper()

    # Get configuration based on environment - all values come from settings.py only
    @staticmethod
    def _get_oracle_url():
        """Get Oracle URL based on environment from settings."""
        env = OracleService._get_environment()
        if env == 'PROD':
            return getattr(settings, 'ORACLE_PROD_URL')
        else:
            return getattr(settings, 'ORACLE_QA_URL')

    @staticmethod
    def _get_oracle_username():
        """Get Oracle username based on environment from settings."""
        env = OracleService._get_environment()
        if env == 'PROD':
            return getattr(settings, 'ORACLE_PROD_USERNAME')
        else:
            return getattr(settings, 'ORACLE_QA_USERNAME')

    @staticmethod
    def _get_oracle_password():
        """Get Oracle password based on environment from settings."""
        env = OracleService._get_environment()
        if env == 'PROD':
            return getattr(settings, 'ORACLE_PROD_PASSWORD')
        else:
            return getattr(settings, 'ORACLE_QA_PASSWORD')

    @staticmethod
    def _get_oracle_report_path():
        """Get Oracle report path based on environment from settings."""
        env = OracleService._get_environment()
        if env == 'PROD':
            return getattr(settings, 'ORACLE_PROD_REPORT_PATH')
        else:
            return getattr(settings, 'ORACLE_QA_REPORT_PATH')

    @staticmethod
    def _get_auth_header():
        """Generate Basic Auth header."""
        username = OracleService._get_oracle_username()
        password = OracleService._get_oracle_password()
        credentials = f"{username}:{password}"
        encoded = base64.b64encode(credentials.encode()).decode()
        # Use lowercase "basic" to match SOAPUI format (some Oracle servers are case-sensitive)
        return f"basic {encoded}"

    # SSL verification - set to False for test environments with self-signed certificates
    ORACLE_VERIFY_SSL = getattr(settings, 'ORACLE_VERIFY_SSL', True)

    # Request timeout in seconds
    ORACLE_TIMEOUT = getattr(settings, 'ORACLE_TIMEOUT', 30)

    # Encryption settings (configure as needed)
    # If Oracle uses encryption, set these in environment variables or settings
    ORACLE_IMAGE_ENCRYPTION_KEY = getattr(settings, 'ORACLE_IMAGE_ENCRYPTION_KEY', None)
    ORACLE_IMAGE_ENCRYPTION_METHOD = getattr(settings, 'ORACLE_IMAGE_ENCRYPTION_METHOD', 'NONE')  # NONE, AES, DES, FERNET, etc.

    @staticmethod
    def call_oracle_report(soap_envelope: str, headers: Dict, url: str = None, timeout: int = None) -> requests.Response:
        """
        Send SOAP request to Oracle with robust SSL handling and error logging.

        Args:
            soap_envelope: The XML SOAP request body
            headers: HTTP headers
            url: Optional override for Oracle URL (defaults to configured URL)
            timeout: Optional override for timeout (defaults to configured timeout)

        Returns:
            requests.Response object

        Raises:
            requests.exceptions.RequestException: On network/SSL errors if not caught internally
        """
        # Determine URL and timeout
        target_url = url or OracleService._get_oracle_url()
        request_timeout = timeout or OracleService.ORACLE_TIMEOUT

        # Determine SSL verification setting
        # 1. Start with the boolean setting (True/False)
        ssl_verify = OracleService.ORACLE_VERIFY_SSL

        # 2. If verification is enabled, check for a custom CA bundle
        if ssl_verify:
            ca_cert = getattr(settings, 'ORACLE_CA_CERT', None)
            if ca_cert:
                # Check if file exists
                if os.path.exists(ca_cert):
                    ssl_verify = str(ca_cert)
                    logger.debug("oracle_ssl_custom_cert_used", cert_path=str(ca_cert))
                else:
                    logger.warning("oracle_ssl_cert_not_found",
                                 cert_path=str(ca_cert),
                                 message="Certificate file not found. Falling back to default system CA bundle.")

        logger.info("oracle_request_initiating",
                   url=target_url,
                   method="POST",
                   timeout=request_timeout)

        try:
            with requests.Session() as session:
                response = session.post(
                    target_url,
                    data=soap_envelope,
                    headers=headers,
                    timeout=request_timeout,
                    verify=ssl_verify
                )

                logger.info("oracle_response_received",
                           status_code=response.status_code,
                           content_length=len(response.content),
                           elapsed_seconds=response.elapsed.total_seconds())

                return response

        except requests.exceptions.SSLError as e:
            logger.error("oracle_ssl_error",
                        error=str(e),
                        cert_configured=getattr(settings, 'ORACLE_CA_CERT', None),
                        verify_setting=ssl_verify)
            raise
        except requests.exceptions.Timeout as e:
            logger.error("oracle_timeout_error",
                        timeout=request_timeout,
                        error=str(e))
            raise
        except requests.exceptions.ConnectionError as e:
            logger.error("oracle_connection_error", error=str(e))
            raise
        except Exception as e:
            logger.error("oracle_unexpected_network_error", error=str(e))
            raise

    @staticmethod
    def _decrypt_image_data(encrypted_data: bytes, employee_code: str) -> bytes:
        """
        Decrypt image data if it's encrypted.

        Args:
            encrypted_data: Potentially encrypted image data
            employee_code: Employee code for logging

        Returns:
            Decrypted image data (or original if not encrypted)
        """
        # If no encryption method specified, return as-is (assume already decrypted)
        if OracleService.ORACLE_IMAGE_ENCRYPTION_METHOD == 'NONE' or not OracleService.ORACLE_IMAGE_ENCRYPTION_KEY:
            # Check if data looks encrypted (encrypted data is usually random-looking)
            # If it starts with image headers, it's likely already decrypted
            if OracleService._is_valid_image_data(encrypted_data):
                logger.debug("oracle_image_not_encrypted", employee_code=employee_code)
                return encrypted_data

            # If encryption key is not configured, log warning and return as-is
            logger.warning("oracle_image_encryption_not_configured",
                         employee_code=employee_code,
                         data_size=len(encrypted_data))
            return encrypted_data

        try:
            encryption_method = OracleService.ORACLE_IMAGE_ENCRYPTION_METHOD.upper()
            encryption_key = OracleService.ORACLE_IMAGE_ENCRYPTION_KEY

            if encryption_method == 'AES':
                logger.warning("oracle_image_aes_decryption_not_implemented",
                             employee_code=employee_code,
                             message="AES decryption requires specific key format and IV")
                return encrypted_data

            elif encryption_method == 'DES':
                logger.warning("oracle_image_des_decryption_not_implemented",
                             employee_code=employee_code,
                             message="DES decryption requires specific key format")
                return encrypted_data

            elif encryption_method == 'FERNET':
                # Fernet symmetric encryption
                if not CRYPTOGRAPHY_AVAILABLE or Fernet is None:
                    logger.warning("oracle_image_fernet_requires_cryptography",
                               employee_code=employee_code,
                               message="Install cryptography package for image decryption support")
                    return encrypted_data
                try:
                    key = base64.urlsafe_b64encode(encryption_key.encode()[:32].ljust(32, b'0'))
                    fernet = Fernet(key)
                    decrypted = fernet.decrypt(encrypted_data)
                    logger.info("oracle_image_fernet_decrypted",
                              employee_code=employee_code,
                              decrypted_size=len(decrypted))
                    return decrypted
                except Exception as e:
                    logger.error("oracle_image_fernet_decryption_failed",
                               employee_code=employee_code,
                               error=str(e))
                    return encrypted_data
            else:
                logger.warning("oracle_image_unknown_encryption_method",
                             employee_code=employee_code,
                             method=encryption_method)
                return encrypted_data

        except Exception as e:
            logger.error("oracle_image_decryption_error",
                       employee_code=employee_code,
                       error=str(e))
            return encrypted_data

    @staticmethod
    def _is_valid_image_data(data: bytes) -> bool:
        """
        Check if data is valid image data by checking for image file signatures.

        Args:
            data: Binary data to check

        Returns:
            True if data appears to be valid image data
        """
        if not data or len(data) < 4:
            return False

        # Check for common image file signatures
        # JPEG: FF D8 FF
        # PNG: 89 50 4E 47
        # GIF: 47 49 46 38
        # BMP: 42 4D
        image_signatures = [
            b'\xFF\xD8\xFF',  # JPEG
            b'\x89\x50\x4E\x47',  # PNG
            b'\x47\x49\x46\x38',  # GIF
            b'\x42\x4D',  # BMP
        ]

        for signature in image_signatures:
            if data.startswith(signature):
                return True

        return False

    @staticmethod
    def _detect_image_format(data: bytes) -> str:
        """
        Detect image format from binary data.

        Args:
            data: Binary image data

        Returns:
            Image format string (JPEG, PNG, GIF, BMP, or UNKNOWN)
        """
        if not data or len(data) < 4:
            return 'UNKNOWN'

        if data.startswith(b'\xFF\xD8\xFF'):
            return 'JPEG'
        elif data.startswith(b'\x89\x50\x4E\x47'):
            return 'PNG'
        elif data.startswith(b'\x47\x49\x46\x38'):
            return 'GIF'
        elif data.startswith(b'\x42\x4D'):
            return 'BMP'
        else:
            return 'UNKNOWN'

    @staticmethod
    def get_employee_profile(employee_code: str = None, email: str = None) -> Dict:
        """
        Fetch employee profile from HR system.

        Args:
            employee_code: Employee code (P_NUMBER parameter)
            email: Email address (W_EMAIL parameter)

        Returns:
            Dict with employee profile data
        """
        logger.info("oracle_get_employee_profile_called",
                   employee_code=employee_code,
                   email=email)

        try:
            # Validate that at least one parameter is provided
            if not employee_code and not email:
                return {
                    'success': False,
                    'message': 'Either employee_code or email is required',
                    'data': None
                }

            # Determine which parameter to use
            use_email = bool(email and not employee_code)
            search_value = email if use_email else employee_code
            parameter_name = 'W_EMAIL' if use_email else 'P_NUMBER'

            # Trim whitespace and ensure it's a string
            search_value = str(search_value).strip()

            if not search_value:
                return {
                    'success': False,
                    'message': f'{parameter_name} cannot be empty',
                    'data': None
                }

            # For email searches, ensure lowercase to match SOAPUI behavior
            if use_email:
                search_value = search_value.lower().strip()
                logger.debug("email_parameter_normalized",
                           original_email=email,
                           normalized_email=search_value)

            # Escape XML special characters if present
            if any(char in search_value for char in ['<', '>', '&']):
                import xml.sax.saxutils
                safe_value = xml.sax.saxutils.escape(search_value)
            else:
                safe_value = search_value

            # Get report path based on environment
            report_path = OracleService._get_oracle_report_path()

            soap_envelope = f"""<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:pub="http://xmlns.oracle.com/oxp/service/PublicReportService">
   <soap:Header/>
   <soap:Body>
      <pub:runReport>
         <pub:reportRequest>
           <pub:parameterNameValues>
               <!--Zero or more repetitions:-->
               <pub:item>
                  <pub:name>{parameter_name}</pub:name>
                  <pub:values>
                     <!--Zero or more repetitions:-->
                     <pub:item>{safe_value}</pub:item>
                  </pub:values>
               </pub:item>
            </pub:parameterNameValues>
            <pub:reportAbsolutePath>{report_path}</pub:reportAbsolutePath>
            <pub:sizeOfDataChunkDownload>-1</pub:sizeOfDataChunkDownload>
         </pub:reportRequest>
      </pub:runReport>
   </soap:Body>
</soap:Envelope>"""

            logger.info("oracle_api_request",
                        environment=OracleService._get_environment(),
                        employee_code=employee_code if not use_email else None,
                        email=email if use_email else None,
                        parameter_name=parameter_name,
                        report_path=report_path)

            # Set up headers with Basic Auth (matching SOAPUI format exactly)
            auth_header = OracleService._get_auth_header()
            headers = {
                'Content-Type': 'application/soap+xml; charset=utf-8',
                'SOAPAction': '',  # Empty SOAPAction for SOAP 1.2
                'Authorization': auth_header
            }

            oracle_url = OracleService._get_oracle_url()

            soap_envelope_clean = soap_envelope.strip()

            # Send request using the robust call_oracle_report method
            try:
                response = OracleService.call_oracle_report(
                    soap_envelope=soap_envelope_clean,
                    headers=headers
                )
            except requests.exceptions.Timeout as e:
                raise
            except requests.exceptions.ConnectionError as e:
                raise
            except Exception as e:
                raise

            logger.info("oracle_api_response_received",
                        status_code=response.status_code,
                        content_length=len(response.content),
                        employee_code=employee_code)

            if response.status_code != 200:
                error_message = f"Oracle service returned status {response.status_code}"
                response_text = response.text[:2000] if response.text else "No response body"

                logger.error("oracle_api_error_response",
                           status_code=response.status_code,
                           employee_code=employee_code,
                           response_preview=response_text[:500])

                # Try to extract SOAP fault message if available
                soap_fault_message = None
                try:
                    root = ET.fromstring(response.content)

                    fault_paths = [
                        './/{http://www.w3.org/2003/05/soap-envelope}Text',
                        './/{http://www.w3.org/2003/05/soap-envelope}faultstring',
                        './/{http://schemas.xmlsoap.org/soap/envelope/}faultstring',
                        './/faultstring',
                        './/Text',
                        './/{http://www.w3.org/2003/05/soap-envelope}Reason',
                        './/Reason',
                        './/{http://www.w3.org/2003/05/soap-envelope}Value',
                        './/Value'
                    ]

                    for fault_path in fault_paths:
                        fault_elem = root.find(fault_path)
                        if fault_elem is not None and fault_elem.text:
                            soap_fault_message = fault_elem.text.strip()
                            break

                    if not soap_fault_message:
                        for elem in root.iter():
                            if elem.text and ('fault' in elem.tag.lower() or 'error' in elem.tag.lower() or 'exception' in elem.tag.lower()):
                                soap_fault_message = elem.text.strip()
                                break

                    if not soap_fault_message:
                        all_text = ET.tostring(root, encoding='unicode', method='text')
                        if all_text and len(all_text.strip()) > 0:
                            soap_fault_message = all_text.strip()[:500]

                    if soap_fault_message:
                        logger.info("oracle_soap_fault_extracted",
                                  employee_code=employee_code,
                                  fault_message=soap_fault_message)
                        error_message = f"Oracle service error: {soap_fault_message}"
                except ET.ParseError as parse_err:
                    logger.warning("oracle_response_parse_error",
                                 employee_code=employee_code,
                                 error=str(parse_err))
                except Exception as parse_ex:
                    logger.warning("oracle_fault_extraction_error",
                                 employee_code=employee_code,
                                 error=str(parse_ex))

                if response.status_code == 500:
                    if soap_fault_message:
                        error_message = f"Oracle service error (500): {soap_fault_message}"
                    else:
                        error_message = f"Oracle service error: 500 Server Error - The Oracle service encountered an internal error. Employee code: {employee_code}. Please verify the employee code format and try again, or contact system administrator."

                logger.error("oracle_api_error_result",
                           employee_code=employee_code,
                           success=False,
                           error_message=error_message,
                           status_code=response.status_code,
                           soap_fault_message=soap_fault_message)

                return {
                    'success': False,
                    'message': error_message,
                    'data': None,
                    'status_code': response.status_code,
                    'oracle_response_preview': response_text[:500] if response_text else None
                }

            response.raise_for_status()

            # Parse SOAP response
            root = ET.fromstring(response.content)
            namespaces = {
                'env': 'http://www.w3.org/2003/05/soap-envelope',
                'ns2': 'http://xmlns.oracle.com/oxp/service/PublicReportService'
            }

            report_bytes = root.find('.//ns2:reportBytes', namespaces)

            if report_bytes is not None and report_bytes.text:
                # Decode base64 data
                decoded_data = base64.b64decode(report_bytes.text)
                # Remove BOM (Byte Order Mark) if present and decode
                csv_data = decoded_data.decode('utf-8-sig')  # utf-8-sig handles BOM

                # Parse CSV (first line is header, second line is data)
                lines = csv_data.strip().split('\n')
                if len(lines) >= 2:
                    # Handle CSV parsing - may have quoted values
                    import csv as csv_module
                    from io import StringIO
                    import sys

                    # Increase CSV field size limit to handle large fields
                    try:
                        csv_module.field_size_limit(10 * 1024 * 1024)
                    except (OverflowError, ValueError):
                        max_int = sys.maxsize
                        while max_int > 131072:
                            try:
                                csv_module.field_size_limit(max_int)
                                break
                            except OverflowError:
                                max_int = int(max_int / 10)

                    csv_reader = csv_module.reader(StringIO(csv_data))
                    rows = list(csv_reader)

                    if len(rows) >= 2:
                        headers = [h.strip() for h in rows[0]]
                        values = [v.strip() if v else '' for v in rows[1]]
                        profile = dict(zip(headers, values))
                    else:
                        # Fallback to simple split if CSV parsing fails
                        headers = [h.strip() for h in lines[0].split(',')]
                        values = [v.strip() if v else '' for v in lines[1].split(',')]
                        profile = dict(zip(headers, values))

                    # Step 1: Normalize field names to QA standard format
                    profile = OracleService._normalize_oracle_field_names(profile)

                    # Step 2: Normalize MENTEE fields to EMPLOYEE fields
                    normalization_employee_code = employee_code
                    if not normalization_employee_code:
                        normalization_employee_code = (
                            profile.get('EMPLOYEE_CODE', '') or
                            profile.get('P_NUMBER', '') or
                            ''
                        )
                    profile = OracleService._normalize_mentee_to_employee_fields(profile, normalization_employee_code)

                    # Extract and decrypt image data if present (I12 field)
                    if 'I12' in profile and profile['I12']:
                        try:
                            i12_data = profile['I12'].strip()

                            # Step 1: Decode base64
                            try:
                                decoded_base64 = base64.b64decode(i12_data)
                                logger.debug("oracle_image_base64_decoded",
                                           employee_code=employee_code,
                                           decoded_size=len(decoded_base64))
                            except Exception as e:
                                logger.error("oracle_image_base64_decode_failed",
                                           employee_code=employee_code,
                                           error=str(e))
                                raise

                            # Step 2: Check if data is encrypted and decrypt if needed
                            image_data = OracleService._decrypt_image_data(decoded_base64, employee_code)

                            # Step 3: Validate it's actually image data
                            if OracleService._is_valid_image_data(image_data):
                                profile['profile_photo_binary'] = image_data
                                logger.info("oracle_image_extracted_successfully",
                                          employee_code=employee_code,
                                          image_size=len(image_data),
                                          image_format=OracleService._detect_image_format(image_data))
                            else:
                                logger.warning("oracle_image_invalid_format",
                                             employee_code=employee_code)

                        except Exception as e:
                            logger.error("oracle_image_extraction_failed",
                                       employee_code=employee_code,
                                       error=str(e),
                                       traceback=__import__('traceback').format_exc())

                    logger.info("oracle_api_success_result",
                               employee_code=employee_code,
                               success=True,
                               profile_field_count=len(profile))

                    return {
                        'success': True,
                        'data': profile,
                        'message': 'Employee profile retrieved successfully'
                    }

            logger.warning("oracle_no_employee_data",
                         employee_code=employee_code,
                         report_bytes_found=report_bytes is not None,
                         report_bytes_has_text=bool(report_bytes.text) if report_bytes is not None else False)

            return {
                'success': False,
                'message': 'No employee data found',
                'data': None
            }

        except requests.exceptions.Timeout as e:
            logger.error("Oracle API timeout",
                        employee_code=employee_code,
                        error=str(e),
                        environment=OracleService._get_environment(),
                        url=OracleService._get_oracle_url(),
                        timeout=OracleService.ORACLE_TIMEOUT)
            return {
                'success': False,
                'message': f'Oracle service timeout - The request took too long ({OracleService.ORACLE_TIMEOUT}s). Please try again.',
                'data': None,
                'status_code': 504
            }
        except requests.exceptions.ConnectionError as e:
            logger.error("Oracle API connection error",
                        employee_code=employee_code,
                        error=str(e),
                        environment=OracleService._get_environment(),
                        url=OracleService._get_oracle_url())
            return {
                'success': False,
                'message': 'Oracle service connection error - Unable to connect to Oracle service. Please check network connectivity.',
                'data': None,
                'status_code': 503
            }
        except requests.exceptions.HTTPError as e:
            logger.error("Oracle API HTTP error",
                        employee_code=employee_code,
                        error=str(e),
                        status_code=getattr(e.response, 'status_code', None),
                        environment=OracleService._get_environment(),
                        url=OracleService._get_oracle_url())
            return {
                'success': False,
                'message': f'Oracle service HTTP error: {str(e)}',
                'data': None
            }
        except requests.exceptions.RequestException as e:
            # Other network errors, SSL errors, etc.
            logger.error("Oracle API request error",
                        employee_code=employee_code,
                        error=str(e),
                        error_type=type(e).__name__,
                        environment=OracleService._get_environment(),
                        url=OracleService._get_oracle_url())
            return {
                'success': False,
                'message': f'Oracle service error: {str(e)}',
                'data': None
            }
        except ET.ParseError as e:
            logger.error("Oracle API XML parse error",
                        employee_code=employee_code,
                        error=str(e))
            return {
                'success': False,
                'message': 'Oracle service returned invalid XML response. Please try again.',
                'data': None
            }
        except Exception as e:
            logger.error("Unexpected error in Oracle service",
                        employee_code=employee_code,
                        error=str(e),
                        error_type=type(e).__name__,
                        traceback=traceback.format_exc())
            return {
                'success': False,
                'message': f'Unexpected error while fetching employee data: {str(e)}',
                'data': None
            }

    @staticmethod
    def _normalize_oracle_field_names(profile_data: Dict) -> Dict:
        """
        Normalize Oracle field names to QA standard format.
        This handles differences between QA and Production Oracle responses.
        """
        normalized = profile_data.copy()

        # Field name mappings: Production field name -> QA standard field name
        field_mappings = {
            'PERSON_NUM': 'PERSON_NUMBER',
            'EMP_CODE': 'EMPLOYEE_CODE',
            'EMP_ID': 'EMPLOYEE_ID',
            'EMP_NAME': 'EMPLOYEE_NAME',
            'EMP_NAME_FULL': 'EMPLOYEE_NAME',
            'FULL_NAME': 'EMPLOYEE_NAME',
            'NAME': 'EMPLOYEE_NAME',
            'ASG_TYPE': 'ASSIGNMENT_TYPE',
            'ACTION_DATE': 'ACTION_OF_DATE',
            'DOJ': 'DATE_OF_JOINING',
            'JOIN_DATE': 'DATE_OF_JOINING',
            'HIRE_DATE': 'ENTERPRISE_HIRE_DATE',
            'COMPANY': 'ESSAR_COMPANY',
            'BU': 'BUSINESS_UNIT',
            'BUS_UNIT': 'BUSINESS_UNIT',
            'DEPT': 'DEPARTMENT',
            'DEPT_NAME': 'DEPARTMENT',
            'DEPARTMENT_NAME': 'DEPARTMENT',
            'GRADE': 'BAND',
            'GRADE_LEVEL': 'BAND',
            'DESIG': 'DESIGNATION',
            'DESIGNATION_NAME': 'DESIGNATION',
            'BLOOD_GRP': 'BLOOD_GROUP',
            'USER_ID': 'USERNAME',
            'LOGIN_NAME': 'USERNAME',
            'EMAIL': 'W_EMAIL',
            'OFFICIAL_EMAIL': 'W_EMAIL',
            'PERSONAL_EMAIL': 'W_EMAIL',
            'LOCATION': 'LOCATION_NAME',
            'WORK_LOCATION': 'LOCATION_NAME',
            'MGR_NAME': 'REPORTING_MANAGER_NAME',
            'MANAGER_NAME': 'REPORTING_MANAGER_NAME',
            'REPORTING_MGR_NAME': 'REPORTING_MANAGER_NAME',
            'MGR_ECODE': 'REPORTING_MANAGER_ECODE',
            'MANAGER_ECODE': 'REPORTING_MANAGER_ECODE',
            'REPORTING_MGR_ECODE': 'REPORTING_MANAGER_ECODE',
            'ADDRESS': 'COMPANY_ADDRESS',
            'WORK_ADDRESS': 'COMPANY_ADDRESS',
            'COUNTRY': 'COMPANY_COUNTRY',
            'STATE': 'COMPANY_STATE',
            'CITY': 'COMPANY_CITY',
            'PIN_CODE': 'POSTAL_CODE',
            'ZIP_CODE': 'POSTAL_CODE',
            'PRIMARY': 'PRIMARY_FLAG',
            'EMP_GROUP': 'EMPLOYEE_GROUP',
            'EMERGENCY_CONTACT': 'EMERGENCY_CONTACT_NAME',
            'REL': 'RELATIONSHIP',
            'EXP': 'ESSAR_EXP',
            'EXPERIENCE': 'ESSAR_EXP',
            'ESSAR_EXPERIENCE': 'ESSAR_EXP',
            'QUALIFICATION': 'QUALIFICATION_DTL',
            'QUALIFICATIONS': 'QUALIFICATION_DTL',
            'EDUCATION': 'QUALIFICATION_DTL',
            'PHOTO': 'I12',
            'PROFILE_PHOTO': 'I12',
            'IMAGE': 'I12',
        }

        # CRITICAL: Preserve WORK_EMAIL separately before field mapping
        work_email_preserved = normalized.get('WORK_EMAIL', '').strip() if 'WORK_EMAIL' in normalized else None

        # Apply field name mappings
        for old_name, new_name in field_mappings.items():
            if old_name in normalized and new_name not in normalized:
                normalized[new_name] = normalized.pop(old_name)
                logger.debug("oracle_field_name_normalized",
                           old_name=old_name,
                           new_name=new_name)
            elif old_name in normalized and new_name in normalized:
                logger.warning("oracle_field_name_conflict",
                             old_name=old_name,
                             new_name=new_name)
                normalized.pop(old_name)

        # Restore WORK_EMAIL if it was removed during mapping (for fallback use)
        if work_email_preserved and 'WORK_EMAIL' not in normalized:
            normalized['WORK_EMAIL'] = work_email_preserved

        # Ensure W_EMAIL is present
        if 'W_EMAIL' not in normalized:
            if 'EMAIL' in normalized:
                normalized['W_EMAIL'] = normalized['EMAIL']
            elif 'PERSONAL_EMAIL' in normalized:
                normalized['W_EMAIL'] = normalized['PERSONAL_EMAIL']
                del normalized['PERSONAL_EMAIL']

        # Fallback: W_EMAIL -> WORK_EMAIL
        if 'W_EMAIL' in normalized:
            w_email_value = normalized.get('W_EMAIL', '').strip()
            if not w_email_value and 'WORK_EMAIL' in normalized:
                work_email_value = normalized.get('WORK_EMAIL', '').strip()
                if work_email_value:
                    normalized['W_EMAIL'] = work_email_value
                    logger.debug("w_email_fallback_to_work_email",
                               employee_code=normalized.get('EMPLOYEE_CODE', normalized.get('P_NUMBER', '')))
        elif 'WORK_EMAIL' in normalized:
            work_email_value = normalized.get('WORK_EMAIL', '').strip()
            if work_email_value:
                normalized['W_EMAIL'] = work_email_value

        # Fallback: P_NUMBER -> EMPLOYEE_CODE
        if 'P_NUMBER' in normalized:
            p_number_value = normalized.get('P_NUMBER', '').strip()
            if not p_number_value and 'EMPLOYEE_CODE' in normalized:
                employee_code_value = normalized.get('EMPLOYEE_CODE', '').strip()
                if employee_code_value:
                    normalized['P_NUMBER'] = employee_code_value
        elif 'EMPLOYEE_CODE' in normalized:
            employee_code_value = normalized.get('EMPLOYEE_CODE', '').strip()
            if employee_code_value:
                normalized['P_NUMBER'] = employee_code_value

        if 'DEPARTMENT' not in normalized and 'DEPT' in normalized:
            normalized['DEPARTMENT'] = normalized['DEPT']

        # BAND fallback: scan all keys for BAND/GRADE
        band_value = (normalized.get('BAND') or '').strip()
        if not band_value:
            for key, value in normalized.items():
                if value and isinstance(value, str) and ('BAND' in key.upper() or 'GRADE' in key.upper()):
                    band_value = value.strip()
                    if band_value:
                        normalized['BAND'] = band_value
                        logger.debug("oracle_band_from_alternate_key",
                                    key=key,
                                    value=band_value[:50],
                                    employee_code=normalized.get('EMPLOYEE_CODE', normalized.get('P_NUMBER', '')))
                        break

        return normalized

    @staticmethod
    def _normalize_mentee_to_employee_fields(profile: Dict, employee_code: str) -> Dict:
        """
        Normalize MENTEE fields from mentor-mentee report to EMPLOYEE fields.
        The Oracle mentor-mentee report returns MENTEE_* fields, but we need EMPLOYEE_* fields.
        """
        # IMPORTANT: Copy ALL fields from profile to preserve everything
        normalized = profile.copy()

        # Check if this is a mentor-mentee report (has MENTEE_* fields)
        has_mentee_fields = any(key.startswith('MENTEE_') for key in profile.keys())

        if has_mentee_fields:
            logger.debug("oracle_mentee_fields_detected", employee_code=employee_code)

            # Map MENTEE fields to EMPLOYEE fields
            field_mapping = {
                'MENTEE_EMP_NAME': 'EMPLOYEE_NAME',
                'MENTEE_PERSON_NUMBER': 'EMPLOYEE_CODE',
                'MENTEE_DESIGNATION': 'DESIGNATION',
                'MENTEE_BUSINESS_UNIT': 'BUSINESS_UNIT',
                'MENTEE_GRADE': 'BAND',
                'MENTEE_LOCATION': 'LOCATION_NAME',
                'MENTEE_POSITION': 'POSITION',
                'MENTEE_EXPERIENCE': 'ESSAR_EXP',
                'MENTEE_IMAGE': 'I12',
            }

            # Also check PERSON_NUMBER and MENTEE_PERSON_NUMBER for employee code
            if 'PERSON_NUMBER' in profile and profile['PERSON_NUMBER']:
                normalized['EMPLOYEE_CODE'] = profile['PERSON_NUMBER'].strip()
            elif 'MENTEE_PERSON_NUMBER' in profile and profile['MENTEE_PERSON_NUMBER']:
                normalized['EMPLOYEE_CODE'] = profile['MENTEE_PERSON_NUMBER'].strip()

            # Map MENTEE fields to EMPLOYEE fields (only if target field doesn't already exist)
            for mentee_field, employee_field in field_mapping.items():
                if mentee_field in profile and profile[mentee_field]:
                    if employee_field not in normalized or not normalized.get(employee_field):
                        normalized[employee_field] = profile[mentee_field].strip()

            # Also set EMPLOYEE_ID from PERSON_NUMBER or MENTEE_PERSON_NUMBER if available
            if 'PERSON_NUMBER' in profile and profile['PERSON_NUMBER']:
                if 'EMPLOYEE_ID' not in normalized or not normalized.get('EMPLOYEE_ID'):
                    normalized['EMPLOYEE_ID'] = profile['PERSON_NUMBER'].strip()
            elif 'MENTEE_PERSON_NUMBER' in profile and profile['MENTEE_PERSON_NUMBER']:
                if 'EMPLOYEE_ID' not in normalized or not normalized.get('EMPLOYEE_ID'):
                    normalized['EMPLOYEE_ID'] = profile['MENTEE_PERSON_NUMBER'].strip()

            # CRITICAL: Extract W_EMAIL and DEPARTMENT from the profile if they exist
            if 'W_EMAIL' not in normalized or not normalized.get('W_EMAIL'):
                if 'W_EMAIL' in profile and profile.get('W_EMAIL'):
                    normalized['W_EMAIL'] = profile['W_EMAIL'].strip()
                elif 'EMAIL' in profile and profile.get('EMAIL'):
                    normalized['W_EMAIL'] = profile['EMAIL'].strip()
                elif 'WORK_EMAIL' in profile and profile.get('WORK_EMAIL'):
                    normalized['W_EMAIL'] = profile['WORK_EMAIL'].strip()
                elif 'PERSONAL_EMAIL' in profile and profile.get('PERSONAL_EMAIL'):
                    normalized['W_EMAIL'] = profile['PERSONAL_EMAIL'].strip()

            # Check all possible sources for department
            if 'DEPARTMENT' not in normalized or not normalized.get('DEPARTMENT'):
                if 'DEPARTMENT' in profile and profile.get('DEPARTMENT'):
                    normalized['DEPARTMENT'] = profile['DEPARTMENT'].strip()
                elif 'DEPT' in profile and profile.get('DEPT'):
                    normalized['DEPARTMENT'] = profile['DEPT'].strip()
                elif 'DEPARTMENT_NAME' in profile and profile.get('DEPARTMENT_NAME'):
                    normalized['DEPARTMENT'] = profile['DEPARTMENT_NAME'].strip()
                elif 'DEPT_NAME' in profile and profile.get('DEPT_NAME'):
                    normalized['DEPARTMENT'] = profile['DEPT_NAME'].strip()
                elif 'MENTEE_DEPARTMENT' in profile and profile.get('MENTEE_DEPARTMENT'):
                    normalized['DEPARTMENT'] = profile['MENTEE_DEPARTMENT'].strip()

            # Ensure EMPLOYEE_CODE is set
            if 'EMPLOYEE_CODE' not in normalized or not normalized.get('EMPLOYEE_CODE'):
                normalized['EMPLOYEE_CODE'] = employee_code
        else:
            # If no MENTEE fields, ensure EMPLOYEE_CODE is set
            if 'EMPLOYEE_CODE' not in normalized or not normalized.get('EMPLOYEE_CODE'):
                if 'EMPLOYEE_CODE' in profile and profile.get('EMPLOYEE_CODE'):
                    normalized['EMPLOYEE_CODE'] = str(profile['EMPLOYEE_CODE']).strip()
                elif 'PERSON_NUMBER' in normalized and normalized.get('PERSON_NUMBER'):
                    normalized['EMPLOYEE_CODE'] = str(normalized['PERSON_NUMBER']).strip()
                elif employee_code:
                    normalized['EMPLOYEE_CODE'] = str(employee_code).strip()

        return normalized

    @staticmethod
    def is_band_eligible(band: str) -> bool:
        """
        Check if user's band is eligible for enrollment.
        Rule: Bands M1-M8 are eligible (Mentors/Mentees).
        Bands 'below M8' (e.g., M9, M10...) are NOT eligible.
        Other bands (E-series, L-series, etc.) are allowed by default.
        """
        if not band:
            return True # Allow if band is missing/unknown (fallback)

        import re
        match = re.match(r'^M-?(\d+)', str(band).strip(), re.IGNORECASE)
        if match:
            try:
                band_num = int(match.group(1))
                if band_num >= 9:
                    return False
            except ValueError:
                pass

        return True

    @staticmethod
    def map_oracle_to_user(oracle_data: Dict) -> Dict:
        """
        Map Oracle employee data to User model fields.

        Args:
            oracle_data: Dictionary from Oracle API

        Returns:
            Dictionary with mapped fields
        """
        mapping = {}

        # Map Oracle fields to User model fields
        if oracle_data.get('EMPLOYEE_ID'):
            mapping['employee_id'] = str(oracle_data.get('EMPLOYEE_ID', ''))

        if oracle_data.get('EMPLOYEE_NAME'):
            mapping['name'] = oracle_data.get('EMPLOYEE_NAME', '').strip()

        # Always map these fields, even if empty
        designation_val = oracle_data.get('DESIGNATION', '')
        mapping['designation'] = designation_val.strip() if designation_val else ''

        business_unit_val = oracle_data.get('BUSINESS_UNIT', '')
        mapping['business_unit'] = business_unit_val.strip() if business_unit_val else ''

        # Try multiple possible field names for department
        department_val = (
            oracle_data.get('DEPARTMENT', '') or
            oracle_data.get('DEPARTMENT_NAME', '') or
            oracle_data.get('DEPT', '') or
            oracle_data.get('DEPT_NAME', '') or
            oracle_data.get('ORGANIZATION_NAME', '') or
            oracle_data.get('ORG_NAME', '')
        )
        mapping['department'] = department_val.strip() if department_val else ''

        logger.debug("oracle_department_mapping",
                    employee_code=oracle_data.get('EMPLOYEE_CODE', oracle_data.get('EMPLOYEE_ID', '')),
                    mapped_department=mapping.get('department'))

        if not mapping['department']:
            logger.warning("oracle_department_field_missing",
                         employee_code=oracle_data.get('EMPLOYEE_CODE', oracle_data.get('EMPLOYEE_ID', '')),
                         available_keys=list(oracle_data.keys()))

        location_val = oracle_data.get('LOCATION_NAME', '')
        mapping['location'] = location_val.strip() if location_val else ''

        # Band: try multiple Oracle keys
        band_val = (
            oracle_data.get('BAND', '') or
            oracle_data.get('band', '') or
            oracle_data.get('GRADE', '') or
            oracle_data.get('GRADE_LEVEL', '') or
            oracle_data.get('BAND_LEVEL', '') or
            oracle_data.get('Grade', '') or
            oracle_data.get('Band', '')
        )
        band_val = (band_val or '').strip()
        # Dynamic fallback
        if not band_val:
            for key, val in oracle_data.items():
                if val and isinstance(val, str) and ('BAND' in key.upper() or 'GRADE' in key.upper()):
                    band_val = val.strip()
                    if band_val:
                        logger.debug("oracle_band_from_dynamic_key",
                                    key=key,
                                    employee_code=oracle_data.get('EMPLOYEE_CODE', oracle_data.get('EMPLOYEE_ID', '')))
                        break
        mapping['band'] = band_val

        # Handle ESSAR_EXP - convert to float if present
        essar_exp = oracle_data.get('ESSAR_EXP', '')
        if essar_exp:
            try:
                mapping['essar_experience'] = float(essar_exp)
            except (ValueError, TypeError):
                mapping['essar_experience'] = None

        if oracle_data.get('QUALIFICATION_DTL'):
            mapping['qualifications'] = oracle_data.get('QUALIFICATION_DTL', '').strip()

        if oracle_data.get('REPORTING_MANAGER_NAME'):
            mapping['reporting_manager_name'] = oracle_data.get('REPORTING_MANAGER_NAME', '').strip()

        if oracle_data.get('REPORTING_MANAGER_ECODE'):
            mapping['reporting_manager_ecode'] = str(oracle_data.get('REPORTING_MANAGER_ECODE', ''))

        # Save profile photo to disk; store relative path in mapping
        binary_photo = oracle_data.get('profile_photo_binary')
        ecode = str(oracle_data.get('EMPLOYEE_CODE') or oracle_data.get('P_NUMBER') or '').strip()
        if binary_photo and ecode:
            try:
                mapping['profile_photo'] = save_profile_photo(binary_photo, ecode)
            except Exception as e:
                logger.error("oracle_photo_save_failed", employee_code=ecode, error=str(e))

        # Email mapping
        w_email_val = oracle_data.get('W_EMAIL', '').strip()
        work_email_val = oracle_data.get('WORK_EMAIL', '').strip()

        if w_email_val:
            email_value = w_email_val
        elif work_email_val:
            email_value = work_email_val
            logger.debug("work_email_fallback_used",
                       employee_code=oracle_data.get('EMPLOYEE_CODE', oracle_data.get('P_NUMBER', '')))
        else:
            email_value = (
                oracle_data.get('EMAIL', '').strip() or
                oracle_data.get('OFFICIAL_EMAIL', '').strip() or
                oracle_data.get('PERSONAL_EMAIL', '').strip() or
                ''
            )

        mapping['email'] = email_value if email_value else ''

        # USERNAME maps to alias
        username_val = oracle_data.get('USERNAME', '').strip()
        mapping['alias'] = username_val if username_val else ''

        # CRITICAL: Use EMPLOYEE_CODE when P_NUMBER is blank
        p_number_val = str(oracle_data.get('P_NUMBER', '') or '').strip()
        employee_code_val = str(oracle_data.get('EMPLOYEE_CODE', '') or '').strip()

        if p_number_val:
            mapping['employee_code'] = p_number_val
            mapping['p_number'] = p_number_val
        elif employee_code_val:
            mapping['employee_code'] = employee_code_val
            mapping['p_number'] = ''
        else:
            person_number_val = str(oracle_data.get('PERSON_NUMBER', '') or '').strip()
            if person_number_val:
                mapping['employee_code'] = person_number_val
                mapping['p_number'] = person_number_val
            else:
                mapping['employee_code'] = ''
                mapping['p_number'] = ''

        # Map additional Oracle fields
        mapping['person_number'] = str(oracle_data.get('PERSON_NUMBER', '') or '').strip()
        mapping['assignment_type'] = str(oracle_data.get('ASSIGNMENT_TYPE', '') or '').strip()
        mapping['action_of_date'] = str(oracle_data.get('ACTION_OF_DATE', '') or '').strip()
        mapping['date_of_joining'] = str(oracle_data.get('DATE_OF_JOINING', '') or '').strip()
        mapping['enterprise_hire_date'] = str(oracle_data.get('ENTERPRISE_HIRE_DATE', '') or '').strip()
        mapping['essar_company'] = str(oracle_data.get('ESSAR_COMPANY', '') or '').strip()
        mapping['blood_group'] = str(oracle_data.get('BLOOD_GROUP', '') or '').strip()
        mapping['company_address'] = str(oracle_data.get('COMPANY_ADDRESS', '') or '').strip()
        mapping['company_country'] = str(oracle_data.get('COMPANY_COUNTRY', '') or '').strip()
        mapping['company_state'] = str(oracle_data.get('COMPANY_STATE', '') or '').strip()
        mapping['company_city'] = str(oracle_data.get('COMPANY_CITY', '') or '').strip()
        mapping['postal_code'] = str(oracle_data.get('POSTAL_CODE', '') or '').strip()
        mapping['primary_flag'] = str(oracle_data.get('PRIMARY_FLAG', '') or '').strip()
        mapping['employee_group'] = str(oracle_data.get('EMPLOYEE_GROUP', '') or '').strip()
        mapping['work_email'] = str(oracle_data.get('WORK_EMAIL', '') or '').strip()
        mapping['personal_email'] = str(oracle_data.get('PERSONAL_EMAIL', '') or '').strip()
        mapping['mobile_number'] = str(oracle_data.get('MOBILE_NUMBER', '') or '').strip()
        mapping['emergency_contact_name'] = str(oracle_data.get('EMERGENCY_CONTACT_NAME', '') or '').strip()
        mapping['relationship'] = str(oracle_data.get('RELATIONSHIP', '') or '').strip()

        logger.debug("oracle_data_mapped",
                    fields=list(mapping.keys()),
                    employee_code=oracle_data.get('EMPLOYEE_CODE'))

        return mapping

    @staticmethod
    def map_oracle_to_profile(oracle_data: Dict) -> Dict:
        """
        Map Oracle employee data to Mentor/Mentee profile fields.
        Excludes User-specific fields like email/alias.

        Args:
            oracle_data: Dictionary from Oracle API

        Returns:
            Dictionary with mapped profile fields
        """
        mapping = {}

        if oracle_data.get('EMPLOYEE_ID'):
            mapping['employee_id'] = str(oracle_data.get('EMPLOYEE_ID', ''))

        # Always map these fields, even if empty
        designation_val = oracle_data.get('DESIGNATION', '')
        mapping['designation'] = designation_val.strip() if designation_val else ''

        business_unit_val = oracle_data.get('BUSINESS_UNIT', '')
        mapping['business_unit'] = business_unit_val.strip() if business_unit_val else ''

        # Try multiple possible field names for department
        department_val = (
            oracle_data.get('DEPARTMENT', '') or
            oracle_data.get('DEPARTMENT_NAME', '') or
            oracle_data.get('DEPT', '') or
            oracle_data.get('DEPT_NAME', '') or
            oracle_data.get('ORGANIZATION_NAME', '') or
            oracle_data.get('ORG_NAME', '')
        )
        mapping['department'] = department_val.strip() if department_val else ''

        location_val = oracle_data.get('LOCATION_NAME', '')
        mapping['location'] = location_val.strip() if location_val else ''

        # Band: same fallbacks as map_oracle_to_user + dynamic key lookup
        band_val = (
            oracle_data.get('BAND', '') or
            oracle_data.get('band', '') or
            oracle_data.get('GRADE', '') or
            oracle_data.get('GRADE_LEVEL', '') or
            oracle_data.get('BAND_LEVEL', '') or
            oracle_data.get('Grade', '') or
            oracle_data.get('Band', '')
        )
        band_val = (band_val or '').strip()
        if not band_val:
            for key, val in oracle_data.items():
                if val and isinstance(val, str) and ('BAND' in key.upper() or 'GRADE' in key.upper()):
                    band_val = val.strip()
                    if band_val:
                        break
        mapping['band'] = band_val

        # Handle ESSAR_EXP - convert to float if present
        essar_exp = oracle_data.get('ESSAR_EXP', '')
        if essar_exp:
            try:
                mapping['essar_experience'] = float(essar_exp)
            except (ValueError, TypeError):
                mapping['essar_experience'] = None

        if oracle_data.get('QUALIFICATION_DTL'):
            mapping['qualifications'] = oracle_data.get('QUALIFICATION_DTL', '').strip()

        if oracle_data.get('REPORTING_MANAGER_NAME'):
            mapping['reporting_manager_name'] = oracle_data.get('REPORTING_MANAGER_NAME', '').strip()

        if oracle_data.get('REPORTING_MANAGER_ECODE'):
            mapping['reporting_manager_ecode'] = str(oracle_data.get('REPORTING_MANAGER_ECODE', ''))

        # Save profile photo to disk; store relative path in mapping
        binary_photo = oracle_data.get('profile_photo_binary')
        ecode = str(oracle_data.get('EMPLOYEE_CODE') or oracle_data.get('P_NUMBER') or '').strip()
        if binary_photo and ecode:
            try:
                mapping['profile_photo'] = save_profile_photo(binary_photo, ecode)
            except Exception as e:
                logger.error("oracle_profile_photo_save_failed", employee_code=ecode, error=str(e))

        logger.debug("oracle_data_mapped_to_profile",
                    fields=list(mapping.keys()),
                    employee_code=oracle_data.get('EMPLOYEE_CODE'))

        return mapping
