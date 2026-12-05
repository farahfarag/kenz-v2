# Publishes ShopPilot to GitHub as version 1.0.0.
# Run it from this folder:  powershell -ExecutionPolicy Bypass -File ".\git-push.ps1"
#
# BEFORE YOU RUN IT
# 1. Install Git for Windows if you do not have it: https://git-scm.com/download/win
# 2. On github.com: click "+" (top right), then "New repository".
#      - Repository name: shoppilot
#      - Public
#      - DO NOT tick "Add a README", ".gitignore" or a license (the repo must be empty)
#      - Click "Create repository"
# 3. Copy the HTTPS address of the new repo and paste it between the quotes below.
#    The format is exactly:  https://github.com/YOUR-USERNAME/shoppilot.git
#
$RepoUrl = "https://github.com/farahfarag/shoppilot.git"
$Version = "v1.0.0"
# ---------------------------------------------------------------------------

$ErrorActionPreference = "Continue"  # git errors are checked through $LASTEXITCODE
Set-Location $PSScriptRoot

function Fail($msg) { Write-Host $msg -ForegroundColor Red; exit 1 }
function Run-Git { & git.exe @args; if ($LASTEXITCODE -ne 0) { Fail "git $($args -join ' ') failed. Read the message above." } }

if ($RepoUrl -notmatch '^https://github\.com/[A-Za-z0-9._-]+/[A-Za-z0-9._-]+\.git$') {
  Fail "Paste your repo address at the top of this file first. It must look like https://github.com/YOUR-USERNAME/shoppilot.git"
}
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Fail "Git is not installed. Install it from https://git-scm.com/download/win, close this window, open a new one, and run again."
}

# first run: create the repo
if (-not (Test-Path ".git")) { Run-Git init -b main | Out-Null; Write-Host "Created a new git repo." }

# git needs a name and email on every commit (not secret, shown on GitHub)
if (-not (& git config user.name))  { $n = Read-Host "Your name for the commits";  Run-Git config user.name $n }
if (-not (& git config user.email)) { $e = Read-Host "Your email for the commits"; Run-Git config user.email $e }

# safety check 1: the secrets file must be ignored
if (Test-Path "api\.env") {
  & git check-ignore -q "api/.env"
  if ($LASTEXITCODE -ne 0) { Fail "STOP: api\.env is not ignored by git. Nothing was uploaded. Check that .gitignore exists." }
}

Run-Git add -A

# safety check 2: nothing private or huge may be staged
$staged = & git diff --cached --name-only
$bad = $staged | Where-Object { $_ -match '(^|/)\.env$' -or $_ -match '\.(db|sqlite|sqlite3)$' -or $_ -match '(^|/)node_modules/' -or $_ -match '(^|/)\.venv/' -or $_ -match '(^|/)__pycache__/' -or $_ -match '^setup.*\.ps1$' }
if ($bad) { & git reset -q; Fail ("STOP: these files must not be uploaded, nothing was committed:`n" + ($bad -join "`n")) }

& git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { Run-Git commit -m "ShopPilot $Version" | Out-Null; Write-Host "Committed." } else { Write-Host "Nothing new to commit." }

# tag (skip if it already exists)
& git rev-parse -q --verify "refs/tags/$Version" *> $null
if ($LASTEXITCODE -ne 0) { Run-Git tag -a $Version -m "ShopPilot $Version"; Write-Host "Tagged $Version." } else { Write-Host "Tag $Version already exists." }

# remote
& git remote get-url origin *> $null
if ($LASTEXITCODE -ne 0) { Run-Git remote add origin $RepoUrl } else { Run-Git remote set-url origin $RepoUrl }

Write-Host "Uploading... a browser window may open asking you to sign in to GitHub. Sign in there (never type your password in this window)."
Run-Git push -u origin main
Run-Git push origin $Version

$web = $RepoUrl -replace '\.git$', ''
Write-Host ""
Write-Host "Done. Your code is online: $web" -ForegroundColor Green
Write-Host "Next: on GitHub open Releases, Draft a new release, choose tag $Version, and publish it."
