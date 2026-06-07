"""
Diagnostic script to troubleshoot SQL Server connection issues
"""
import os
import sys
import django
import socket

# Setup Django
sys.path.append(os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'n2n_app.settings')
django.setup()

from django.conf import settings

def check_port(host, port):
    """Check if a port is open"""
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(3)
        result = sock.connect_ex((host, int(port)))
        sock.close()
        return result == 0
    except Exception as e:
        print(f"  Error checking port: {e}")
        return False

def diagnose_connection():
    """Diagnose database connection issues"""
    db_config = settings.DATABASES['default']
    
    print("=" * 60)
    print("SQL Server Connection Diagnostics")
    print("=" * 60)
    
    print(f"\n1. Current Configuration:")
    print(f"   Database: {db_config['NAME']}")
    print(f"   Host: {db_config['HOST']}")
    print(f"   Port: {db_config['PORT']}")
    print(f"   Engine: {db_config['ENGINE']}")
    print(f"   Driver: {db_config['OPTIONS'].get('driver', 'Not specified')}")
    print(f"   Trusted Connection: {db_config['OPTIONS'].get('Trusted_Connection', 'Not specified')}")
    
    print(f"\n2. Network Connectivity:")
    host = db_config['HOST'] or 'localhost'
    port = db_config['PORT'] or '1433'
    
    print(f"   Checking if port {port} is open on {host}...")
    if check_port(host, port):
        print(f"   ✓ Port {port} is OPEN and accessible")
    else:
        print(f"   ✗ Port {port} is CLOSED or not accessible")
        print(f"   Possible causes:")
        print(f"     - SQL Server service is not running")
        print(f"     - TCP/IP protocol is not enabled in SQL Server")
        print(f"     - Windows Firewall is blocking the connection")
        print(f"     - SQL Server is using a different port")
    
    print(f"\n3. Common SQL Server Connection Strings:")
    print(f"   Default instance: localhost,1433 or localhost\\MSSQLSERVER")
    print(f"   Named instance: localhost\\INSTANCENAME or localhost,<port>")
    print(f"   If using named instance, try: HOST='localhost\\INSTANCENAME'")
    
    print(f"\n4. Troubleshooting Steps:")
    print(f"   a) Check if SQL Server service is running:")
    print(f"      - Open Services (services.msc)")
    print(f"      - Look for 'SQL Server (MSSQLSERVER)' or your instance name")
    print(f"   b) Check SQL Server Configuration Manager:")
    print(f"      - Enable TCP/IP protocol")
    print(f"      - Check TCP/IP port (usually 1433)")
    print(f"   c) Try connecting with SQL Server Management Studio first")
    print(f"   d) If using named instance, update HOST in settings.py")
    
    print(f"\n5. Alternative Connection Formats to Try:")
    print(f"   Option 1: Default instance")
    print(f"      HOST: 'localhost' or '127.0.0.1'")
    print(f"      PORT: '1433'")
    print(f"   Option 2: Named instance (if applicable)")
    print(f"      HOST: 'localhost\\INSTANCENAME'")
    print(f"      PORT: '' (leave empty)")
    print(f"   Option 3: With server name")
    print(f"      HOST: 'YOUR-PC-NAME\\INSTANCENAME'")
    print(f"      PORT: '' (leave empty)")
    
    print("\n" + "=" * 60)

if __name__ == "__main__":
    diagnose_connection()
