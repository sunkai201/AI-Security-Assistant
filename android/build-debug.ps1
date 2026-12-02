# Use an explicitly configured toolchain first, then the per-user tools installed for this project.
$ErrorActionPreference = 'Stop'
$toolsDir = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'CampusAndroidBuild'
if (-not $env:JAVA_HOME -and (Test-Path -LiteralPath $toolsDir)) {
    $jdk = Get-ChildItem -LiteralPath $toolsDir -Directory -Filter 'jdk-17*' |
        Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'bin/java.exe') } |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if ($jdk) { $env:JAVA_HOME = $jdk.FullName }
}
if (-not $env:ANDROID_HOME -and (Test-Path -LiteralPath "$toolsDir/sdk/platforms/android-35/android.jar")) {
    $env:ANDROID_HOME = "$toolsDir/sdk"
}
if (-not $env:GRADLE_USER_HOME -and (Test-Path -LiteralPath "$toolsDir/gradle-cache")) {
    $env:GRADLE_USER_HOME = "$toolsDir/gradle-cache"
}
& "$PSScriptRoot/gradlew.bat" -p $PSScriptRoot :app:assembleDebug --console=plain --max-workers=4
exit $LASTEXITCODE
