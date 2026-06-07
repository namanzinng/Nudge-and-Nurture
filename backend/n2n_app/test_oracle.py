"""
Comprehensive Oracle Employee Profile API Test Script

This script contains all Oracle testing functionality including:
- SOAP request building with proper syntax
- Parameter configuration (matching SOAPUI format)
- Raw response display
- Error handling and debugging

Usage:
    python test_oracle.py

Configuration:
    Change EMPLOYEE_CODE and ENVIRONMENT at the top of the file
"""

# Import required modules first
import requests
import base64
import xml.etree.ElementTree as ET
import json
import xml.dom.minidom
from typing import Dict, Optional

# ============================================================================
# CONFIGURATION - Oracle API Settings
# ============================================================================
EMPLOYEE_CODE = "30000407"  # Change this to test different employee codes

# Environment Configuration - Change to 'QA' or 'PROD'
ENVIRONMENT = "PROD"  # Options: 'QA', 'PROD'

# Oracle API Configuration by Environment
ORACLE_CONFIG = {
    "QA": {
        "URL": "https://ekjy-test.fa.em2.oraclecloud.com:443/xmlpserver/services/ExternalReportWSSService",
        "USERNAME": "apokkanchery",
        "PASSWORD": "welcome123",
        "REPORT_PATH": "/Custom/Human Capital Management/SOAIS REPORT/Mentor-Mentee/Mentor-Mentee_RPT.xdo"
    },
    "PROD": {
        "URL": "https://ekjy.fa.em2.oraclecloud.com/xmlpserver/services/ExternalReportWSSService",
        "USERNAME": "SOAP_USER1",
        "PASSWORD": "welcome123",
        "REPORT_PATH": "/Custom/Human Capital Management/SOAIS REPORT/Mentor_Mentee/MENTOR_MENTEE_MRKT_DESIGN_REPORT.xdo"
    }
}

# Get configuration for current environment
CURRENT_CONFIG = ORACLE_CONFIG.get(ENVIRONMENT.upper(), ORACLE_CONFIG["PROD"])

# Oracle API Settings (automatically set based on environment)
ORACLE_URL = CURRENT_CONFIG["URL"]
ORACLE_USERNAME = CURRENT_CONFIG["USERNAME"]
ORACLE_PASSWORD = CURRENT_CONFIG["PASSWORD"]
ORACLE_VERIFY_SSL = True  # Set to False for self-signed certificates
ORACLE_TIMEOUT = 30  # seconds

# SOAP Parameter Configuration
PARAMETER_NAME = "PERSON_NUMBER"  # Oracle parameter name
REPORT_PATH = CURRENT_CONFIG["REPORT_PATH"]

# Authorization Header (Basic Auth)
# Format: Basic base64(username:password)
AUTH_HEADER = f"Basic {base64.b64encode(f'{ORACLE_USERNAME}:{ORACLE_PASSWORD}'.encode()).decode()}"
# ============================================================================


def build_soap_envelope(employee_code: str) -> str:
    """
    Build SOAP envelope matching SOAPUI format exactly.
    
    Args:
        employee_code: Employee code to query
        
    Returns:
        Complete SOAP envelope as string
    """
    # Escape XML special characters if present
    if any(char in employee_code for char in ['<', '>', '&']):
        import xml.sax.saxutils
        safe_employee_code = xml.sax.saxutils.escape(employee_code)
    else:
        safe_employee_code = employee_code
    
    # Build SOAP envelope exactly as per Oracle specification (matching SOAPUI)
    # The XML comments are part of the working SOAPUI request structure
    soap_envelope = f"""<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:pub="http://xmlns.oracle.com/oxp/service/PublicReportService">
   <soap:Header/>
   <soap:Body>
      <pub:runReport>
         <pub:reportRequest>
           <pub:parameterNameValues>
               <!--Zero or more repetitions:-->
               <pub:item>
                  <pub:name>{PARAMETER_NAME}</pub:name>
                  <pub:values>
                     <!--Zero or more repetitions:-->
                     <pub:item>{safe_employee_code}</pub:item>
                  </pub:values>
               </pub:item>
            </pub:parameterNameValues>
            <pub:reportAbsolutePath>{REPORT_PATH}</pub:reportAbsolutePath>
            <pub:sizeOfDataChunkDownload>-1</pub:sizeOfDataChunkDownload>
         </pub:reportRequest>
      </pub:runReport>
   </soap:Body>
</soap:Envelope>"""
    
    return soap_envelope.strip()


def print_soap_request_details(soap_envelope: str, employee_code: str):
    """Print detailed SOAP request information for debugging."""
    print(f"\n{'='*80}")
    print(f"SOAP REQUEST DETAILS")
    print(f"{'='*80}")
    print(f"URL: {ORACLE_URL}")
    print(f"Method: POST")
    print(f"Employee Code: {employee_code}")
    print(f"Parameter Name: {PARAMETER_NAME}")
    print(f"Parameter Value: {employee_code}")
    print(f"Report Path: {REPORT_PATH}")
    print(f"\nSOAP Envelope Length: {len(soap_envelope)} characters")
    print(f"SOAP Envelope (first 500 chars):")
    print(soap_envelope[:500])
    print(f"\nFULL SOAP ENVELOPE:")
    print(soap_envelope)
    print(f"{'='*80}\n")


def print_request_headers(headers: dict):
    """Print HTTP request headers."""
    print(f"\n{'='*80}")
    print(f"HTTP REQUEST HEADERS")
    print(f"{'='*80}")
    for key, value in headers.items():
        if key.lower() == 'authorization':
            # Show only first part of auth header for security
            auth_value = value.split(' ')[0] if ' ' in value else value[:20]
            print(f"{key}: {auth_value} [REDACTED]")
        else:
            print(f"{key}: {value}")
    print(f"{'='*80}\n")


def send_oracle_request(employee_code: str) -> requests.Response:
    """
    Send SOAP request to Oracle API.
    
    Args:
        employee_code: Employee code to query
        
    Returns:
        requests.Response object
    """
    # Build SOAP envelope
    soap_envelope = build_soap_envelope(employee_code)
    
    # Print request details
    print_soap_request_details(soap_envelope, employee_code)
    
    # Set up headers (matching SOAPUI format with Basic Auth)
    headers = {
        'Content-Type': 'application/soap+xml; charset=utf-8',
        'SOAPAction': '',  # Empty SOAPAction for SOAP 1.2
        'Authorization': AUTH_HEADER  # Basic authentication header
    }
    
    print_request_headers(headers)
    
    print(f"\n{'='*80}")
    print(f"SENDING REQUEST TO ORACLE")
    print(f"{'='*80}")
    print(f"Environment: {ENVIRONMENT}")
    print(f"URL: {ORACLE_URL}")
    print(f"Username: {ORACLE_USERNAME}")
    print(f"Authorization: Basic [REDACTED]")
    print(f"Timeout: {ORACLE_TIMEOUT}s")
    print(f"SSL Verify: {ORACLE_VERIFY_SSL}")
    print(f"Report Path: {REPORT_PATH}")
    print(f"{'='*80}\n")
    
    # Send request (no auth parameter, using Authorization header instead)
    try:
        response = requests.post(
            ORACLE_URL,
            data=soap_envelope.encode('utf-8'),
            headers=headers,
            timeout=ORACLE_TIMEOUT,
            verify=ORACLE_VERIFY_SSL
        )
        return response
    except requests.exceptions.Timeout:
        print("ERROR: Request timed out")
        raise
    except requests.exceptions.ConnectionError as e:
        print(f"ERROR: Connection error - {str(e)}")
        raise
    except Exception as e:
        print(f"ERROR: Unexpected error - {str(e)}")
        raise


def print_raw_response(response: requests.Response):
    """Print raw response data."""
    print(f"\n{'='*80}")
    print(f"RAW RESPONSE DATA")
    print(f"{'='*80}")
    print(f"Status Code: {response.status_code}")
    print(f"Status Reason: {response.reason}")
    print(f"\nResponse Headers:")
    for key, value in response.headers.items():
        print(f"  {key}: {value}")
    print(f"\nResponse Content Length: {len(response.content)} bytes")
    print(f"Response Encoding: {response.encoding}")
    print(f"\nRAW RESPONSE BODY (Full):")
    print("-" * 80)
    if response.text:
        print(response.text)
    else:
        print("No text content")
    print("-" * 80)
    print(f"{'='*80}\n")


def print_formatted_xml_response(response: requests.Response):
    """Print formatted/pretty-printed XML response."""
    print(f"\n{'='*80}")
    print(f"FORMATTED XML RESPONSE")
    print(f"{'='*80}")
    try:
        # Try to parse and pretty print
        dom = xml.dom.minidom.parseString(response.content)
        pretty_xml = dom.toprettyxml()
        print(pretty_xml)
    except Exception as e:
        print(f"Could not format XML: {str(e)}")
        print("Showing raw response instead:")
        print(response.text)
    print(f"{'='*80}\n")


def extract_soap_fault(response: requests.Response) -> Optional[str]:
    """
    Extract SOAP fault message from response.
    
    Args:
        response: requests.Response object
        
    Returns:
        Fault message string or None
    """
    try:
        root = ET.fromstring(response.content)
        
        # Try different namespace variations for fault message
        fault_paths = [
            './/{http://www.w3.org/2003/05/soap-envelope}Text',
            './/{http://www.w3.org/2003/05/soap-envelope}faultstring',
            './/{http://schemas.xmlsoap.org/soap/envelope/}faultstring',
            './/faultstring',
            './/Text',
            './/{http://www.w3.org/2003/05/soap-envelope}Reason',
            './/Reason',
        ]
        
        for fault_path in fault_paths:
            fault_elem = root.find(fault_path)
            if fault_elem is not None and fault_elem.text:
                return fault_elem.text.strip()
        
        # Try to find any text in fault-related elements
        for elem in root.iter():
            if elem.text and ('fault' in elem.tag.lower() or 'error' in elem.tag.lower()):
                return elem.text.strip()
        
        return None
    except Exception:
        return None


def parse_successful_response(response: requests.Response) -> Dict:
    """
    Parse successful Oracle response (status 200).
    
    Args:
        response: requests.Response object
        
    Returns:
        Dictionary with parsed data
    """
    try:
        root = ET.fromstring(response.content)
        namespaces = {
            'env': 'http://www.w3.org/2003/05/soap-envelope',
            'ns2': 'http://xmlns.oracle.com/oxp/service/PublicReportService'
        }
        
        report_bytes = root.find('.//ns2:reportBytes', namespaces)
        if report_bytes is not None and report_bytes.text:
            # Decode base64 data
            decoded_data = base64.b64decode(report_bytes.text)
            # Remove BOM and decode
            csv_data = decoded_data.decode('utf-8-sig')
            
            # Parse CSV
            lines = csv_data.strip().split('\n')
            if len(lines) >= 2:
                import csv as csv_module
                from io import StringIO
                
                csv_reader = csv_module.reader(StringIO(csv_data))
                rows = list(csv_reader)
                
                if len(rows) >= 2:
                    headers = [h.strip() for h in rows[0]]
                    values = [v.strip() if v else '' for v in rows[1]]
                    profile = dict(zip(headers, values))
                    
                    # Keep I12 field as-is (base64 encoded, no decryption)
                    if 'I12' in profile:
                        profile['I12'] = profile['I12']  # Keep as base64 string
                    
                    return {
                        'success': True,
                        'data': profile,
                        'raw_csv': csv_data,
                        'raw_base64': report_bytes.text
                    }
        
        return {
            'success': False,
            'message': 'No report data found in response',
            'data': None
        }
    except Exception as e:
        return {
            'success': False,
            'message': f'Error parsing response: {str(e)}',
            'data': None
        }


def print_response_summary(response: requests.Response, parsed_data: Optional[Dict] = None):
    """Print summary of the response."""
    print(f"\n{'='*80}")
    print(f"RESPONSE SUMMARY")
    print(f"{'='*80}")
    print(f"Status Code: {response.status_code}")
    print(f"Success: {response.status_code == 200}")
    
    if response.status_code != 200:
        fault_message = extract_soap_fault(response)
        print(f"Error: {fault_message if fault_message else 'Unknown error'}")
    else:
        if parsed_data:
            print(f"Data Retrieved: {parsed_data.get('success', False)}")
            if parsed_data.get('success'):
                print(f"Fields Found: {len(parsed_data.get('data', {}))}")
    
    print(f"{'='*80}\n")


def print_employee_data(parsed_data: Dict):
    """Print employee profile data."""
    if not parsed_data.get('success'):
        return
    
    data = parsed_data.get('data', {})
    
    print(f"\n{'='*80}")
    print(f"EMPLOYEE PROFILE DATA")
    print(f"{'='*80}")
    
    for key, value in data.items():
        if key == 'I12':
            # Show I12 as base64 (no decryption)
            print(f"{key}: [Base64 Image Data - {len(value)} characters]")
            print(f"  Preview: {value[:100]}...")
        else:
            print(f"{key}: {value}")
    
    print(f"\n{'='*80}")
    print(f"RAW CSV DATA")
    print(f"{'='*80}")
    print(parsed_data.get('raw_csv', 'N/A'))
    print(f"{'='*80}\n")
    
    print(f"\n{'='*80}")
    print(f"RAW BASE64 DATA (First 500 chars)")
    print(f"{'='*80}")
    print(parsed_data.get('raw_base64', 'N/A')[:500])
    print(f"{'='*80}\n")
    
    # JSON format (excluding binary data)
    print(f"\n{'='*80}")
    print(f"DATA AS JSON")
    print(f"{'='*80}")
    json_data = {k: v for k, v in data.items() if k != 'I12'}
    if 'I12' in data:
        json_data['I12'] = f"[Base64 - {len(data['I12'])} chars]"
    print(json.dumps(json_data, indent=2, ensure_ascii=False))
    print(f"{'='*80}\n")


def test_oracle_service(employee_code: str):
    """
    Main test function for Oracle service.
    
    Args:
        employee_code: Employee code to test
    """
    print(f"\n{'='*80}")
    print(f"ORACLE SERVICE TEST")
    print(f"{'='*80}")
    print(f"Environment: {ENVIRONMENT}")
    print(f"Employee Code: {employee_code}")
    print(f"Oracle URL: {ORACLE_URL}")
    print(f"Report Path: {REPORT_PATH}")
    print(f"Timestamp: {__import__('datetime').datetime.now().isoformat()}")
    print(f"{'='*80}\n")
    
    try:
        # Send request
        response = send_oracle_request(employee_code)
        
        # Print raw response
        print_raw_response(response)
        
        # Print formatted XML
        print_formatted_xml_response(response)
        
        # Print summary
        parsed_data = None
        if response.status_code == 200:
            parsed_data = parse_successful_response(response)
            print_response_summary(response, parsed_data)
            if parsed_data and parsed_data.get('success'):
                print_employee_data(parsed_data)
        else:
            print_response_summary(response)
            fault_message = extract_soap_fault(response)
            if fault_message:
                print(f"\n{'='*80}")
                print(f"SOAP FAULT MESSAGE")
                print(f"{'='*80}")
                print(fault_message)
                print(f"{'='*80}\n")
        
        return {
            'success': response.status_code == 200,
            'status_code': response.status_code,
            'response': response,
            'parsed_data': parsed_data
        }
        
    except requests.exceptions.Timeout:
        print(f"\n{'='*80}")
        print(f"ERROR: Request timed out after {ORACLE_TIMEOUT} seconds")
        print(f"{'='*80}\n")
        return {'success': False, 'error': 'Timeout'}
    except requests.exceptions.ConnectionError as e:
        print(f"\n{'='*80}")
        print(f"ERROR: Connection error - {str(e)}")
        print(f"{'='*80}\n")
        return {'success': False, 'error': f'Connection error: {str(e)}'}
    except Exception as e:
        print(f"\n{'='*80}")
        print(f"ERROR: Unexpected error - {str(e)}")
        print(f"Error Type: {type(e).__name__}")
        import traceback
        print(f"Traceback:")
        print(traceback.format_exc())
        print(f"{'='*80}\n")
        return {'success': False, 'error': str(e)}


if __name__ == "__main__":
    # Run the test with the configured employee code
    result = test_oracle_service(EMPLOYEE_CODE)
    
    # Final summary
    print(f"\n{'='*80}")
    print(f"TEST COMPLETED")
    print(f"{'='*80}")
    print(f"Success: {result.get('success', False)}")
    if 'error' in result:
        print(f"Error: {result['error']}")
    if 'status_code' in result:
        print(f"Status Code: {result['status_code']}")
    print(f"{'='*80}\n")
