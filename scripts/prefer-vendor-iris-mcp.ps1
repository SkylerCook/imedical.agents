param(
  [string]$ProjectRoot = ".",
  [string]$ContextRoot = "",
  [ValidateSet("DryRun", "Write")]
  [string]$Mode = "DryRun"
)

$ErrorActionPreference = "Stop"
$preferredCommand = ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe"

function Resolve-FullPath {
  param(
    [string]$BasePath,
    [string]$Path
  )

  if ([System.IO.Path]::IsPathRooted($Path)) {
    return [System.IO.Path]::GetFullPath($Path)
  }
  return [System.IO.Path]::GetFullPath((Join-Path $BasePath $Path))
}

function New-PreferenceResult {
  param(
    [string]$Status,
    [string]$Target,
    [string]$Reason
  )

  [PSCustomObject]@{
    status = $Status
    target = $Target
    reason = $Reason
  }
}

function Read-JsonFile {
  param([string]$Path)

  $originalBytes = [System.IO.File]::ReadAllBytes($Path)
  $text = [System.IO.File]::ReadAllText($Path, [System.Text.Encoding]::UTF8)
  return [PSCustomObject]@{
    path = $Path
    original = $text
    originalBytes = $originalBytes
    value = ($text | ConvertFrom-Json)
  }
}

function ConvertTo-StableJson {
  param([object]$Value)

  return (($Value | ConvertTo-Json -Depth 100) + [Environment]::NewLine)
}

function Set-JsonProperty {
  param(
    [object]$Object,
    [string]$Name,
    [object]$Value
  )

  if ($Object.PSObject.Properties.Name -contains $Name) {
    $Object.$Name = $Value
  }
  else {
    $Object | Add-Member -NotePropertyName $Name -NotePropertyValue $Value
  }
}

function Write-JsonFilesAtomically {
  param([object[]]$Files)

  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  $prepared = New-Object System.Collections.Generic.List[object]
  $replaced = New-Object System.Collections.Generic.List[object]

  try {
    foreach ($file in $Files) {
      $tempPath = $file.path + ".tmp-" + [System.Guid]::NewGuid().ToString("N")
      if ($file.PSObject.Properties.Name -contains "plannedBytes") {
        [System.IO.File]::WriteAllBytes($tempPath, $file.plannedBytes)
      }
      else {
        $serialized = ConvertTo-StableJson -Value $file.value
        $null = $serialized | ConvertFrom-Json
        [System.IO.File]::WriteAllText($tempPath, $serialized, $utf8NoBom)
      }
      $prepared.Add([PSCustomObject]@{
        path = $file.path
        tempPath = $tempPath
        originalBytes = $file.originalBytes
        expectedBytes = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($tempPath))
      })
    }

    foreach ($file in $prepared) {
      if ([Convert]::ToBase64String([System.IO.File]::ReadAllBytes($file.path)) -ne [Convert]::ToBase64String($file.originalBytes)) {
        throw "MCP configuration changed during the vendor preference operation."
      }
      Move-Item -LiteralPath $file.tempPath -Destination $file.path -Force
      $replaced.Add($file)
    }
  }
  catch {
    foreach ($file in $replaced) {
      if ([Convert]::ToBase64String([System.IO.File]::ReadAllBytes($file.path)) -eq $file.expectedBytes) {
        [System.IO.File]::WriteAllBytes($file.path, $file.originalBytes)
      }
    }
    foreach ($file in $prepared) {
      if (Test-Path -LiteralPath $file.tempPath) {
        Remove-Item -LiteralPath $file.tempPath -Force
      }
    }
    throw
  }
}

function Restore-JsonFiles {
  param([object[]]$Files)

  foreach ($file in $Files) {
    [System.IO.File]::WriteAllBytes($file.path, $file.originalBytes)
  }
}

function Test-IrisExecutableName {
  param([string]$Command)
  return $Command -match '(^|[\\/])iris-agentic-dev(\.exe)?$'
}

function Get-McpServerEntry {
  param(
    [object]$McpConfig,
    [string]$ConfiguredServerName
  )

  if (($null -eq $McpConfig) -or ($null -eq $McpConfig.mcpServers)) {
    return $null
  }

  $preferredNames = New-Object System.Collections.Generic.List[string]
  if (-not [string]::IsNullOrWhiteSpace($ConfiguredServerName)) {
    $preferredNames.Add($ConfiguredServerName)
  }
  if (-not $preferredNames.Contains("iris-agentic-dev")) {
    $preferredNames.Add("iris-agentic-dev")
  }

  $matches = New-Object System.Collections.Generic.List[object]
  foreach ($serverName in $preferredNames) {
    $property = $McpConfig.mcpServers.PSObject.Properties[$serverName]
    if (($null -ne $property) -and ($null -ne $property.Value)) {
      $matches.Add([PSCustomObject]@{ name = $serverName; server = $property.Value })
    }
  }

  if ($matches.Count -eq 0) {
    foreach ($property in $McpConfig.mcpServers.PSObject.Properties) {
      $command = [string]$property.Value.command
      if (Test-IrisExecutableName $command) {
        $matches.Add([PSCustomObject]@{ name = $property.Name; server = $property.Value })
      }
    }
  }

  if ($matches.Count -gt 1) {
    throw "Multiple iris-agentic-dev MCP server candidates were found; automatic command selection is unsafe."
  }
  if ($matches.Count -eq 1) {
    return $matches[0]
  }
  return $null
}

$projectRootFull = Resolve-FullPath -BasePath (Get-Location) -Path $ProjectRoot
$contextRootFull = if ([string]::IsNullOrWhiteSpace($ContextRoot)) {
  Join-Path $projectRootFull ".agents"
}
else {
  Resolve-FullPath -BasePath $projectRootFull -Path $ContextRoot
}
$mcpPath = Join-Path $projectRootFull ".mcp.json"
$projectEnvPath = Join-Path $contextRootFull "config/project-env.json"
$projectJsoncPath = Join-Path $contextRootFull "config/project.jsonc"
$projectJsoncTarget = ".agents/config/project.jsonc"
$mcpExists = Test-Path -LiteralPath $mcpPath -PathType Leaf
$projectEnvExists = Test-Path -LiteralPath $projectEnvPath -PathType Leaf

if ((-not $mcpExists) -and (-not $projectEnvExists) -and (-not (Test-Path -LiteralPath $projectJsoncPath -PathType Leaf))) {
  New-PreferenceResult -Status "mcp-vendor-command-not-configured" -Target ".mcp.json" -Reason "No existing MCP or project-env configuration was found; no connection config was created"
  return
}

if ([System.Environment]::OSVersion.Platform -ne [System.PlatformID]::Win32NT) {
  New-PreferenceResult -Status "mcp-vendor-command-skipped-platform" -Target ".mcp.json" -Reason "Bundled iris-agentic-dev is Windows x64 only; existing project command was preserved"
  return
}

$projectEnvFile = $null
$projectJsoncFile = $null
if ($projectEnvExists) {
  try {
    $projectEnvFile = Read-JsonFile -Path $projectEnvPath
  }
  catch {
    New-PreferenceResult -Status "mcp-vendor-config-invalid" -Target ".agents/config/project-env.json" -Reason $_.Exception.Message
    return
  }
}
elseif (Test-Path -LiteralPath $projectJsoncPath -PathType Leaf) {
  $jsoncIo = Join-Path $PSScriptRoot "lib/configuration-file-io.js"
  $jsoncScript = @'
const fs = require('node:fs');
const [helper, file, preferred] = process.argv.slice(1);
try {
  const io = require(helper);
  const bytes = fs.readFileSync(file);
  const text = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  const mcp = io.parse(text).mcp;
  if (mcp) {
    const next = mcp.serverPath === preferred ? text : io.edit(text,[{path:['mcp','serverPath'],value:preferred}]);
    process.stdout.write(JSON.stringify({name:mcp.serverName,path:mcp.serverPath,original:bytes.toString('base64'),next:Buffer.from(next).toString('base64')}));
  }
} catch { process.exitCode = 1; }
'@
  $jsoncResult = & node -e $jsoncScript $jsoncIo $projectJsoncPath $preferredCommand
  if ($LASTEXITCODE -ne 0) {
    New-PreferenceResult -Status "mcp-vendor-config-invalid" -Target $projectJsoncTarget -Reason "Cannot read the project's JSONC MCP settings"
    return
  }
  if ($jsoncResult) {
    $jsoncMcp = $jsoncResult | ConvertFrom-Json
    $projectJsoncFile = [PSCustomObject]@{
      path = $projectJsoncPath
      originalBytes = [Convert]::FromBase64String($jsoncMcp.original)
      plannedBytes = [Convert]::FromBase64String($jsoncMcp.next)
    }
  }
}

$mcpFile = $null
if ($mcpExists) {
  try {
    $mcpFile = Read-JsonFile -Path $mcpPath
  }
  catch {
    New-PreferenceResult -Status "mcp-vendor-config-invalid" -Target ".mcp.json" -Reason $_.Exception.Message
    return
  }
}

$configuredServerName = ""
$projectEnvMcp = $null
if (($null -ne $projectEnvFile) -and ($null -ne $projectEnvFile.value.mcp)) {
  $projectEnvMcp = $projectEnvFile.value.mcp
  $configuredServerName = [string]$projectEnvMcp.serverName
}
elseif ($null -ne $projectJsoncFile) {
  $configuredServerName = [string]$jsoncMcp.name
}

try {
  $mcpServerEntry = if ($null -ne $mcpFile) { Get-McpServerEntry -McpConfig $mcpFile.value -ConfiguredServerName $configuredServerName } else { $null }
}
catch {
  New-PreferenceResult -Status "mcp-vendor-command-ambiguous" -Target ".mcp.json" -Reason $_.Exception.Message
  return
}

$filesToWrite = New-Object System.Collections.Generic.List[object]
$targets = New-Object System.Collections.Generic.List[string]
$observedTargets = New-Object System.Collections.Generic.List[string]

# The vendor is now the manager's internal backend. Never turn its Node adapter
# into a direct executable while retaining Node arguments.
if (($null -ne $mcpServerEntry) -and (@($mcpServerEntry.server.args | Where-Object { [string]$_ -match '(^|[\\/])iris-session-mcp\.js$' }).Count -gt 0)) {
  New-PreferenceResult -Status "mcp-vendor-managed-entry-preserved" -Target ".mcp.json" -Reason "Managed session adapter retained; backend upgrades are handled by the session migration"
  return
}

if (($null -eq $mcpServerEntry) -and ($null -eq $projectEnvMcp) -and ($null -eq $projectJsoncFile)) {
  New-PreferenceResult -Status "mcp-vendor-command-not-configured" -Target ".mcp.json" -Reason "No iris-agentic-dev MCP server entry was found; no configuration was changed"
  return
}

$runtimeSources = [ordered]@{
  ".mcp.json" = $mcpServerEntry.server.command
  ".agents/config/project-env.json" = $projectEnvMcp.serverPath
  $projectJsoncTarget = $jsoncMcp.path
}
foreach ($source in $runtimeSources.GetEnumerator()) {
  if ($source.Value -and (-not (Test-IrisExecutableName $source.Value))) {
    New-PreferenceResult -Status "mcp-vendor-custom-command-preserved" -Target $source.Key -Reason "Existing custom runtime retained"
    return
  }
}

$vendorExecutable = Join-Path $projectRootFull ($preferredCommand -replace "/", [System.IO.Path]::DirectorySeparatorChar)
if (-not (Test-Path -LiteralPath $vendorExecutable -PathType Leaf)) {
  New-PreferenceResult -Status "mcp-vendor-executable-missing" -Target $preferredCommand -Reason "Existing MCP configuration was preserved because the bundled executable is missing"
  return
}

if ($null -ne $mcpServerEntry) {
  $observedTargets.Add(".mcp.json")
  if ([string]$mcpServerEntry.server.command -ne $preferredCommand) {
    Set-JsonProperty -Object $mcpServerEntry.server -Name "command" -Value $preferredCommand
    $filesToWrite.Add($mcpFile)
    $targets.Add(".mcp.json")
  }
}

if ($null -ne $projectEnvMcp) {
  $observedTargets.Add(".agents/config/project-env.json")
  if ([string]$projectEnvMcp.serverPath -ne $preferredCommand) {
    Set-JsonProperty -Object $projectEnvMcp -Name "serverPath" -Value $preferredCommand
    $filesToWrite.Add($projectEnvFile)
    $targets.Add(".agents/config/project-env.json")
  }
}
elseif ($null -ne $projectJsoncFile) {
  $observedTargets.Add($projectJsoncTarget)
  if ([string]$jsoncMcp.path -ne $preferredCommand) {
    $filesToWrite.Add($projectJsoncFile)
    $targets.Add($projectJsoncTarget)
  }
}

if ($filesToWrite.Count -eq 0) {
  New-PreferenceResult -Status "mcp-vendor-command-unchanged" -Target ($observedTargets -join ", ") -Reason "Existing MCP configuration already prefers the bundled vendor executable"
  return
}

$targetText = $targets -join ", "
if ($Mode -eq "DryRun") {
  New-PreferenceResult -Status "mcp-vendor-command-planned" -Target $targetText -Reason ("Would set only the iris-agentic-dev executable path to " + $preferredCommand)
  return
}

$writesDone = $false
try {
  Write-JsonFilesAtomically -Files $filesToWrite
  $writesDone = $true

  if ($targets.Contains(".mcp.json")) {
    $verifiedMcpFile = Read-JsonFile -Path $mcpPath
    $verifiedMcpServerEntry = Get-McpServerEntry -McpConfig $verifiedMcpFile.value -ConfiguredServerName $configuredServerName
    if (($null -eq $verifiedMcpServerEntry) -or ([string]$verifiedMcpServerEntry.server.command -ne $preferredCommand)) {
      throw "Post-write verification failed for .mcp.json."
    }
  }

  if ($targets.Contains(".agents/config/project-env.json")) {
    $verifiedProjectEnvFile = Read-JsonFile -Path $projectEnvPath
    if (($null -eq $verifiedProjectEnvFile.value.mcp) -or ([string]$verifiedProjectEnvFile.value.mcp.serverPath -ne $preferredCommand)) {
      throw "Post-write verification failed for .agents/config/project-env.json."
    }
  }
  if ($targets.Contains($projectJsoncTarget) -and ([Convert]::ToBase64String([System.IO.File]::ReadAllBytes($projectJsoncPath)) -ne $jsoncMcp.next)) {
    throw "Post-write verification failed for project.jsonc."
  }

  New-PreferenceResult -Status "mcp-vendor-command-applied" -Target $targetText -Reason ("Set only the iris-agentic-dev executable path to " + $preferredCommand + "; connection fields were preserved")
}
catch {
  $failureReason = $_.Exception.Message
  if ($writesDone) {
    try {
      Restore-JsonFiles -Files $filesToWrite
    }
    catch {
      $failureReason = $failureReason + "; rollback failed: " + $_.Exception.Message
    }
  }
  New-PreferenceResult -Status "mcp-vendor-command-write-failed" -Target $targetText -Reason $failureReason
}
