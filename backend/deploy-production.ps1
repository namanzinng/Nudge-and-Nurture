# LMS Backend Production Deployment Script
# Run this script to prepare and deploy the backend for production

param(
    [string]$SecretKey = "",
    [string]$AllowedHosts = "172.24.102.94",
    [string]$CorsOrigins = "http://172.24.102.94:8100",
    [string]$CsrfOrigins = "http://172.24.102.94:8100,http://172.24.102.94:8101"
)

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "LMS Backend Production Deployment" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Check if running as Administrator (for IIS operations)
$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host "WARNING: Not running as Administrator. Some operations may require admin rights." -ForegroundColor Yellow
}

# Navigate to backend directory
$backendPath = "D:\Development\LMS\lms-backend\lms_app"
if (-not (Test-Path $backendPath)) {
    Write-Host "ERROR: Backend directory not found: $backendPath" -ForegroundColor Red
    exit 1
}

Set-Location $backendPath
Write-Host "Working directory: $backendPath" -ForegroundColor Green

# Step 1: Activate virtual environment
Write-Host ""
Write-Host "Step 1: Activating virtual environment..." -ForegroundColor Yellow
if (Test-Path ".\venv\Scripts\Activate.ps1") {
    .\venv\Scripts\Activate.ps1
    Write-Host "Virtual environment activated" -ForegroundColor Green
} else {
    Write-Host "ERROR: Virtual environment not found. Creating..." -ForegroundColor Red
    python -m venv venv
    .\venv\Scripts\Activate.ps1
    Write-Host "Virtual environment created and activated" -ForegroundColor Green
}

# Step 2: Install/Update dependencies
Write-Host ""
Write-Host "Step 2: Installing dependencies..." -ForegroundColor Yellow
pip install -r ..\requirements.txt
pip install wfastcgi
Write-Host "Dependencies installed" -ForegroundColor Green

# Step 3: Generate Secret Key if not provided
Write-Host ""
Write-Host "Step 3: Generating/Setting Secret Key..." -ForegroundColor Yellow
if ([string]::IsNullOrEmpty($SecretKey)) {
    Write-Host "Generating new secret key..." -ForegroundColor Cyan
    $SecretKey = python -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
    Write-Host "Generated Secret Key: $SecretKey" -ForegroundColor Green
    Write-Host "IMPORTANT: Save this secret key securely!" -ForegroundColor Yellow
} else {
    Write-Host "Using provided secret key" -ForegroundColor Green
}

# Step 4: Set Environment Variables
Write-Host ""
Write-Host "Step 4: Setting production environment variables..." -ForegroundColor Yellow
$env:DJANGO_PRODUCTION = "True"
$env:DJANGO_SECRET_KEY = $SecretKey
$env:DJANGO_ALLOWED_HOSTS = $AllowedHosts
$env:DJANGO_CORS_ALLOWED_ORIGINS = $CorsOrigins
$env:DJANGO_CSRF_TRUSTED_ORIGINS = $CsrfOrigins
$env:ORACLE_ENVIRONMENT = "PROD"
$env:EMAIL_USE_CONSOLE = "False"
Write-Host "Environment variables set" -ForegroundColor Green

# Step 5: Run Database Migrations
Write-Host ""
Write-Host "Step 5: Running database migrations..." -ForegroundColor Yellow
python manage.py migrate
if ($LASTEXITCODE -eq 0) {
    Write-Host "Migrations completed" -ForegroundColor Green
} else {
    Write-Host "ERROR: Migrations failed. Check database connection." -ForegroundColor Red
    exit 1
}

# Step 6: Collect Static Files
Write-Host ""
Write-Host "Step 6: Collecting static files..." -ForegroundColor Yellow
python manage.py collectstatic --noinput
if ($LASTEXITCODE -eq 0) {
    Write-Host "Static files collected" -ForegroundColor Green
} else {
    Write-Host "WARNING: Static files collection had issues" -ForegroundColor Yellow
}

# Step 7: Run Production Checks
Write-Host ""
Write-Host "Step 7: Running production checks..." -ForegroundColor Yellow
python manage.py check --deploy
if ($LASTEXITCODE -eq 0) {
    Write-Host "Production checks passed" -ForegroundColor Green
} else {
    Write-Host "WARNING: Some production checks failed. Review the output above." -ForegroundColor Yellow
}

# Step 8: Verify web.config exists
Write-Host ""
Write-Host "Step 8: Verifying deployment files..." -ForegroundColor Yellow
if (Test-Path ".\web.config") {
    Write-Host "web.config found" -ForegroundColor Green
    Write-Host "IMPORTANT: Update web.config with your Python path:" -ForegroundColor Yellow
    Write-Host "  - Replace %PYTHON_PATH% with actual Python path (e.g., C:\Python312)" -ForegroundColor Yellow
    Write-Host "  - Replace %APP_PATH% with actual app path (e.g., D:\Development\LMS\lms-backend\lms_app)" -ForegroundColor Yellow
} else {
    Write-Host "WARNING: web.config not found. It should be created." -ForegroundColor Yellow
}

if (Test-Path ".\handler.fcgi") {
    Write-Host "handler.fcgi found" -ForegroundColor Green
} else {
    Write-Host "WARNING: handler.fcgi not found. It should be created." -ForegroundColor Yellow
}

# Step 9: Set File Permissions
Write-Host ""
Write-Host "Step 9: Setting file permissions..." -ForegroundColor Yellow
if ($isAdmin) {
    icacls "$backendPath" /grant "IIS_IUSRS:(OI)(CI)RX" /T
    icacls "$backendPath\logs" /grant "IIS_IUSRS:(OI)(CI)RW" /T
    Write-Host "File permissions set" -ForegroundColor Green
} else {
    Write-Host "Skipping file permissions (requires Administrator)" -ForegroundColor Yellow
    Write-Host "Run as Administrator and execute:" -ForegroundColor Yellow
    Write-Host "  icacls `"$backendPath`" /grant `"IIS_IUSRS:(OI)(CI)RX`" /T" -ForegroundColor Yellow
    Write-Host "  icacls `"$backendPath\logs`" /grant `"IIS_IUSRS:(OI)(CI)RW`" /T" -ForegroundColor Yellow
}

# Step 10: Enable wfastcgi (if admin)
Write-Host ""
Write-Host "Step 10: Enabling wfastcgi..." -ForegroundColor Yellow
if ($isAdmin) {
    Write-Host "Enabling wfastcgi..." -ForegroundColor Cyan
    wfastcgi-enable
    Write-Host "wfastcgi enabled. Note the handler path shown above." -ForegroundColor Green
    Write-Host "Update web.config with the handler path." -ForegroundColor Yellow
} else {
    Write-Host "Skipping wfastcgi enable (requires Administrator)" -ForegroundColor Yellow
    Write-Host "Run as Administrator and execute: wfastcgi-enable" -ForegroundColor Yellow
}

# Summary
Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Deployment Preparation Complete!" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next Steps:" -ForegroundColor Yellow
Write-Host "1. Update web.config with:" -ForegroundColor White
Write-Host "   - Python path (replace %PYTHON_PATH%)" -ForegroundColor White
Write-Host "   - Application path (replace %APP_PATH%)" -ForegroundColor White
Write-Host "   - Handler path from wfastcgi-enable output" -ForegroundColor White
Write-Host ""
Write-Host "2. Configure IIS:" -ForegroundColor White
Write-Host "   - Create Application Pool: LMSBackendPool" -ForegroundColor White
Write-Host "   - Create Website: LMSBackend" -ForegroundColor White
Write-Host "   - Set physical path: $backendPath" -ForegroundColor White
Write-Host "   - Set port: 8101 (or your preferred port)" -ForegroundColor White
Write-Host ""
Write-Host "3. Set Environment Variables in IIS Application Pool:" -ForegroundColor White
Write-Host "   - DJANGO_PRODUCTION = True" -ForegroundColor White
Write-Host "   - DJANGO_SECRET_KEY = $SecretKey" -ForegroundColor White
Write-Host "   - DJANGO_ALLOWED_HOSTS = $AllowedHosts" -ForegroundColor White
Write-Host "   - DJANGO_CORS_ALLOWED_ORIGINS = $CorsOrigins" -ForegroundColor White
Write-Host "   - DJANGO_CSRF_TRUSTED_ORIGINS = $CsrfOrigins" -ForegroundColor White
Write-Host "   - ORACLE_ENVIRONMENT = PROD" -ForegroundColor White
Write-Host "   - EMAIL_USE_CONSOLE = False" -ForegroundColor White
Write-Host ""
Write-Host "4. Configure Firewall (if needed):" -ForegroundColor White
Write-Host "   New-NetFirewallRule -DisplayName `"LMS Backend HTTP`" -Direction Inbound -LocalPort 8101 -Protocol TCP -Action Allow" -ForegroundColor White
Write-Host ""
Write-Host "5. Test the deployment:" -ForegroundColor White
Write-Host "   curl http://localhost:8101/api/" -ForegroundColor White
Write-Host ""
Write-Host "IMPORTANT: Save your secret key securely!" -ForegroundColor Red
Write-Host "Secret Key: $SecretKey" -ForegroundColor Red
Write-Host ""
