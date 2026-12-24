# Novara Financial — Development Operations Setup

## 1. Prerequisites (Windows 10/11 & Cross-Platform)
- **Node.js**: v20.x or v22.x LTS (tested on Node v22)
- **Package Manager**: pnpm (v9+) or npm (v10+)
- **Container Runtime**: Docker Desktop for Windows with WSL 2 backend
- **Shell**: Windows PowerShell 5.1+ or PowerShell 7+

---

## 2. Step-by-Step Setup Guide

### Step 1: Clone and Configure Environment
In PowerShell:
```powershell
# Copy safe placeholder environment file
Copy-Item .env.example .env
```

### Step 2: Install Workspace Dependencies
```powershell
pnpm install
# OR if using npm:
npm install
```

### Step 3: Start Local Infrastructure Services

#### Option A: Windows Native PostgreSQL 16 (Preferred when Docker Desktop is not present)
Start the native PostgreSQL 16 server daemon:
```powershell
& "C:\Users\u\postgres16\pgsql\bin\postgres.exe" -D "C:\Users\u\postgres16\data" -p 5432
```
Create the development and test databases:
```powershell
$env:PGPASSWORD = "novara_dev_only"
& "C:\Users\u\postgres16\pgsql\bin\createdb.exe" -h 127.0.0.1 -p 5432 -U novara novara_financial_dev
& "C:\Users\u\postgres16\pgsql\bin\createdb.exe" -h 127.0.0.1 -p 5432 -U novara novara_financial_test
```

#### Option B: Docker Desktop (Docker Compose)
Start PostgreSQL 16 and Redis 7 in detached mode:
```powershell
docker compose up -d
```

Verify container health:
```powershell
docker compose ps
```

You should see:
- `novara-postgres` on port `5432` (healthy)
- `novara-redis` on port `6379` (healthy)

### Step 4: Run Prisma Schema Validation & Migration Deployment
```powershell
# Validate Prisma schema
bun run db:validate

# Deploy migrations to dev database
bunx prisma migrate deploy --schema=packages/database/prisma/schema.prisma

# Check migration status
bunx prisma migrate status --schema=packages/database/prisma/schema.prisma

# Deploy migrations to test database
$env:DATABASE_URL = "postgresql://novara:novara_dev_only@localhost:5432/novara_financial_test?schema=public"
bunx prisma migrate deploy --schema=packages/database/prisma/schema.prisma
```

### Step 5: Resetting Disposable Development Data
To reset disposable development or test data:
```powershell
# Recreate clean test database
$env:PGPASSWORD = "novara_dev_only"
& "C:\Users\u\postgres16\pgsql\bin\dropdb.exe" -h 127.0.0.1 -p 5432 -U novara novara_financial_test
& "C:\Users\u\postgres16\pgsql\bin\createdb.exe" -h 127.0.0.1 -p 5432 -U novara novara_financial_test
bunx prisma migrate deploy --schema=packages/database/prisma/schema.prisma
```

### Step 6: Run Automated Tests
```powershell
# Run full unit & system test suite (132 tests)
bun test

# Run real PostgreSQL integration test suite (16 tests)
bun run test:integration
```

### Step 6: Start Backend API
```powershell
npm run dev:api
```

Test the health check endpoint:
```powershell
Invoke-RestMethod -Uri "http://localhost:3333/api/v1/health" -Method Get
```

Expected response:
```json
{
  "success": true,
  "data": {
    "status": "ok",
    "service": "novara-api",
    "version": "0.1.0-alpha.1",
    "environment": "development",
    "timestamp": "2026-10-30T...",
    "uptimeSeconds": 14
  }
}
```

```

---

## 3. Authentication & RBAC Verification in Windows PowerShell

### 3.1 Run Automated Test Suite (All Invariants)
```powershell
# Run all tests (Double-entry invariants, Currency precision, Health, and 15 Auth security suites)
bun test
# OR via npm:
npm test
```

### 3.2 Customer Registration
```powershell
$regBody = @{
    email = "testcustomer@novara.dev"
    password = "StrongPassword123!"
    role = "INDIVIDUAL"
    market = "US"
} | ConvertTo-Json

$regResponse = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/register" -Method Post -Body $regBody -ContentType "application/json"
$regResponse | ConvertTo-Json -Depth 4
```

### 3.3 Inspect Simulated Development Outbox
```powershell
$outbox = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/dev-outbox" -Method Get
$verifyToken = $outbox.data.messages[0].token
Write-Host "Simulated Verification Token: $verifyToken"
```

### 3.4 Verify Customer Email
```powershell
$verifyBody = @{ token = $verifyToken } | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/verify-email" -Method Post -Body $verifyBody -ContentType "application/json"
```

### 3.5 Customer Login & Token Retrieval
```powershell
$loginBody = @{
    email = "testcustomer@novara.dev"
    password = "StrongPassword123!"
} | ConvertTo-Json

$loginRes = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/login" -Method Post -Body $loginBody -ContentType "application/json"
$accessToken = $loginRes.data.tokens.accessToken
$refreshToken = $loginRes.data.tokens.refreshToken
$userId = $loginRes.data.user.id

Write-Host "Logged In User: $userId"
Write-Host "Access Token (JWT): $accessToken"
```

### 3.6 Query Active Sessions
```powershell
$authHeader = @{ Authorization = "Bearer $accessToken" }
$sessions = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/sessions" -Method Get -Headers $authHeader
$sessions | ConvertTo-Json -Depth 4
```

### 3.7 Refresh-Token Rotation & Reuse Detection
```powershell
# Rotate refresh token
$refreshBody = @{ refreshToken = $refreshToken } | ConvertTo-Json
$refreshRes = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/refresh" -Method Post -Body $refreshBody -ContentType "application/json"
$newRefreshToken = $refreshRes.data.tokens.refreshToken
Write-Host "Rotated New Refresh Token: $newRefreshToken"

# Attempt Replay of Old Token (Triggers Security Invalidation)
try {
    Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/refresh" -Method Post -Body $refreshBody -ContentType "application/json"
} catch {
    Write-Host "Security Alert Caught (Status Code):" $_.Exception.Response.StatusCode.value__
}
```

### 3.8 TOTP Multi-Factor Authentication Enrollment
```powershell
$mfaEnroll = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/mfa/enroll" -Method Post -Headers $authHeader
Write-Host "Base32 MFA Secret:" $mfaEnroll.data.secret
Write-Host "Recovery Codes:" ($mfaEnroll.data.recoveryCodes -join ", ")
```

### 3.9 Customer Ownership Isolation Guard Test
```powershell
# Customer attempts to access another user's profile
try {
    Invoke-RestMethod -Uri "http://localhost:3000/api/v1/users/usr-biz-002/profile" -Method Get -Headers $authHeader
} catch {
    Write-Host "Ownership Isolation Enforced (Status Code):" $_.Exception.Response.StatusCode.value__
}
```

### 3.10 Auditor Read-Only Mutation Block Test
```powershell
# Login as READ_ONLY_AUDITOR
$auditorLogin = @{
    email = "auditor@novara.dev"
    password = "TestPassword123!"
} | ConvertTo-Json
$auditorRes = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/auth/login" -Method Post -Body $auditorLogin -ContentType "application/json"
$auditorToken = $auditorRes.data.tokens.accessToken

# Auditor reads audit logs (Allowed)
$auditorHeaders = @{ Authorization = "Bearer $auditorToken" }
$auditView = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/admin/audit-overview" -Method Get -Headers $auditorHeaders
Write-Host "Auditor Overview Loaded: Total Events =" $auditView.data.totalEventsRecorded

# Auditor attempts mutative POST action (Blocked)
try {
    $actionBody = @{ action = "CLOSE_ACCOUNT" } | ConvertTo-Json
    Invoke-RestMethod -Uri "http://localhost:3000/api/v1/admin/actions" -Method Post -Body $actionBody -Headers $auditorHeaders -ContentType "application/json"
} catch {
    Write-Host "Auditor Mutation Blocked (Status Code):" $_.Exception.Response.StatusCode.value__
}
```

---

## 4. Stage 1, Prompt 04: Customer Onboarding, Identity Profiles & KYC Verification

### 4.1 Initialize or Resume Customer Onboarding Session
```powershell
$authHeader = @{ Authorization = "Bearer sim-token-usr-ind-001" }

# Retrieve active or draft onboarding application
$myApp = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/onboarding/my-application" -Method Get -Headers $authHeader
Write-Host "Application ID:" $myApp.data.id
Write-Host "Current Step:" $myApp.data.currentStep
Write-Host "Status:" $myApp.data.status
```

### 4.2 Save Incremental Draft Updates (Save-and-Resume)
```powershell
$draftPayload = @{
    currentStep = "PROFILE_INFORMATION"
    market = "US"
    customerType = "INDIVIDUAL"
    individualProfile = @{
        firstName = "Alex"
        lastName = "Vance"
        dateOfBirth = "1992-05-14"
        nationality = "US"
        countryOfResidence = "US"
        residentialAddress = @{
            streetLine1 = "100 Financial Way"
            city = "New York"
            stateOrProvince = "NY"
            postalCode = "10005"
            country = "US"
        }
    }
    selectedServices = @{
        primaryCurrency = "USD"
        accountType = "WALLET"
        enableRemittances = $true
        enableVirtualCard = $true
        enableMultiCurrencyHoldings = $true
    }
} | ConvertTo-Json -Depth 6

$draftRes = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/onboarding/draft" -Method Put -Body $draftPayload -Headers $authHeader -ContentType "application/json"
Write-Host "Draft Saved. Updated Step:" $draftRes.data.currentStep
```

### 4.3 Query Configurable Market Verification Rules
```powershell
$markets = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/onboarding/markets" -Method Get
$markets.data | Format-Table marketCode, marketName, legalAgeMajority, currency, status
```

### 4.4 Execute Simulated Identity Document Verification
```powershell
$docPayload = @{
    documentType = "PASSPORT"
    documentNumberMasked = "P****4819"
    issuingCountry = "US"
    simulateOutcome = "APPROVE"
} | ConvertTo-Json

$docRes = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/onboarding/verify-document" -Method Post -Body $docPayload -Headers $authHeader -ContentType "application/json"
Write-Host "Verification Status:" $docRes.data.requirement.status
Write-Host "Vault Reference:" $docRes.data.document.storageReference
```

### 4.5 Run Rule-Based Eligibility Assessment
```powershell
$eligibility = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/onboarding/eligibility" -Method Get -Headers $authHeader
Write-Host "Eligible to Submit:" $eligibility.data.isEligible
$eligibility.data.evaluations | Format-Table rule, passed, message
```

### 4.6 Submit Application for Compliance Review
```powershell
$submitRes = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/onboarding/submit" -Method Post -Headers $authHeader
Write-Host "Application Submitted. New Status:" $submitRes.data.status
```

### 4.7 Execute Supervisory Compliance Review Decision
```powershell
# Authenticate as COMPLIANCE_OFFICER
$complianceHeaders = @{ Authorization = "Bearer sim-token-usr-cmp-004" }

$reviewPayload = @{
    decision = "APPROVE"
    reviewNotes = "Simulated regulatory KYC documents verified. Passed OFAC/AML checks. Cleared for Tier 1 Basic account."
    approvedTier = "TIER_1_BASIC"
} | ConvertTo-Json

$reviewRes = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/onboarding/applications/$($submitRes.data.id)/review" -Method Post -Body $reviewPayload -Headers $complianceHeaders -ContentType "application/json"
Write-Host "Review Outcome:" $reviewRes.data.status
```

### 4.8 Inspect Immutable Onboarding Audit History
```powershell
$history = Invoke-RestMethod -Uri "http://localhost:3000/api/v1/onboarding/applications/$($submitRes.data.id)/history" -Method Get -Headers $complianceHeaders
$history.data | Format-Table fromStatus, toStatus, changedBy, reason, createdAt
```

---

## 5. Stopping Infrastructure
```powershell
docker compose down
```
To preserve persistent volume data:
```powershell
docker compose stop
```
