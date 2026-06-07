"""
Quick test script for login endpoint
Usage: python test_login_request.py
"""
import requests
import json

# Test login request
url = "http://localhost:8000/api/login/"
data = {
    "user_id": "S@gmail.com",
    "password": "123"
}

print(f"Testing login request...")
print(f"URL: {url}")
print(f"Data: {json.dumps(data, indent=2)}")
print("\n" + "="*80 + "\n")

try:
    response = requests.post(url, json=data, headers={"Content-Type": "application/json"})
    
    print(f"Status Code: {response.status_code}")
    print(f"Response Headers: {dict(response.headers)}")
    print("\nResponse Body:")
    try:
        response_json = response.json()
        print(json.dumps(response_json, indent=2))
    except:
        print(response.text)
    
    if response.status_code == 200:
        if response_json.get('success'):
            print("\n✓ Login successful!")
            print(f"Token: {response_json.get('token', 'N/A')[:20]}...")
            print(f"User: {response_json.get('user', {}).get('name', 'N/A')}")
            print(f"Role: {response_json.get('role', 'N/A')}")
        else:
            print("\n✗ Login failed!")
            print(f"Message: {response_json.get('message', 'Unknown error')}")
    else:
        print(f"\n✗ Request failed with status {response.status_code}")
        
except requests.exceptions.ConnectionError:
    print("✗ Error: Cannot connect to backend server.")
    print("Make sure the backend is running on http://localhost:8000")
except Exception as e:
    print(f"✗ Error: {str(e)}")
