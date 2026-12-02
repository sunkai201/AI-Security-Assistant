# Windows release signing. The password is protected for the current Windows user by DPAPI.
[CmdletBinding()]
param([string]$SigningDirectory = (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'CampusAssistantSigning'),
      [switch]$Standalone)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$tools = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'CampusAndroidBuild'
if (-not $env:JAVA_HOME) { $env:JAVA_HOME = (Get-ChildItem $tools -Directory -Filter 'jdk-17*' | Select-Object -First 1).FullName }
if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = Join-Path $tools 'sdk' }
if (-not $env:GRADLE_USER_HOME) { $env:GRADLE_USER_HOME = Join-Path $tools 'gradle-cache' }
$variant = if ($Standalone) { 'standalone' } else { 'release' }
$task = if ($Standalone) { ':app:assembleStandalone' } else { ':app:assembleRelease' }
& "$PSScriptRoot/gradlew.bat" -p $PSScriptRoot $task --console=plain
if ($LASTEXITCODE) { throw 'Release build failed' }
$store = Join-Path $SigningDirectory 'campus-release.p12'
$protected = Join-Path $SigningDirectory 'password.dpapi'
$alias = 'campus-release'
$signer = Join-Path $env:ANDROID_HOME 'build-tools/34.0.0/apksigner.bat'
New-Item -ItemType Directory -Force -Path (Join-Path $root 'artifacts') | Out-Null
$output = Join-Path $root "artifacts/AI-Security-Assistant-1.3.0-$variant.apk"
if ($Standalone -and !(Test-Path $store)) { throw 'Existing release signing identity required for standalone build' }
if ((Test-Path $store) -ne (Test-Path $protected)) { throw 'Signing files incomplete. Restore the original signing credentials.' }
try {
    if (!(Test-Path $store)) {
        New-Item -ItemType Directory -Force -Path $SigningDirectory | Out-Null
        $bytes = New-Object byte[] 36
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $env:CAMPUS_SIGN_PASS = [Convert]::ToBase64String($bytes)
        ConvertTo-SecureString $env:CAMPUS_SIGN_PASS -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $protected
        & "$env:JAVA_HOME/bin/keytool.exe" -genkeypair -keystore $store -storetype PKCS12 -storepass:env CAMPUS_SIGN_PASS -alias $alias -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Campus Information Safety Assistant'
        if ($LASTEXITCODE) { throw 'Signing identity generation failed' }
    } else {
        $secure = Get-Content $protected | ConvertTo-SecureString
        $env:CAMPUS_SIGN_PASS = [Net.NetworkCredential]::new('', $secure).Password
    }
    & $signer sign --ks $store --ks-key-alias $alias --ks-pass env:CAMPUS_SIGN_PASS --v4-signing-enabled false --out $output "$PSScriptRoot/app/build/outputs/apk/$variant/app-$variant-unsigned.apk"
    if ($LASTEXITCODE) { throw 'APK signing failed' }
    & $signer verify --verbose --print-certs $output
    if ($LASTEXITCODE) { throw 'APK signature verification failed' }
    Get-FileHash $output
} finally {
    Remove-Item Env:CAMPUS_SIGN_PASS -ErrorAction SilentlyContinue
}
