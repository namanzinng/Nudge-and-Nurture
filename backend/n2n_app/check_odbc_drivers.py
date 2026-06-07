"""
Check available ODBC drivers on the system
"""
import pyodbc

print("Available ODBC Drivers:")
print("-" * 50)
drivers = pyodbc.drivers()
if drivers:
    for i, driver in enumerate(drivers, 1):
        print(f"{i}. {driver}")
else:
    print("No ODBC drivers found!")
print("-" * 50)
print(f"\nTotal drivers found: {len(drivers)}")
