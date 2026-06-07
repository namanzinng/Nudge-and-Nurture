
import ssl
import socket
import sys
import os
from urllib.request import urlopen
from urllib.error import URLError

def get_certificate_chain(hostname, port=443):
    print(f"Connecting to {hostname}:{port}...")
    # Set default settings module for Django if needed, though this script uses ssl mainly
    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'n2n_app.settings')
    
    context = ssl.create_default_context()
    context.check_hostname = False
    context.verify_mode = ssl.CERT_NONE
    
    try:
        with socket.create_connection((hostname, port)) as sock:
            with context.wrap_socket(sock, server_hostname=hostname) as ssock:
                print("Connection established. Retrieving leaf certificate...")
                der_cert = ssock.getpeercert(True)
                pem_cert = ssl.DER_cert_to_PEM_cert(der_cert)
                print("Leaf certificate retrieved.")
                return pem_cert, der_cert

    except Exception as e:
        print(f"Error fetching leaf cert: {e}")
        return None, None

def fetch_issuer_cert(der_cert):
    """
    Attempt to find AIA CA Issuers URL and download the intermediate.
    Returns (PEM, DER) tuple or (None, None).
    """
    try:
        from cryptography import x509
        from cryptography.hazmat.backends import default_backend
        from cryptography.x509.oid import ExtensionOID, AuthorityInformationAccessOID
        
        cert = x509.load_der_x509_certificate(der_cert, default_backend())
        try:
            aia = cert.extensions.get_extension_for_oid(ExtensionOID.AUTHORITY_INFORMATION_ACCESS)
            for access_description in aia.value:
                if access_description.access_method == AuthorityInformationAccessOID.CA_ISSUERS:
                    issuer_url = access_description.access_location.value
                    print(f"Found Issuer URL via AIA: {issuer_url}")
                    return download_cert_from_url(issuer_url)
        except x509.ExtensionNotFound:
            print("No AIA extension found in certificate.")
            
    except ImportError:
        print("Warning: 'cryptography' library not found. Cannot parse AIA.")
        
    except Exception as e:
        print(f"Error parsing certificate for AIA: {e}")
        
    return None, None

def download_cert_from_url(url):
    print(f"Downloading issuer certificate from {url}...")
    try:
        with urlopen(url) as response:
            content = response.read()
            # Content might be DER or PEM.
            der_content = content
            pem_content = ""
            
            if b"-----BEGIN CERTIFICATE-----" in content:
                print("Downloaded certificate is PEM.")
                pem_content = content.decode('utf-8')
                # Convert PEM to DER for next recursion?
                # We need DER for x509.load_der... or we change load to auto.
                # Simplified: if PEM, try to convert to DER for return.
                try:
                   pem_header = "-----BEGIN CERTIFICATE-----"
                   pem_footer = "-----END CERTIFICATE-----"
                   import base64
                   clean_pem = pem_content.replace(pem_header, "").replace(pem_footer, "").replace("\n", "").replace("\r", "")
                   der_content = base64.b64decode(clean_pem)
                except:
                   pass # Keep original content if conversion fails, might break recursion but better than crashing
            else:
                print("Downloaded certificate is likely DER. Converting to PEM...")
                der_content = content
                pem_content = ssl.DER_cert_to_PEM_cert(content)
            
            return pem_content, der_content
            
    except Exception as e:
        print(f"Failed to download issuer certificate: {e}")
        return None, None

if __name__ == "__main__":
    hostname = "ekjy.fa.em2.oraclecloud.com"
    output_file = r"c:\Users\nnegi\OneDrive - Black Box\Desktop\Projects\lms-backend\lms_app\lms_api\certs\oracle_chain_bundle.pem"
    root_path = r"c:\Users\nnegi\OneDrive - Black Box\Desktop\Projects\lms-backend\lms_app\lms_api\certs\DigiCertTLSECCP384RootG5.crt.pem"

    print(f"Fetching certificate chain for {hostname}...")
    leaf_pem, leaf_der = get_certificate_chain(hostname)
    
    chain_content = ""
    
    if leaf_pem:
        chain_content += leaf_pem
        
        current_der = leaf_der
        # Try to get chain (max depth 3 to avoid loops)
        for i in range(3): 
            if not current_der:
                break
                
            issuer_pem, issuer_der = fetch_issuer_cert(current_der)
            if issuer_pem:
                chain_content += "\n" + issuer_pem
                current_der = issuer_der
                print(f"Added Certificate to bundle (Level {i+1}).")
            else:
                print("No more issuers found via AIA.")
                current_der = None
        
        # We generally don't need to append the local root if we fetched the full chain via AIA,
        # unless the last fetched cert was an intermediate and the Root AIA is missing or it's not online.
        # But if we fetched the Root via AIA, it's there.
        # Let's check if the last cert looks like a root (Issuer == Subject), but parsing that is hard without crypto lib object.
        # Safest is: If we fetched something, great. If not, append local fallback.
        
        # Save
        with open(output_file, 'w') as f:
            f.write(chain_content)
        print(f"Successfully saved certificate chain to {output_file}")
        
    else:
        print("Failed to retrieve leaf certificate. Aborting.")
