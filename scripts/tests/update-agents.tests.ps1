param([switch]$ReuseOnly)

$ErrorActionPreference = "Stop"
& (Join-Path $PSScriptRoot "profile-merge.tests.ps1")

$repoRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "..\.."))
$scriptUnderTest = Join-Path $repoRoot "scripts/update-agents.ps1"
$profileScriptUnderTest = Join-Path $repoRoot "scripts/update-plugin-profile.ps1"
$agentThinIndexScriptUnderTest = Join-Path $repoRoot "scripts/generate-agent-thin-index.ps1"
$vendorThinIndexScriptUnderTest = Join-Path $repoRoot "scripts/generate-vendor-thin-index.ps1"
$skillDependencyResolverUnderTest = Join-Path $repoRoot "scripts/resolve-plugin-skill-dependencies.ps1"
$workspaceContextModuleUnderTest = Join-Path $repoRoot "scripts/lib/WorkspaceContext.psm1"
$overlayInitializerUnderTest = Join-Path $repoRoot "scripts/initialize-workspace-overlay.ps1"
$checkFunctionalDiffScriptUnderTest = Join-Path $repoRoot "scripts/check-functional-diff.ps1"
$installGitHooksScriptUnderTest = Join-Path $repoRoot "scripts/install-git-hooks.ps1"
$repairAgentEntrypointsScriptUnderTest = Join-Path $repoRoot "scripts/repair-agent-entrypoints.ps1"
$preCommitHookUnderTest = Join-Path $repoRoot "hooks/pre-commit"
$irisMcpHelperUnderTest = Join-Path $repoRoot "scripts/iris-mcp.js"
$agentOrchestratorUnderTest = Join-Path $repoRoot "scripts/agent-orchestrator.js"
$preferVendorIrisMcpScriptUnderTest = Join-Path $repoRoot "scripts/prefer-vendor-iris-mcp.ps1"
$irisAgenticRuleUnderTest = Join-Path $repoRoot "plugins/coding-iris-plugin/rules/iris_agentic_dev.md"
$repositoryMaintenanceSkillUnderTest = Join-Path $repoRoot ".agents/skills/agent-kit-maintenance/SKILL.md"
$legacyRepositoryMaintenanceSkillUnderTest = Join-Path $repoRoot "skills/agent-kit-maintenance/SKILL.md"

function Get-ProfileTable([string]$ContextRoot) {
  $text = & node -e "const p=require(process.argv[1]);process.stdout.write(p.table(p.read(process.argv[2]).entries))" (Join-Path $repoRoot "scripts/lib/project-plugin-profile.js") $ContextRoot
  if ($LASTEXITCODE -ne 0) { throw "Cannot read plugin profile" }
  return ($text -join "`n")
}
function Assert-True {
  param(
    [bool]$Condition,
    [string]$Message
  )
  if (-not $Condition) {
    throw $Message
  }
}

function Assert-Contains {
  param(
    [string]$Content,
    [string]$Expected,
    [string]$Message
  )
  if (-not $Content.Contains($Expected)) {
    throw $Message
  }
}

function Assert-AgentThinIndexStatus {
  param([string]$Output, [string]$Status, [string]$Name)
  $pattern = '(?m)^status[ \t]*:[ \t]*{0}[ \t]*\r?\nplugin[ \t]*:[ \t]*\r?\nphase[ \t]*:[ \t]*agent-thin-index[ \t]*\r?\ntarget[ \t]*:[ \t]*\.agents/skills/{1}/SKILL\.md[ \t]*\r?$'
  Assert-True ($Output -match ($pattern -f [regex]::Escape($Status), [regex]::Escape($Name))) "Agent thin-index $Name should report $Status"
}

function Invoke-ExpectedAgentIndexFailure {
  param([string]$Updater, [hashtable]$Options, [string]$Mode, [switch]$Force)
  $failed = $false
  $output = [System.Collections.Generic.List[string]]::new()
  try {
    & $Updater @Options -Mode $Mode -ForceThinIndex:$Force | Out-String -Stream | ForEach-Object { $output.Add($_) }
  }
  catch { $failed = $true }
  Assert-True $failed "Updater $Mode should fail when agent thin-index verification is incomplete"
  return ($output -join [Environment]::NewLine)
}

function Assert-AgentThinIndexRefresh {
  param([string]$ProjectRoot)
  $contextRoot = Join-Path $ProjectRoot '.agents'
  $updater = Join-Path $contextRoot 'scripts/update-agents.ps1'
  $options = @{ ProjectRoot = $ProjectRoot; NoPull = $true; Detailed = $true; Plugin = 'sample-plugin' }
  $utf8 = [Text.UTF8Encoding]::new($false)
  $newline = [Environment]::NewLine
  $names = @('coordinator-agent', 'iris-change-agent', 'i18n-agent')
  $targets = @{}
  $original = @{}
  foreach ($name in $names) {
    $targets[$name] = Join-Path $contextRoot "skills/$name/SKILL.md"
    $original[$name] = [IO.File]::ReadAllText($targets[$name])
  }

  # Reproduce the templates before embedded metadata and before unified project configuration.
  $legacyBinding = $original['coordinator-agent'].Replace('Role definition and YAML metadata:', 'Role definition:').
    Replace('.agents/config/project.jsonc', '.agents/config/plugin_profile.md').
    Replace('- Role definition: ' + '`.agents/agents/coordinator-agent/AGENT.md`',
      '- Role definition: ' + '`.agents/agents/coordinator-agent/AGENT.md`' + $newline + '- Binding index: ' + '`.agents/agents/coordinator-agent/bindings.yaml`')
  Assert-Contains $legacyBinding 'coordinator-agent/bindings.yaml' 'Legacy fixture must reference bindings.yaml'
  [IO.File]::WriteAllText($targets['coordinator-agent'], $legacyBinding, $utf8)
  [IO.File]::WriteAllText($targets['iris-change-agent'], $original['iris-change-agent'].Replace('.agents/config/project.jsonc', '.agents/config/plugin_profile.md'), $utf8)
  $agentSource = Join-Path $contextRoot 'agents/i18n-agent/AGENT.md'
  $agentSourceBytes = [IO.File]::ReadAllBytes($agentSource)
  $agentDefinition = [IO.File]::ReadAllText($agentSource)
  [IO.File]::WriteAllText($agentSource, $agentDefinition.Replace('defaultWorkflow: i18n-change', 'defaultWorkflow: standard-change').Replace('  - i18n-iris-plugin', '  - sample-plugin'), $utf8)

  $removedAgent = 'retired-agent'
  $customAgent = 'retired-custom-agent'
  $removedIndex = Join-Path $contextRoot "skills/$removedAgent/SKILL.md"
  $retiredCustom = Join-Path $contextRoot "skills/$customAgent/SKILL.md"
  foreach ($index in @($removedIndex, $retiredCustom)) {
    New-Item -ItemType Directory -Path (Split-Path -Parent $index) | Out-Null
  }
  [IO.File]::WriteAllText($removedIndex, $legacyBinding.Replace('coordinator-agent', $removedAgent), $utf8)
  $retiredCustomText = $legacyBinding.Replace('coordinator-agent', $customAgent) + $newline + 'Local instructions'
  [IO.File]::WriteAllText($retiredCustom, $retiredCustomText, $utf8)
  $before = @{}
  foreach ($name in $names) {
    $before[$name] = (Get-FileHash -LiteralPath $targets[$name]).Hash
  }

  $preview = & $updater @options -Mode DryRun | Out-String
  $check = Invoke-ExpectedAgentIndexFailure -Updater $updater -Options $options -Mode Check
  Assert-AgentThinIndexStatus $preview 'stale' $removedAgent
  Assert-True (Test-Path -LiteralPath $removedIndex -PathType Leaf) 'Preview and Check must preserve the retired agent index'
  foreach ($name in $names) {
    Assert-AgentThinIndexStatus $preview 'thin-index-stale' $name
    Assert-AgentThinIndexStatus $check 'thin-index-stale' $name
    Assert-True ((Get-FileHash -LiteralPath $targets[$name]).Hash -eq $before[$name]) "Preview and Check must preserve bytes for $name"
  }

  $write = & $updater @options -Mode Write | Out-String
  foreach ($name in $names) {
    Assert-AgentThinIndexStatus $write 'updated' $name
  }
  Assert-AgentThinIndexStatus $write 'removed' $removedAgent
  Assert-True (-not (Test-Path -LiteralPath $removedIndex)) 'Write must remove the retired managed agent index'
  Assert-True ([IO.File]::ReadAllText($retiredCustom) -ceq $retiredCustomText) 'Retired agent cleanup must preserve custom text'
  foreach ($name in @('coordinator-agent', 'iris-change-agent')) {
    Assert-True ([IO.File]::ReadAllText($targets[$name]) -ceq $original[$name]) "Write must migrate $name to the current template"
  }
  $changed = [IO.File]::ReadAllText($targets['i18n-agent'])
  Assert-Contains $changed '.agents/workflows/standard-change.workflow.md' 'Write must refresh the default workflow'
  Assert-Contains $changed '- Required plugin `sample-plugin`' 'Write must refresh required plugins'
  Assert-True (-not $changed.Contains('i18n-iris-plugin')) 'A removed plugin must disappear from the agent index'
  [IO.File]::WriteAllBytes($agentSource, $agentSourceBytes)

  $coordinatorTarget = $targets['coordinator-agent']
  [IO.File]::SetLastWriteTimeUtc($coordinatorTarget, [datetime]::UtcNow.AddDays(-1))
  $unchangedTime = [IO.File]::GetLastWriteTimeUtc($coordinatorTarget)
  $repeat = & $updater @options -Mode Write | Out-String
  Assert-AgentThinIndexStatus $repeat 'unchanged' 'coordinator-agent'
  Assert-AgentThinIndexStatus $repeat 'updated' 'i18n-agent'
  Assert-True ([IO.File]::GetLastWriteTimeUtc($coordinatorTarget) -eq $unchangedTime) 'Repeated Write must not rewrite unchanged agent indexes'
  $currentCheck = & $updater @options -Mode Check | Out-String
  foreach ($name in $names) {
    Assert-AgentThinIndexStatus $currentCheck 'unchanged' $name
  }
  $force = & $updater @options -Mode Write -ForceThinIndex | Out-String
  Assert-AgentThinIndexStatus $force 'generated' 'coordinator-agent'
  Assert-True ([IO.File]::GetLastWriteTimeUtc($coordinatorTarget) -gt $unchangedTime) 'Force must still rewrite a known agent index'
  Assert-True ([IO.File]::ReadAllText($coordinatorTarget) -ceq $original['coordinator-agent']) 'Force must preserve the generated content'

  $custom = @{
    'coordinator-agent' = '# Local coordinator skill'
    'iris-change-agent' = $original['iris-change-agent'].Replace('.agents/agents/iris-change-agent/AGENT.md', '.agents/agents/coordinator-agent/AGENT.md')
    'i18n-agent' = $original['i18n-agent'] + $newline + 'Local instructions'
  }
  foreach ($name in $names) {
    [IO.File]::WriteAllText($targets[$name], $custom[$name], $utf8)
  }
  $conflicts = Invoke-ExpectedAgentIndexFailure -Updater $updater -Options $options -Mode Write
  $forceConflicts = Invoke-ExpectedAgentIndexFailure -Updater $updater -Options $options -Mode Write -Force
  foreach ($name in $names) {
    Assert-AgentThinIndexStatus $conflicts 'thin-index-conflict' $name
    Assert-AgentThinIndexStatus $forceConflicts 'thin-index-conflict' $name
    Assert-True ([IO.File]::ReadAllText($targets[$name]) -ceq $custom[$name]) "Write must preserve the conflicting contents of $name"
  }

  $outside = Join-Path $ProjectRoot 'outside-agent-skill'
  New-Item -ItemType Directory -Path $outside | Out-Null
  $outsideIndex = Join-Path $outside 'SKILL.md'
  [IO.File]::WriteAllText($outsideIndex, $legacyBinding, $utf8)
  $linksDirectory = Split-Path -Parent $coordinatorTarget
  Remove-Item -LiteralPath $coordinatorTarget
  [IO.Directory]::Delete($linksDirectory)
  try {
    $linkType = if ($env:OS -eq 'Windows_NT') { 'Junction' } else { 'SymbolicLink' }
    New-Item -ItemType $linkType -Path $linksDirectory -Target $outside | Out-Null
    # The updater's ownership migration blocks linked paths before the generator runs.
    $generator = Join-Path $contextRoot 'scripts/generate-agent-thin-index.ps1'
    $linkConflict = & $generator -ProjectRoot $ProjectRoot -Mode Write -Force | Out-String
    Assert-True ($linkConflict -match '(?m)^status[ \t]*:[ \t]*thin-index-conflict[ \t]*\r?\ntarget[ \t]*:[ \t]*\.agents/skills/coordinator-agent/SKILL\.md[ \t]*\r?$') 'Force must report a conflict for the linked agent directory'
    Assert-True ([IO.File]::ReadAllText($outsideIndex) -ceq $legacyBinding) 'Force must preserve the content reached through the linked target directory'
  }
  finally {
    $linkedItem = Get-Item -LiteralPath $linksDirectory -Force -ErrorAction SilentlyContinue
    if ($linkedItem -and ($linkedItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      [IO.Directory]::Delete($linksDirectory)
    }
  }
  Assert-True (-not (Test-Path -LiteralPath $linksDirectory)) 'Test junction must be removed before restoring the workspace fixture'
  New-Item -ItemType Directory -Path $linksDirectory | Out-Null
  foreach ($name in $names) {
    [IO.File]::WriteAllText($targets[$name], $original[$name], $utf8)
  }
}

function Get-AgentsTestTemp {
  if (-not [string]::IsNullOrWhiteSpace($env:AGENTS_TEST_TEMP)) { return $env:AGENTS_TEST_TEMP }
  return [System.IO.Path]::GetTempPath()
}

function New-TestProjectEntrypoint {
  param([string]$Root, [string]$Title)
  Set-Content -Encoding UTF8 -LiteralPath (Join-Path $Root 'AGENTS.md') -Value "# $Title"
  & node (Join-Path $repoRoot 'scripts/sync-documentation-entry.js') --project-root $Root --mode Write | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Cannot initialize the fixture's documentation and feedback entrypoints"
}

function New-TestProject {
  $root = Join-Path (Get-AgentsTestTemp) ("agents-update-test-" + [System.Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Force -Path $root | Out-Null
  git -C $root init | Out-Null
  git -C $root config user.email "test@example.invalid" | Out-Null
  git -C $root config user.name "Test User" | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents") | Out-Null
  git -C (Join-Path $root ".agents") init | Out-Null
  git -C (Join-Path $root ".agents") config user.email "test@example.invalid" | Out-Null
  git -C (Join-Path $root ".agents") config user.name "Test User" | Out-Null

  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/scripts") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/scripts/lib") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/hooks") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/agents") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/workflows") | Out-Null
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/generate-plugin-thin-index.ps1") -Destination (Join-Path $root ".agents/scripts/generate-plugin-thin-index.ps1")
  Copy-Item -LiteralPath $agentThinIndexScriptUnderTest -Destination (Join-Path $root ".agents/scripts/generate-agent-thin-index.ps1")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/refresh-agents-sparse.js") -Destination (Join-Path $root ".agents/scripts/refresh-agents-sparse.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/plugin-deploy.js") -Destination (Join-Path $root ".agents/scripts/plugin-deploy.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/check-plugin-deactivation.js") -Destination (Join-Path $root ".agents/scripts/check-plugin-deactivation.js")
  foreach ($name in @("project-plugin-profile.js","project-deployment-policy.js","configuration-file-io.js","iris-development-settings.js")) {
    Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/$name") -Destination (Join-Path $root ".agents/scripts/lib/$name")
  }
  foreach ($name in @("project-configuration.js", "project-configuration-fields.js", "project-configuration-migration.js",
    "project-configuration-service.js", "project-context-settings.js", "project-frontend-settings.js", "project-menu-settings.js",
    "project-environment.js", "project-environment-data.js", "project-environment-migration.js", "iris-selected-target.js")) {
    Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/$name") -Destination (Join-Path $root ".agents/scripts/lib/$name")
  }
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/vendor") | Out-Null
  Copy-Item -LiteralPath (Join-Path $repoRoot "vendor/jsonc-parser") -Destination (Join-Path $root ".agents/vendor/jsonc-parser") -Recurse
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/plugin-deployment.js") -Destination (Join-Path $root ".agents/scripts/lib/plugin-deployment.js")
  Copy-Item -LiteralPath $scriptUnderTest -Destination (Join-Path $root ".agents/scripts/update-agents.ps1")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/sync-documentation-entry.js") -Destination (Join-Path $root ".agents/scripts/sync-documentation-entry.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/project-docs.js") -Destination (Join-Path $root ".agents/scripts/project-docs.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/project-directories.js") -Destination (Join-Path $root ".agents/scripts/lib/project-directories.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/project-docs-navigation.js") -Destination (Join-Path $root ".agents/scripts/lib/project-docs-navigation.js")
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/docs") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $root ".agents/docs/README.md") -Value "# Documentation"
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/migrate-demand-ownership.js") -Destination (Join-Path $root ".agents/scripts/migrate-demand-ownership.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/sync-runtime-skills.js") -Destination (Join-Path $root ".agents/scripts/sync-runtime-skills.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/workspace-context.js") -Destination (Join-Path $root ".agents/scripts/lib/workspace-context.js")
  Copy-Item -LiteralPath $profileScriptUnderTest -Destination (Join-Path $root ".agents/scripts/update-plugin-profile.ps1")
  Copy-Item -LiteralPath $checkFunctionalDiffScriptUnderTest -Destination (Join-Path $root ".agents/scripts/check-functional-diff.ps1")
  Copy-Item -LiteralPath $installGitHooksScriptUnderTest -Destination (Join-Path $root ".agents/scripts/install-git-hooks.ps1")
  Copy-Item -LiteralPath $repairAgentEntrypointsScriptUnderTest -Destination (Join-Path $root ".agents/scripts/repair-agent-entrypoints.ps1")
  Copy-Item -LiteralPath $preCommitHookUnderTest -Destination (Join-Path $root ".agents/hooks/pre-commit")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/sync-vendor-skills.ps1") -Destination (Join-Path $root ".agents/scripts/sync-vendor-skills.ps1")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/sync-claudecode-skills.ps1") -Destination (Join-Path $root ".agents/scripts/sync-claudecode-skills.ps1")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/check-agent-entrypoints.ps1") -Destination (Join-Path $root ".agents/scripts/check-agent-entrypoints.ps1")
  Copy-Item -LiteralPath $vendorThinIndexScriptUnderTest -Destination (Join-Path $root ".agents/scripts/generate-vendor-thin-index.ps1")
  Copy-Item -LiteralPath $skillDependencyResolverUnderTest -Destination (Join-Path $root ".agents/scripts/resolve-plugin-skill-dependencies.ps1")
  Copy-Item -LiteralPath $workspaceContextModuleUnderTest -Destination (Join-Path $root ".agents/scripts/lib/WorkspaceContext.psm1")
  Copy-Item -LiteralPath $overlayInitializerUnderTest -Destination (Join-Path $root ".agents/scripts/initialize-workspace-overlay.ps1")
  Copy-Item -LiteralPath $irisMcpHelperUnderTest -Destination (Join-Path $root ".agents/scripts/iris-mcp.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/iris-remote-operations.js") -Destination (Join-Path $root ".agents/scripts/lib/iris-remote-operations.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/iris-operation-scope.js") -Destination (Join-Path $root ".agents/scripts/lib/iris-operation-scope.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/atelier-document-path.js") -Destination (Join-Path $root ".agents/scripts/lib/atelier-document-path.js")
  Copy-Item -LiteralPath $agentOrchestratorUnderTest -Destination (Join-Path $root ".agents/scripts/agent-orchestrator.js")
  foreach ($runtimeFile in @(
    'lib/night-dispatch.js', 'lib/night-policy.js', 'lib/night-quota.js', 'lib/night-contract.js',
    'lib/night-convergence.js', 'lib/night-plan.js', 'lib/night-integration.js', 'lib/night-capability.js', 'lib/night-client-diagnostics.js',
    'lib/night-client.js', 'lib/night-codex-client.js', 'lib/playwright-runner.js', 'lib/test-evidence.js',
    'night-workspace.js', 'sync-runtime-agents.js'
  )) {
    Copy-Item -LiteralPath (Join-Path $repoRoot ('scripts/' + $runtimeFile)) -Destination (Join-Path $root ('.agents/scripts/' + $runtimeFile))
  }
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/validation-evidence.js") -Destination (Join-Path $root ".agents/scripts/validation-evidence.js")
  Copy-Item -LiteralPath $preferVendorIrisMcpScriptUnderTest -Destination (Join-Path $root ".agents/scripts/prefer-vendor-iris-mcp.ps1")
  Set-Content -Encoding UTF8 -Path (Join-Path $root ".agents/agents/agent-registry.md") -Value "# Agent Registry"
  Set-Content -Encoding UTF8 -Path (Join-Path $root ".agents/workflows/workflow-registry.md") -Value "# Workflow Registry"
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/agents/i18n-agent") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $root ".agents/agents/i18n-agent/AGENT.md") -Value @(
    "---", "name: i18n-agent", "description: IRIS i18n agent.",
    "defaultWorkflow: i18n-change", "requiredPlugins:",
    "  - coding-iris-plugin", "  - i18n-iris-plugin", "---", "# i18n-agent"
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $root ".agents/workflows/i18n-change.workflow.md") -Value "# i18n-change"
  foreach ($agent in @(
    @{ Name = "coordinator-agent"; Workflow = "standard-change"; Description = "Coordinator agent." },
    @{ Name = "iris-change-agent"; Workflow = "iris-change"; Description = "IRIS change agent." }
  )) {
    New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/agents/$($agent.Name)") | Out-Null
    Set-Content -Encoding UTF8 -Path (Join-Path $root ".agents/agents/$($agent.Name)/AGENT.md") -Value @(
      "---", "name: $($agent.Name)",
      "description: $($agent.Description)",
      "defaultWorkflow: $($agent.Workflow)",
      "serialFallback: true", "---", "# $($agent.Name)"
    )
    Set-Content -Encoding UTF8 -Path (Join-Path $root ".agents/workflows/$($agent.Workflow).workflow.md") -Value "# $($agent.Workflow)"
  }

  $contextPluginRoot = Join-Path $root ".agents/plugins/agent-context-kit"
  New-Item -ItemType Directory -Force -Path (Join-Path $contextPluginRoot ".agents-plugin") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $contextPluginRoot "rules") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $contextPluginRoot "skills/project-context-maintenance") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $contextPluginRoot "scripts") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $contextPluginRoot ".agents-plugin/plugin.json") -Value @(
    "{",
    '  "name": "agent-context-kit",',
    '  "version": "0.1.0",',
    '  "displayName": "Agent Context Kit",',
    '  "rules": "rules/",',
    '  "skills": "skills/",',
    '  "scripts": "scripts/",',
    '  "initSkill": "project-context-maintenance"',
    "}"
  )
  # Keep synthetic plugin behavior while exercising the real owner's directory declarations.
  $realContextManifest = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $repoRoot "plugins/agent-context-kit/.agents-plugin/plugin.json") | ConvertFrom-Json
  $fixtureContextManifestPath = Join-Path $contextPluginRoot ".agents-plugin/plugin.json"
  $fixtureContextManifest = Get-Content -Raw -Encoding UTF8 -LiteralPath $fixtureContextManifestPath | ConvertFrom-Json
  $fixtureContextManifest | Add-Member -MemberType NoteProperty -Name projectDirectories -Value $realContextManifest.projectDirectories
  [IO.File]::WriteAllText($fixtureContextManifestPath, ($fixtureContextManifest | ConvertTo-Json -Depth 20), [Text.UTF8Encoding]::new($false))
  Set-Content -Encoding UTF8 -Path (Join-Path $contextPluginRoot "rules/context_rule.md") -Value "# Context Rule"
  Set-Content -Encoding UTF8 -Path (Join-Path $contextPluginRoot "skills/project-context-maintenance/SKILL.md") -Value @(
    "---",
    "name: project-context-maintenance",
    "description: context",
    "---",
    "",
    "# Project Context Maintenance"
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $contextPluginRoot "scripts/generate-plugin-thin-index.ps1") -Value @(
    "param(",
    '    [string]$PluginPath = ".agents/plugins/agent-context-kit",',
    '    [string]$ProjectRoot = ".",',
    '    [ValidateSet("DryRun", "Write")]',
    '    [string]$Mode = "DryRun",',
    '    [string[]]$ExcludeSkill = @(),',
    '    [string[]]$ExcludeRule = @(),',
    '    [switch]$Force',
    ")",
    "",
    '$ErrorActionPreference = "Stop"',
    '$canonicalScript = Join-Path $PSScriptRoot "..\..\..\scripts\generate-plugin-thin-index.ps1"',
    '& $canonicalScript -PluginPath $PluginPath -ProjectRoot $ProjectRoot -Mode $Mode -ExcludeSkill $ExcludeSkill -ExcludeRule $ExcludeRule -Force:$Force'
  )

  $pluginRoot = Join-Path $root ".agents/plugins/sample-plugin"
  New-Item -ItemType Directory -Force -Path (Join-Path $pluginRoot ".agents-plugin") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $pluginRoot "rules") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $pluginRoot "skills/sample-skill") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $pluginRoot "templates") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $pluginRoot "scripts") | Out-Null

  Set-Content -Encoding UTF8 -Path (Join-Path $pluginRoot ".agents-plugin/plugin.json") -Value @(
    "{",
    '  "name": "sample-plugin",',
    '  "legacyNames": ["sample-plugin-legacy"],',
    '  "version": "0.1.0",',
    '  "displayName": "Sample Plugin",',
    '  "rules": "rules/",',
    '  "skills": "skills/",',
    '  "templates": "templates/",',
    '  "scripts": "scripts/",',
    '  "configMigrations": [{"id":"sample-v1","script":"scripts/migrate-sample.ps1"},{"id":"checked-v1","script":"scripts/migrate-checked.ps1","checkMode":"Check"}],',
    '  "skillDependencies": {',
    '    "required": [{"capability":"test.vendor.required","provider":"test-vendor","name":"vendor-test-skill"}],',
    '    "optional": [{"capability":"test.vendor.optional","provider":"root-vendor","name":"root-vendor","trigger":"test-only"}]',
    '  },',
    '  "initSkill": "sample-skill"',
    "}"
  )

  Set-Content -Encoding UTF8 -Path (Join-Path $pluginRoot "rules/sample_rule.md") -Value @(
    "---",
    "name: sample_rule",
    "description: Use when testing rule frontmatter propagation.",
    "task-affinity: [sample, rule, propagation]",
    "related:",
    "  - legacy_rule.md",
    "---",
    "",
    "# Sample Rule",
    "",
    "Rule body."
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $pluginRoot "rules/legacy_rule.md") -Value @(
    "# Legacy Rule",
    "",
    "Rule body without frontmatter."
  )

  Set-Content -Encoding UTF8 -Path (Join-Path $pluginRoot "skills/sample-skill/SKILL.md") -Value @(
    "---",
    "name: sample-skill",
    "description: Use when testing real skill description propagation.",
    "---",
    "",
    "# Sample Skill"
  )

  Set-Content -Encoding UTF8 -Path (Join-Path $pluginRoot "templates/sample_profile.template.md") -Value @(
    "# Sample Profile",
    "",
    "## Basic",
    "",
    "- projectName: TODO",
    "- newField: template-default",
    "- preservedField: TODO",
    "- removedPlaceholder: TODO",
    "- mixedPlaceholder: CSP / TODO",
    "- emptyPlaceholder:",
    "- requiredPlaceholder: <required>"
  )

  Set-Content -Encoding UTF8 -Path (Join-Path $pluginRoot "scripts/generate-plugin-thin-index.ps1") -Value @(
    "param(",
    '    [string]$PluginPath = ".agents/plugins/sample-plugin",',
    '    [string]$ProjectRoot = ".",',
    '    [ValidateSet("DryRun", "Write")]',
    '    [string]$Mode = "DryRun",',
    '    [string[]]$ExcludeSkill = @(),',
    '    [string[]]$ExcludeRule = @(),',
    '    [switch]$Force',
    ")",
    "",
    '$ErrorActionPreference = "Stop"',
    '$canonicalScript = Join-Path $PSScriptRoot "..\..\..\scripts\generate-plugin-thin-index.ps1"',
    '& $canonicalScript -PluginPath $PluginPath -ProjectRoot $ProjectRoot -Mode $Mode -ExcludeSkill $ExcludeSkill -ExcludeRule $ExcludeRule -Force:$Force'
  )

  New-TestProjectEntrypoint -Root $root -Title 'Target Project'
  Set-Content -Encoding UTF8 -Path (Join-Path $root "CLAUDE.md") -Value "# Existing Claude Entry"

  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/vendor/test-vendor/skills/vendor-test-skill") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $root ".agents/vendor/test-vendor/skills/vendor-test-skill/SKILL.md") -Value @(
    "---",
    "name: vendor-test-skill",
    "description: Use when testing vendor thin-index generation.",
    "---",
    "",
    "# Vendor Test Skill"
  )

  Set-Content -Encoding UTF8 -Path (Join-Path $pluginRoot "scripts/migrate-sample.ps1") -Value @(
    'param([string]$ProjectRoot=".",[string]$AgentsRoot=".agents",[ValidateSet("DryRun", "Write")][string]$Mode="DryRun")',
    '$status = if ($Mode -eq "Write") { "config-migration-applied" } else { "config-migration-unchanged" }',
    '[PSCustomObject]@{status=$status;target=".agents/config/sample_profile.md";reason=("sample migration received " + $Mode)} | ConvertTo-Json -Compress'
  )
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".agents/vendor/root-vendor") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $pluginRoot "scripts/migrate-checked.ps1") -Value @(
    'param([string]$ProjectRoot=".",[string]$AgentsRoot=".agents",[ValidateSet("DryRun", "Write", "Check")][string]$Mode="DryRun")',
    '[PSCustomObject]@{status="config-migration-unchanged";target=".agents/config/sample_profile.md";reason=("checked migration received " + $Mode)} | ConvertTo-Json -Compress'
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $root ".agents/vendor/root-vendor/SKILL.md") -Value @(
    "---",
    "name: root-vendor",
    "description: Use when testing root vendor skill generation.",
    "---",
    "",
    "# Root Vendor Skill"
  )
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".claude/skills/vendor-test-skill") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $root ".claude/skills/root-vendor") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $root ".claude/skills/vendor-test-skill/SKILL.md") -Value "# Existing user skill"

  # A deployed capability has a HEAD; read-only runtime checks inspect its blobs.
  $fixtureHooks = Join-Path $root "fixture-hooks"
  New-Item -ItemType Directory -Force -Path $fixtureHooks | Out-Null
  git -C (Join-Path $root ".agents") config core.hooksPath $fixtureHooks | Out-Null
  git -C (Join-Path $root ".agents") add . | Out-Null
  git -C (Join-Path $root ".agents") commit -qm "test: seed deployed capability" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Cannot seed deployed capability fixture" }

  return $root
}

function New-OverlayTestProject {
  param([string]$CapabilityProjectRoot)

  $workspaceRoot = Join-Path (Get-AgentsTestTemp) ("agents-overlay-update-test-" + [System.Guid]::NewGuid().ToString("N"))
  $contextRoot = Join-Path $workspaceRoot ".agents"
  $sourceTarget = Join-Path (Get-AgentsTestTemp) ("agents-overlay-source-" + [System.Guid]::NewGuid().ToString("N"))
  $gitRoot = Join-Path (Get-AgentsTestTemp) ("agents-overlay-git-" + [System.Guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Force -Path $contextRoot, $sourceTarget, $gitRoot | Out-Null
  git -C $workspaceRoot init | Out-Null
  git -C $workspaceRoot config user.email "test@example.invalid" | Out-Null
  git -C $workspaceRoot config user.name "Test User" | Out-Null
  New-Item -ItemType Junction -Path (Join-Path $workspaceRoot "backend") -Target $sourceTarget | Out-Null
  $capabilityRoot = Join-Path $CapabilityProjectRoot ".agents"
  $manifest = [ordered]@{
    schemaVersion = 1
    mode = "workspace-overlay"
    workspace = "overlay-test"
    contextRoot = ".agents"
    capabilityRoot = $capabilityRoot
    sharedDirectories = @("plugins", "vendor", "agents", "workflows", "hooks")
    localDirectories = @("config", "rules", "memory", "skills", "scripts", "work")
    sourceRoots = @(
      [ordered]@{ name = "backend"; path = "backend"; target = $sourceTarget; gitRoot = $gitRoot }
    )
  }
  [System.IO.File]::WriteAllText((Join-Path $contextRoot "capability.json"), ($manifest | ConvertTo-Json -Depth 10), [System.Text.UTF8Encoding]::new($false))

  New-TestProjectEntrypoint -Root $workspaceRoot -Title 'Overlay Test Project'
  & (Join-Path $capabilityRoot "scripts/initialize-workspace-overlay.ps1") -WorkspaceRoot $workspaceRoot -Mode Write | Out-Null
  [System.IO.File]::WriteAllLines((Join-Path $contextRoot "config/plugin_profile.md"), @(
    "# Plugin Profile",
    "",
    "| plugin | status | initSkill | dependsOn | notes |",
    "|---|---|---|---|---|",
    "| agent-context-kit | enabled | project-context-maintenance | - | overlay test |",
    "| sample-plugin | enabled | sample-skill | - | overlay test |"
  ), [System.Text.UTF8Encoding]::new($false))
  [System.IO.File]::WriteAllText((Join-Path $contextRoot "rules/project.md"), "# Overlay project rule", [System.Text.UTF8Encoding]::new($false))
  [System.IO.File]::WriteAllText((Join-Path $contextRoot "memory/project-memory.md"), "# Overlay project memory", [System.Text.UTF8Encoding]::new($false))

  [PSCustomObject]@{
    WorkspaceRoot = $workspaceRoot
    ContextRoot = $contextRoot
    CapabilityRoot = $capabilityRoot
    SourceTarget = $sourceTarget
    GitRoot = $gitRoot
  }
}

function Enable-TestProjectDocsLayout {
  param([string]$Root, [string]$CapabilityRoot)

  $scratch = Join-Path (Get-AgentsTestTemp) ("agents-docs-setup-" + [guid]::NewGuid().ToString("N"))
  New-Item -ItemType Directory -Path $scratch | Out-Null
  try {
    $cli = Join-Path $CapabilityRoot "scripts/project-docs.js"
    $planText = & node $cli setup-plan --project-root $Root | Out-String
    Assert-True ($LASTEXITCODE -eq 0) ("Docs setup planning should succeed: " + $planText)
    $plan = $planText | ConvertFrom-Json
    Assert-True (-not [string]::IsNullOrWhiteSpace([string]$plan.id)) "Docs setup plan must expose its approval id"
    $planPath = Join-Path $scratch "setup-plan.json"
    [IO.File]::WriteAllText($planPath, $planText, [Text.UTF8Encoding]::new($false))
    $applyText = & node $cli apply --project-root $Root --plan $planPath --approve-plan $plan.id --backup-root (Join-Path $scratch "backup") | Out-String
    Assert-True ($LASTEXITCODE -eq 0) ("Approved docs setup should succeed: " + $applyText)
  }
  finally {
    if (Test-Path -LiteralPath $scratch) { Remove-Item -LiteralPath $scratch -Recurse -Force }
  }
}

function Get-TestEmptyDocsDirectory {
  param([string]$Root)
  # Simulate a lost declared directory, including its generated entry. This fixture owns it.
  $directory = Join-Path $Root "docs/guides"
  $readme = Join-Path $directory "README.md"
  Assert-True ((@(Get-ChildItem -LiteralPath $directory -Force).Count -eq 1) -and (Test-Path -LiteralPath $readme -PathType Leaf)) "Fixture guides must contain only its generated README"
  Remove-Item -LiteralPath $readme -Force
  return $directory
}

function Assert-TestDocsDescriptionRefresh {
  param([string]$Root, [string]$Updater)
  $readme = Join-Path $Root "docs/README.md"
  $original = [IO.File]::ReadAllText($readme)
  $tail = "`r`nProject-owned prose and business links.`r`n"
  [IO.File]::WriteAllText($readme, ($original.Replace("## 当前目录说明", "## 过期目录说明") + $tail), [Text.UTF8Encoding]::new($false))
  foreach ($readMode in @("Check", "DryRun")) {
    $output = & $Updater -ProjectRoot $Root -Mode $readMode -NoPull -Detailed | Out-String
    Assert-Contains $output "docs-layout-descriptions-stale" "Updater should report stale managed descriptions"
    Assert-Contains ([IO.File]::ReadAllText($readme)) "## 过期目录说明" "Read modes must preserve stale content for review"
  }
  $output = & $Updater -ProjectRoot $Root -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $output "docs-layout-updated" "Ordinary Write should refresh managed descriptions"
  Assert-True ([IO.File]::ReadAllText($readme) -eq ($original + $tail)) "Managed refresh must preserve project prose exactly"
  $again = & $Updater -ProjectRoot $Root -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $again "docs-layout-ok" "Repeated ordinary Write should be idempotent"
}


if ($ReuseOnly) {
  $reuseRoot = New-TestProject
  $reuseOverlay = $null
  try {
    $capability = Join-Path $reuseRoot '.agents'
    $paths = @('agents/_shared/execution-guidance.md', 'plugins/coding-iris-plugin/rules/iris_coding_general.md')
    foreach ($skill in @('iris-coding', 'iris-backend-coding', 'iris-frontend-coding')) {
      $paths += "plugins/coding-iris-plugin/skills/$skill/SKILL.md"
    }
    foreach ($role in @('explorer', 'planner', 'coding', 'review', 'coordinator')) {
      $paths += "agents/$role-agent/AGENT.md"
    }
    $paths += @('workflows/standard-change.workflow.md', 'workflows/iris-change.workflow.md')
    foreach ($relative in $paths) {
      $target = Join-Path $capability $relative
      New-Item -ItemType Directory -Force -Path (Split-Path $target) | Out-Null
      Copy-Item -LiteralPath (Join-Path $repoRoot $relative) -Destination $target
    }
    # The test keeps the existing lightweight plugin manifest and migrations.
    $write = & (Join-Path $capability 'scripts/update-agents.ps1') -ProjectRoot $reuseRoot -Mode Write -NoPull -Detailed | Out-String
    Assert-Contains $write 'agent-thin-index' 'Standard update should complete'
    foreach ($relative in $paths) {
      Assert-True ([IO.File]::ReadAllText((Join-Path $capability $relative)) -eq [IO.File]::ReadAllText((Join-Path $repoRoot $relative))) "Updated reuse entry must retain canonical content: $relative"
    }
    $reuseOverlay = New-OverlayTestProject -CapabilityProjectRoot $reuseRoot
    $overlayWrite = & (Join-Path $reuseOverlay.ContextRoot 'scripts/update-agents.ps1') -ProjectRoot $reuseOverlay.WorkspaceRoot -Mode Write -NoPull -Detailed | Out-String
    Assert-Contains $overlayWrite 'capability-pull-skipped-overlay' 'Overlay update should complete'
    $manifest = Get-Content -Raw -Encoding UTF8 (Join-Path $reuseOverlay.ContextRoot 'capability.json') | ConvertFrom-Json
    $shared = Join-Path $manifest.capabilityRoot 'agents/_shared/execution-guidance.md'
    Assert-True (Test-Path -LiteralPath $shared -PathType Leaf) 'CapabilityRoot fallback must resolve shared protocol'
    foreach ($root in @($capability, $reuseOverlay.ContextRoot)) {
      foreach ($relative in $paths | Where-Object { $_ -ne 'agents/_shared/execution-guidance.md' }) {
        $entry = Join-Path $root $relative
        $content = [IO.File]::ReadAllText($entry)
        Assert-True ($content -eq [IO.File]::ReadAllText((Join-Path $repoRoot $relative))) "Deployed entry must retain canonical content: $entry"
        $reuseLinks = [regex]::Matches($content, '\]\(([^)]+)#开发复用\)')
        Assert-True ($reuseLinks.Count -gt 0) "Entry must route to development reuse: $entry"
        foreach ($match in $reuseLinks) {
          $resolved = [IO.Path]::GetFullPath((Join-Path (Split-Path $entry) $match.Groups[1].Value))
          Assert-True (Test-Path -LiteralPath $resolved -PathType Leaf) "Reuse pointer must resolve: $entry"
        }
      }
    }
    Write-Output 'Reuse standard/Overlay update tests passed'
  } finally {
    # Delete only returned fixture identities; unlink reparse points without following targets.
    function Remove-ReuseFixtureTree {
      param([string]$Path)
      $item = Get-Item -LiteralPath $Path -Force
      if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        $item.Delete()
      } elseif ($item.PSIsContainer) {
        foreach ($child in Get-ChildItem -LiteralPath $Path -Force) {
          Remove-ReuseFixtureTree -Path $child.FullName
        }
        Remove-Item -LiteralPath $Path -Force
      } else {
        Remove-Item -LiteralPath $Path -Force
      }
    }
    $ownedRoots = @($reuseRoot)
    if ($reuseOverlay) { $ownedRoots += @($reuseOverlay.WorkspaceRoot, $reuseOverlay.SourceTarget, $reuseOverlay.GitRoot) }
    $tempRoot = [IO.Path]::GetFullPath((Get-AgentsTestTemp)).TrimEnd('\')
    foreach ($target in $ownedRoots) {
      $absolute = [IO.Path]::GetFullPath($target)
      Assert-True ((Split-Path $absolute) -eq $tempRoot) "Cleanup must stay in fixture temp root: $absolute"
      Assert-True ((Split-Path $absolute -Leaf) -match '^agents-(update-test|overlay-update-test|overlay-source|overlay-git)-[a-f0-9]{32}$') "Cleanup requires a returned fixture identity: $absolute"
      if (Test-Path -LiteralPath $absolute) { Remove-ReuseFixtureTree -Path $absolute }
      Assert-True (-not (Test-Path -LiteralPath $absolute)) "Fixture cleanup must complete: $absolute"
    }
  }
  return
}

Assert-True (Test-Path -LiteralPath $scriptUnderTest -PathType Leaf) "scripts/update-agents.ps1 should exist"
Assert-True (Test-Path -LiteralPath $profileScriptUnderTest -PathType Leaf) "scripts/update-plugin-profile.ps1 should exist"
Assert-True (Test-Path -LiteralPath $agentThinIndexScriptUnderTest -PathType Leaf) "scripts/generate-agent-thin-index.ps1 should exist"
Assert-True (Test-Path -LiteralPath $vendorThinIndexScriptUnderTest -PathType Leaf) "scripts/generate-vendor-thin-index.ps1 should exist"
Assert-True (Test-Path -LiteralPath $checkFunctionalDiffScriptUnderTest -PathType Leaf) "scripts/check-functional-diff.ps1 should exist"
Assert-True (Test-Path -LiteralPath $installGitHooksScriptUnderTest -PathType Leaf) "scripts/install-git-hooks.ps1 should exist"
Assert-True (Test-Path -LiteralPath $preCommitHookUnderTest -PathType Leaf) "hooks/pre-commit should exist"
Assert-True (Test-Path -LiteralPath $skillDependencyResolverUnderTest -PathType Leaf) "skill dependency resolver should exist"
Assert-True (Test-Path -LiteralPath $workspaceContextModuleUnderTest -PathType Leaf) "Workspace Context module should exist"
Assert-True (Test-Path -LiteralPath $overlayInitializerUnderTest -PathType Leaf) "Overlay initializer should exist"
Assert-True (Test-Path -LiteralPath $preferVendorIrisMcpScriptUnderTest -PathType Leaf) "vendor MCP preference script should exist"

$runbookPath = Join-Path $repoRoot "docs/update-agents.md"
$readmePath = Join-Path $repoRoot "README.md"
$contextSkillPath = Join-Path $repoRoot "plugins/agent-context-kit/skills/project-context-maintenance/SKILL.md"
$contextReadmePath = Join-Path $repoRoot "plugins/agent-context-kit/README.md"
$installScriptPath = Join-Path $repoRoot "scripts/install-agents.ps1"
$codingIrisManifestPath = Join-Path $repoRoot "plugins/coding-iris-plugin/.agents-plugin/plugin.json"
$irisBackendRulePath = Join-Path $repoRoot "plugins/coding-iris-plugin/rules/iris_coding_backend.md"
$irisBackendSkillPath = Join-Path $repoRoot "plugins/coding-iris-plugin/skills/iris-backend-coding/SKILL.md"
$hisuiStyleIndexPath = Join-Path $repoRoot "plugins/coding-iris-plugin/references/hisui-style-index.md"
$hisuiWidgetIndexPath = Join-Path $repoRoot "plugins/coding-iris-plugin/references/hisui-widget-index.md"
$feedbackTemplatePath = Join-Path $repoRoot "feedback/framework/_template.md"
$feedbackProtocolPath = Join-Path $repoRoot "agents/_shared/feedback-protocol.md"
$extractDocManifestPath = Join-Path $repoRoot "plugins/extract-doc/.agents-plugin/plugin.json"
$codegraphQueryManifestPath = Join-Path $repoRoot "plugins/codegraph-query/.agents-plugin/plugin.json"
$irisCodegraphManifestPath = Join-Path $repoRoot "plugins/iris-codegraph/.agents-plugin/plugin.json"
$interfaceDevManifestPath = Join-Path $repoRoot "plugins/iris-interface-dev/.agents-plugin/plugin.json"
$cureFormDevManifestPath = Join-Path $repoRoot "plugins/iris-cure-form-dev/.agents-plugin/plugin.json"
$externalRegManifestPath = Join-Path $repoRoot "plugins/iris-external-reg/.agents-plugin/plugin.json"
Assert-True (Test-Path -LiteralPath $runbookPath -PathType Leaf) "docs/update-agents.md should exist"
Assert-True (Test-Path -LiteralPath $readmePath -PathType Leaf) "README.md should exist"
$updateScriptContent = Get-Content -Raw -Encoding UTF8 -Path $scriptUnderTest
$profileScriptContent = Get-Content -Raw -Encoding UTF8 -Path $profileScriptUnderTest
$installScriptContent = Get-Content -Raw -Encoding UTF8 -Path $installScriptPath
Assert-Contains $updateScriptContent "/agents/**" "update sparse checkout should include agents"
Assert-Contains $updateScriptContent "/workflows/**" "update sparse checkout should include workflows"
Assert-Contains $updateScriptContent "/feedback/**" "update sparse checkout should include feedback"
Assert-Contains $updateScriptContent "/hooks/**" "update sparse checkout should include hooks"
Assert-Contains $updateScriptContent "/scripts/iris-mcp.js" "update sparse checkout should deploy the MCP helper"
Assert-Contains $updateScriptContent "/scripts/*.js" "update sparse checkout should deploy root JavaScript runtime files"
Assert-Contains $updateScriptContent "prefer-vendor-iris-mcp.ps1" "update should prefer the bundled iris-agentic-dev executable"
Assert-Contains $updateScriptContent "/scripts/lib/**" "update sparse checkout should deploy Workspace Context runtime modules"
Assert-True (-not $updateScriptContent.Contains('"/.agents/**"')) "update sparse checkout must not deploy source-repository .agents context"
Assert-True (-not $updateScriptContent.Contains("!/skills/agent-kit-maintenance/")) "update sparse checkout should not need a maintenance-only root skill exception"
Assert-True (-not $updateScriptContent.Contains("!/skills/agent-kit-maintenance/**")) "update sparse checkout should not need a maintenance-only root skill content exception"
Assert-Contains $updateScriptContent '$runningFromInstalledAgents' "update should distinguish deployed runtime cleanup from source-repository execution"
Assert-Contains $updateScriptContent '"/work/"' "update should ignore local staging work directory"
Assert-Contains $updateScriptContent "generate-agent-thin-index.ps1" "update should invoke agent thin-index generation"
Assert-Contains $updateScriptContent "generate-vendor-thin-index.ps1" "update should invoke vendor thin-index generation"
Assert-Contains $updateScriptContent "resolve-plugin-skill-dependencies.ps1" "update should resolve plugin skill dependencies"
Assert-Contains $updateScriptContent "CleanupLegacyVendorSkills" "update should support explicit legacy vendor cleanup"
Assert-Contains $updateScriptContent "sync-runtime-skills.js" "update should invoke link-first runtime skill adapter"
Assert-Contains $updateScriptContent "2.25.0" "update should require Git 2.25.0 or newer for sparse-checkout subcommand"
Assert-Contains $updateScriptContent "Assert-GitSparseCheckoutSubcommandAvailable" "update should fail early when git sparse-checkout subcommand is unavailable"
Assert-Contains $installScriptContent "/agents/**" "install sparse checkout should include agents"
Assert-Contains $installScriptContent "/workflows/**" "install sparse checkout should include workflows"
Assert-Contains $installScriptContent "/feedback/**" "install sparse checkout should include feedback"
Assert-Contains $installScriptContent "/hooks/**" "install sparse checkout should include hooks"
Assert-Contains $installScriptContent "/scripts/iris-mcp.js" "install sparse checkout should deploy the MCP helper"
Assert-Contains $installScriptContent "/scripts/*.js" "install sparse checkout should deploy root JavaScript runtime files"
Assert-Contains $installScriptContent "prefer-vendor-iris-mcp.ps1" "install should prefer the bundled iris-agentic-dev executable"
Assert-Contains $installScriptContent "/scripts/lib/**" "install sparse checkout should deploy Workspace Context runtime modules"
Assert-True (-not $installScriptContent.Contains('"/.agents/**"')) "install sparse checkout must not deploy source-repository .agents context"
Assert-True (Test-Path -LiteralPath $irisMcpHelperUnderTest -PathType Leaf) "iris-mcp.js helper should exist at the deployed canonical path"
$irisAgenticRuleContent = Get-Content -Raw -Encoding UTF8 -LiteralPath $irisAgenticRuleUnderTest
Assert-Contains $irisAgenticRuleContent 'SELECT 1 AS Probe' "MCP diagnostics should use a real query probe"
Assert-Contains $irisAgenticRuleContent 'config_file=null' "MCP diagnostics should define the auto-discovery null-config boundary"
Assert-Contains $irisAgenticRuleContent 'HTTP 404/405' "MCP diagnostics should not expand one endpoint failure to the whole MCP"
Assert-Contains $irisAgenticRuleContent 'iris-session-mcp.js' "MCP diagnostics should use the managed adapter"
Assert-Contains $irisAgenticRuleContent 'imedical/session' "MCP diagnostics should verify the actual managed route receipt"
Assert-Contains $irisAgenticRuleContent 'iris_coverage' "MCP rules should document coverage execution"
Assert-Contains $irisAgenticRuleContent 'disabled_tools' "MCP rules should document tool suppression"
$irisMcpHelperContent = Get-Content -Raw -Encoding UTF8 -LiteralPath $irisMcpHelperUnderTest
Assert-Contains $irisMcpHelperContent "['get', 'head', 'fragment', 'compiled', 'list']" "MCP helper should allow only documented read-only document modes"
Assert-Contains $irisMcpHelperContent 'iris_coverage' "MCP helper should gate coverage execution"
Assert-Contains $irisMcpHelperContent 'compilePath' "MCP helper should summarize compile capabilities"
Assert-True (-not $installScriptContent.Contains("!/skills/agent-kit-maintenance/")) "install sparse checkout should not need a maintenance-only root skill exception"
Assert-True (-not $installScriptContent.Contains("core.hooksPath")) "install must not enable git hooks automatically"
Assert-Contains $updateScriptContent "git-hooks-not-enabled" "update should report hook availability without enabling hooks"
Assert-True (-not $updateScriptContent.Contains("git config core.hooksPath .agents/hooks")) "update must not enable git hooks automatically"
Assert-True (-not $installScriptContent.Contains("!/skills/agent-kit-maintenance/**")) "install sparse checkout should not need a maintenance-only root skill content exception"
Assert-Contains $installScriptContent '"/work/"' "install should ignore local staging work directory"
Assert-Contains $installScriptContent "2.25.0" "install should require Git 2.25.0 or newer for sparse-checkout subcommand"
Assert-Contains $installScriptContent "Assert-GitSparseCheckoutSubcommandAvailable" "install should fail early when git sparse-checkout subcommand is unavailable"
Assert-Contains $installScriptContent "Continue installing .agents" "install should not block .agents bootstrap when AGENTS.md is missing"
Assert-Contains $installScriptContent "/project-context-maintenance" "install should guide users or their agent to run project-context-maintenance after install"
Assert-True (-not $installScriptContent.Contains("Syncing vendor skills to runtime skill directory")) "install must not sync all vendor skills to user runtime directories"
Assert-Contains $installScriptContent ".agents/plugins/agent-context-kit/skills/project-context-maintenance/SKILL.md" "install should point to the real project-context-maintenance skill path"
Assert-Contains $profileScriptContent "available" "profile updater should support available"
Assert-Contains $profileScriptContent "enabled" "profile updater should support enabled"
Assert-Contains $profileScriptContent "disabled" "profile updater should support disabled"
$readmeContent = Get-Content -Raw -Encoding UTF8 -Path $readmePath
$contextSkillContent = Get-Content -Raw -Encoding UTF8 -Path $contextSkillPath
$contextReadmeContent = Get-Content -Raw -Encoding UTF8 -Path $contextReadmePath
foreach ($term in @("WorkspaceRoot", "CapabilityRoot", "ContextRoot", "SourceRoot", "GitRoot", "workspace-overlay", "不通过扫描父目录")) {
  Assert-Contains $contextSkillContent $term ("project-context-maintenance should define overlay term: " + $term)
}
Assert-Contains $contextSkillContent ".agents/capability.json" "Overlay maintenance should read capability manifest first"
Assert-Contains $contextSkillContent '不要求 ContextRoot `.git/info/exclude`' "Overlay ContextRoot should not require Git excludes"
Assert-Contains $contextSkillContent "shared Junction" "Overlay completion should validate shared Junctions"
Assert-Contains $contextSkillContent "enabled thin-index" "Overlay completion should validate enabled thin-index outputs"
Assert-Contains $contextSkillContent "其他模块" "Overlay completion should reject cross-module context leakage"
Assert-Contains $contextReadmeContent "workspace-overlay" "agent-context-kit README should document overlay mode"
Assert-Contains $readmeContent 'Git `2.25.0`' "README should document Git 2.25.0 requirement before local runbook exists"
Assert-Contains $readmeContent "git sparse-checkout" "README should explain sparse-checkout dependency before first install"
Assert-Contains $readmeContent "references/hisui-style-index.md" "README should route HISUI styles separately from widget APIs"
Assert-Contains $readmeContent "### extract-doc" "README should list the extract-doc plugin"
Assert-Contains $readmeContent "### codegraph-query" "README should list the codegraph-query plugin"
Assert-Contains $readmeContent "### iris-codegraph" "README should list the iris-codegraph plugin"
Assert-Contains $readmeContent "### iris-interface-dev" "README should list the current interface plugin name"
Assert-Contains $readmeContent "### iris-cure-form-dev" "README should list the cure form plugin"
Assert-Contains $readmeContent 'canonical `preview`' "README should document the cure form canonical preview gate"
Assert-Contains $readmeContent '`preview-run`' "README should document the canonical cure form browser runner"
Assert-Contains $readmeContent '`interaction-prepare`/`interaction-check`' "README should document the cure form manual interaction gate"
Assert-Contains $readmeContent 'cure-form-common-migration-config/v1' "README should document project-owned common migration configuration"
Assert-Contains $readmeContent "### iris-external-reg" "README should list the iris-external-reg plugin"
$runbookContent = Get-Content -Raw -Encoding UTF8 -Path $runbookPath
Assert-Contains $runbookContent "DryRun" "runbook should mention DryRun"
Assert-Contains $runbookContent "Write" "runbook should mention Write"
Assert-Contains $runbookContent "manifest-aware JS adapter" "runbook should document iris-mcp.js deployment for overlay contexts"
Assert-Contains $readmeContent "manifest-aware runtime adapter" "README should document generated overlay runtime adapters"
Assert-Contains $runbookContent "-Detailed" "runbook should mention -Detailed"
Assert-Contains $runbookContent "config-review-required" "runbook should mention config-review-required"
Assert-Contains $runbookContent "pull-blocked-dirty" "runbook should mention pull-blocked-dirty"
Assert-Contains $runbookContent "agents-up-to-date" "runbook should document the no-update status"
Assert-Contains $runbookContent "pull-blocked-ahead" "runbook should document local-ahead protection"
Assert-Contains $runbookContent "pull-blocked-diverged" "runbook should document diverged-branch protection"
Assert-Contains $runbookContent "git-upstream-missing" "runbook should document missing-upstream protection"
Assert-Contains $runbookContent "oldHash" "runbook should document structured Git hashes"
Assert-Contains $runbookContent "git clone" "runbook should support manual clone"
Assert-Contains $runbookContent "/project-context-maintenance" "runbook should guide users to maintain project context after install"
Assert-Contains $runbookContent "dependencies" "runbook should explain dependency plugin initialization order"
Assert-Contains $runbookContent ".agents/plugins/extract-doc/skills/extract-doc-ingest/SKILL.md" "runbook should point to the extract-doc init entry"
Assert-Contains $runbookContent ".agents/plugins/codegraph-query/skills/codegraph-query/SKILL.md" "runbook should point to the codegraph-query init entry"
Assert-Contains $runbookContent ".agents/plugins/iris-codegraph/skills/iris-codegraph/SKILL.md" "runbook should point to the iris-codegraph init entry"
Assert-Contains $runbookContent ".agents/plugins/iris-interface-dev/skills/iris-interface-init/SKILL.md" "runbook should point to the current interface plugin init entry"
Assert-Contains $runbookContent ".agents/plugins/iris-cure-form-dev/skills/cure-form-init/SKILL.md" "runbook should point to the cure form plugin init entry"
Assert-Contains $runbookContent "PreviewHisuiCss" "runbook should document the cure form preview resource profile migration"
Assert-Contains $runbookContent "--preview-verification" "runbook should document the cure form deployment preview gate"
Assert-Contains $runbookContent "--interaction-verification" "runbook should document the new-form manual interaction gate"
Assert-Contains $runbookContent "DHCDoc.Cure.AI.CureFormDeploy" "runbook should document the cure form deployment class migration"
Assert-Contains $runbookContent "plugin-profile-name-migration-planned" "runbook should document plugin canonical-name migration"
Assert-Contains $runbookContent ".agents/plugins/iris-external-reg/skills/iris-external-reg/SKILL.md" "runbook should point to the iris-external-reg init entry"
Assert-Contains $runbookContent "install-git-hooks.ps1" "runbook should document explicit git hook enablement"
Assert-Contains $runbookContent "git-hooks-not-enabled" "runbook should document hook status notes"
Assert-Contains $runbookContent "workspace-context-resolver-restored" "runbook should document legacy sparse runtime recovery"
Assert-Contains $runbookContent "workspace-context-resolver-restore-failed" "runbook should document legacy sparse recovery failures"
Assert-Contains $runbookContent "mcp-vendor-command-applied" "runbook should document bundled MCP command convergence"
Assert-Contains $runbookContent "重新读取并校验两份实际落盘文件" "runbook should require post-write verification semantics"
Assert-Contains $runbookContent "-Mode Write -NoPull -Detailed" "runbook should document deterministic convergence for historical deployed updaters"
Assert-Contains $readmeContent "旧版部署若只检出了" "README should explain legacy sparse runtime bootstrap compatibility"
$contextSkillContent = Get-Content -Raw -Encoding UTF8 -Path $contextSkillPath
Assert-Contains $contextSkillContent "docs/update-agents.md" "project-context-maintenance should route updates to docs/update-agents.md"
Assert-Contains $contextSkillContent "references/initialization.md" "project-context-maintenance should route initialization to its reference"
$contextInitContent = Get-Content -Raw -Encoding UTF8 -Path (Join-Path (Split-Path -Parent $contextSkillPath) "references/initialization.md")
Assert-Contains $contextInitContent "../../plugin-management/SKILL.md" "Initialization should delegate plugin operations to their canonical skill"
$pluginManagementContent = Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $repoRoot "plugins/agent-context-kit/skills/plugin-management/SKILL.md")
Assert-Contains $pluginManagementContent "update-plugin-profile.ps1" "Plugin management should use the profile tool after domain validation"
Assert-Contains $pluginManagementContent "../project-context-maintenance/SKILL.md#插件变更后的项目上下文收尾" "Plugin management should hand changed state back to the project context owner"
Assert-Contains $contextInitContent "../SKILL.md#插件变更后的项目上下文收尾" "Initialization should resume context completion without repeating plugin operations"
$irisBackendRuleContent = Get-Content -Raw -Encoding UTF8 -Path $irisBackendRulePath
$irisBackendSkillContent = Get-Content -Raw -Encoding UTF8 -Path $irisBackendSkillPath
Assert-Contains $irisBackendRuleContent 'references/cls-coding-format.md' "Backend rule should route to the canonical CLS format"
Assert-Contains $irisBackendSkillContent 'references/cls-coding-format.md' "Backend skill should route to the canonical CLS format"
$clsFormatContent = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $repoRoot 'plugins/coding-iris-plugin/references/cls-coding-format.md')
Assert-Contains $clsFormatContent 'continue:(cond1)&&(cond2)' "CLS reference should retain the contiguous postconditional example"
Assert-Contains $clsFormatContent 'continue:(cond1) && (cond2)' "CLS reference should explain why outer whitespace ends a postconditional"
$hisuiStyleIndexContent = Get-Content -Raw -Encoding UTF8 -Path $hisuiStyleIndexPath
$hisuiWidgetIndexContent = Get-Content -Raw -Encoding UTF8 -Path $hisuiWidgetIndexPath
Assert-Contains $hisuiStyleIndexContent "../rules/iris_coding_frontend.md" "HISUI style related path should resolve from references/"
Assert-Contains $hisuiStyleIndexContent '`vendor/hisui/dist/css/`' "HISUI style maintenance should document the source-repo vendor path"
Assert-Contains $hisuiStyleIndexContent '`.agents/vendor/hisui/dist/css/`' "HISUI style maintenance should document the deployed vendor path"
Assert-Contains $hisuiWidgetIndexContent "../rules/iris_coding_frontend.md" "HISUI widget related path should resolve from references/"
Assert-Contains $hisuiWidgetIndexContent "source-index.json" "HISUI widget references should locate the current pinned snapshot"
Assert-Contains $hisuiStyleIndexContent "resource-warnings.json" "HISUI style references should disclose known upstream resource gaps"
Assert-Contains (Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $repoRoot "docs/update-agents.md")) "HISUI 资产更新" "Update runbook should explain packaged HISUI assets without business-project builds"
$feedbackTemplateContent = Get-Content -Raw -Encoding UTF8 -Path $feedbackTemplatePath
$feedbackProtocolContent = Get-Content -Raw -Encoding UTF8 -Path $feedbackProtocolPath
Assert-Contains $feedbackTemplateContent "<!-- discovery-process -->" "feedback template should require the discovery process"
Assert-Contains $feedbackProtocolContent "<!-- discovery-process -->" "feedback protocol example should match the feedback skill contract"
$extractDocManifest = Get-Content -Raw -Encoding UTF8 -Path $extractDocManifestPath | ConvertFrom-Json
$codegraphQueryManifest = Get-Content -Raw -Encoding UTF8 -Path $codegraphQueryManifestPath | ConvertFrom-Json
$irisCodegraphManifest = Get-Content -Raw -Encoding UTF8 -Path $irisCodegraphManifestPath | ConvertFrom-Json
$interfaceDevManifest = Get-Content -Raw -Encoding UTF8 -Path $interfaceDevManifestPath | ConvertFrom-Json
$codingIrisManifest = Get-Content -Raw -Encoding UTF8 -Path $codingIrisManifestPath | ConvertFrom-Json
$cureFormDevManifest = Get-Content -Raw -Encoding UTF8 -Path $cureFormDevManifestPath | ConvertFrom-Json
$externalRegManifest = Get-Content -Raw -Encoding UTF8 -Path $externalRegManifestPath | ConvertFrom-Json
Assert-True ($extractDocManifest.name -eq "extract-doc") "extract-doc manifest should parse with the expected name"
Assert-True ($codegraphQueryManifest.name -eq "codegraph-query") "codegraph-query manifest should parse with the expected name"
Assert-True ($codegraphQueryManifest.initSkill -eq "codegraph-query") "codegraph-query should expose its query skill as init entry"
Assert-True (($codegraphQueryManifest.dependencies -contains "iris-codegraph")) "codegraph-query should declare iris-codegraph as a dependency"
Assert-True ($irisCodegraphManifest.name -eq "iris-codegraph") "iris-codegraph manifest should parse with the expected name"
Assert-True (($irisCodegraphManifest.dependencies -contains "coding-iris-plugin")) "iris-codegraph should declare coding-iris-plugin as a dependency"
Assert-True ($interfaceDevManifest.name -eq "iris-interface-dev") "interface plugin manifest should use the current canonical name"
Assert-True (@($interfaceDevManifest.configMigrations | Where-Object { $_.id -eq "interface-output-root-v1" }).Count -eq 1) "interface plugin should declare the output-root migration"
Assert-True ([version]$codingIrisManifest.version -ge [version]"0.6.0") "coding iris plugin manifest should expose guarded demand commit workflow"
Assert-True (@($codingIrisManifest.configMigrations | Where-Object { $_.id -eq "demand-delivery-type-v1" }).Count -eq 1) "coding iris plugin should declare demand delivery type migration"
Assert-True (@($codingIrisManifest.configMigrations | Where-Object { $_.id -eq "iris-development-config-v1" }).Count -eq 1) "coding iris plugin should register automatic development config completion in the existing update migration pipeline"
Assert-True (@($codingIrisManifest.configMigrations | Where-Object { $_.id -eq "iris-managed-session-v1" }).Count -eq 1) "coding iris plugin should register managed session migration in the existing updater"
Assert-True (Test-Path -LiteralPath (Join-Path $repoRoot "plugins/demand-delivery-plugin/skills/demand-commit/SKILL.md") -PathType Leaf) "demand delivery plugin should include demand-commit"
Assert-True ($cureFormDevManifest.name -eq "iris-cure-form-dev") "cure form plugin manifest should use the canonical name"
Assert-True ([version]$cureFormDevManifest.version -ge [version]"0.7.2") "cure form plugin manifest should accept the coding iris v0.9 compatibility range"
Assert-True (($cureFormDevManifest.dependencies -contains "extract-doc")) "cure form plugin should declare extract-doc as a dependency"
Assert-True (($cureFormDevManifest.dependencies -contains "coding-iris-plugin")) "cure form plugin should declare coding-iris-plugin as a dependency"
Assert-True ($cureFormDevManifest.dependencyVersions.'coding-iris-plugin'.minVersion -eq "0.3.1") "cure form plugin should retain the overlay-aware coding plugin minimum"
Assert-True ([version]$cureFormDevManifest.dependencyVersions.'coding-iris-plugin'.minVersion -le [version]$codingIrisManifest.version -and [version]$cureFormDevManifest.dependencyVersions.'coding-iris-plugin'.maxVersionExclusive -gt [version]$codingIrisManifest.version) "cure form plugin should accept current coding iris version"
Assert-True ([version]$irisCodegraphManifest.dependencyVersions.'coding-iris-plugin'.minVersion -le [version]$codingIrisManifest.version -and [version]$irisCodegraphManifest.dependencyVersions.'coding-iris-plugin'.maxVersionExclusive -gt [version]$codingIrisManifest.version) "iris-codegraph should accept current coding iris version"
Assert-True ([version]$interfaceDevManifest.dependencyVersions.'coding-iris-plugin'.minVersion -le [version]$codingIrisManifest.version -and [version]$interfaceDevManifest.dependencyVersions.'coding-iris-plugin'.maxVersionExclusive -gt [version]$codingIrisManifest.version) "interface plugin should accept current coding iris version"
Assert-True (($externalRegManifest.dependencies -contains "extract-doc")) "iris-external-reg should declare extract-doc as a dependency"
Assert-True (($externalRegManifest.dependencies -contains "coding-iris-plugin")) "iris-external-reg should declare coding-iris-plugin as a dependency"
Assert-True ([version]$externalRegManifest.dependencyVersions.'coding-iris-plugin'.minVersion -le [version]$codingIrisManifest.version -and [version]$externalRegManifest.dependencyVersions.'coding-iris-plugin'.maxVersionExclusive -gt [version]$codingIrisManifest.version) "iris-external-reg should accept current coding iris version"
Assert-Contains $contextInitContent "install-git-hooks.ps1" "project-context-maintenance should mention optional git hook enablement"
Assert-True (Test-Path -LiteralPath $repositoryMaintenanceSkillUnderTest -PathType Leaf) "repository-local maintenance skill should live under .agents/skills"
Assert-True (-not (Test-Path -LiteralPath $legacyRepositoryMaintenanceSkillUnderTest)) "root skills should not retain the maintenance-only exception"

$syntheticCredential = [guid]::NewGuid().ToString("N")
$mcpPreferenceProjectRoot = New-TestProject
try {
  $vendorExePath = Join-Path $mcpPreferenceProjectRoot ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe"
  New-Item -ItemType Directory -Force -Path (Join-Path $mcpPreferenceProjectRoot ".agents/config") | Out-Null
  $genericConfig = Join-Path $mcpPreferenceProjectRoot ".agents/config/project.jsonc"
  Set-Content -Encoding UTF8 -LiteralPath $genericConfig -Value '{}'
  $genericHash = (Get-FileHash $genericConfig).Hash
  $check = & $scriptUnderTest -ProjectRoot $mcpPreferenceProjectRoot -Mode Check -NoPull | Out-String
  Assert-Contains $check "mcp-vendor-command-not-configured" "Check must classify a generic project without an IRIS runtime"
  Assert-True (-not $check.Contains("mcp-vendor-executable-missing")) "Check must not request the optional runtime"
  foreach ($absent in @(".mcp.json", ".agents/config/project-env.json", ".agents/vendor/iris-agentic-dev")) {
    Assert-True (-not (Test-Path (Join-Path $mcpPreferenceProjectRoot $absent))) "Check must not create $absent"
  }
  Assert-True ((Get-FileHash $genericConfig).Hash -eq $genericHash) "Check must preserve generic configuration"

  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $vendorExePath) | Out-Null
  [System.IO.File]::WriteAllBytes($vendorExePath, [byte[]](1, 2, 3))

  $mcpConfigPath = Join-Path $mcpPreferenceProjectRoot ".mcp.json"
  $projectEnvPath = Join-Path $mcpPreferenceProjectRoot ".agents/config/project-env.json"
  Set-Content -Encoding UTF8 -Path $mcpConfigPath -Value @"
{
  "mcpServers": {
    "custom-iris": {
      "command": "D:/tools/iris-agentic-dev.exe",
      "args": ["mcp", "--namespace", "TEST"],
      "env": {
        "IRIS_USERNAME": "preserve-user",
        "IRIS_PASSWORD": "$syntheticCredential"
      }
    },
    "other-server": {
      "command": "node",
      "args": ["other.js"]
    }
  }
}
"@
  Set-Content -Encoding UTF8 -Path $projectEnvPath -Value @"
{
  "iris": {
    "host": "preserve-host",
    "username": "preserve-user",
    "password": "$syntheticCredential",
    "namespace": "TEST"
  },
  "mcp": {
    "serverName": "custom-iris",
    "serverPath": "D:/tools/iris-agentic-dev.exe",
    "includeBuiltInSkills": false
  }
}
"@

  $mcpBeforeDryRun = [System.IO.File]::ReadAllText($mcpConfigPath, [System.Text.Encoding]::UTF8)
  $projectEnvBeforeDryRun = [System.IO.File]::ReadAllText($projectEnvPath, [System.Text.Encoding]::UTF8)
  $preferenceDryRun = & $preferVendorIrisMcpScriptUnderTest -ProjectRoot $mcpPreferenceProjectRoot -Mode DryRun
  Assert-True ($preferenceDryRun.status -eq "mcp-vendor-command-planned") "DryRun should plan bundled MCP command convergence"
  Assert-True ([System.IO.File]::ReadAllText($mcpConfigPath, [System.Text.Encoding]::UTF8) -eq $mcpBeforeDryRun) "DryRun must preserve .mcp.json bytes"
  Assert-True ([System.IO.File]::ReadAllText($projectEnvPath, [System.Text.Encoding]::UTF8) -eq $projectEnvBeforeDryRun) "DryRun must preserve project-env.json bytes"

  $preferenceWrite = & $preferVendorIrisMcpScriptUnderTest -ProjectRoot $mcpPreferenceProjectRoot -Mode Write
  Assert-True ($preferenceWrite.status -eq "mcp-vendor-command-applied") "Write should apply bundled MCP command convergence"
  $mcpAfterWrite = Get-Content -Raw -Encoding UTF8 -Path $mcpConfigPath | ConvertFrom-Json
  $projectEnvAfterWrite = Get-Content -Raw -Encoding UTF8 -Path $projectEnvPath | ConvertFrom-Json
  Assert-True ($mcpAfterWrite.mcpServers.'custom-iris'.command -eq ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe") "Write should point the configured MCP server to the bundled executable"
  Assert-True ($mcpAfterWrite.mcpServers.'custom-iris'.args[2] -eq "TEST") "Write must preserve MCP args"
  Assert-True ($mcpAfterWrite.mcpServers.'custom-iris'.env.IRIS_PASSWORD -eq $syntheticCredential) "Write must preserve MCP env fields"
  Assert-True ($mcpAfterWrite.mcpServers.'other-server'.command -eq "node") "Write must preserve unrelated MCP servers"
  Assert-True ($projectEnvAfterWrite.mcp.serverPath -eq ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe") "Write should keep project-env MCP path aligned"
  Assert-True ($projectEnvAfterWrite.iris.password -eq $syntheticCredential) "Write must preserve project-env connection fields"

  $mcpAfterFirstWrite = [System.IO.File]::ReadAllText($mcpConfigPath, [System.Text.Encoding]::UTF8)
  $preferenceSecondWrite = & $preferVendorIrisMcpScriptUnderTest -ProjectRoot $mcpPreferenceProjectRoot -Mode Write
  Assert-True ($preferenceSecondWrite.status -eq "mcp-vendor-command-unchanged") "Repeated Write should be idempotent"
  Assert-True ([System.IO.File]::ReadAllText($mcpConfigPath, [System.Text.Encoding]::UTF8) -eq $mcpAfterFirstWrite) "Idempotent Write must preserve .mcp.json bytes"

  $mcpAfterWrite.mcpServers.'custom-iris'.command = "D:/tools/iris-agentic-dev.exe"
  [System.IO.File]::WriteAllText($mcpConfigPath, (($mcpAfterWrite | ConvertTo-Json -Depth 20) + [Environment]::NewLine), (New-Object System.Text.UTF8Encoding($false)))
  Remove-Item -LiteralPath $vendorExePath
  $mcpBeforeMissingVendor = [System.IO.File]::ReadAllText($mcpConfigPath, [System.Text.Encoding]::UTF8)
  $missingVendorResult = & $preferVendorIrisMcpScriptUnderTest -ProjectRoot $mcpPreferenceProjectRoot -Mode Write
  Assert-True ($missingVendorResult.status -eq "mcp-vendor-executable-missing") "Missing vendor executable should preserve the configured fallback"
  Assert-True ([System.IO.File]::ReadAllText($mcpConfigPath, [System.Text.Encoding]::UTF8) -eq $mcpBeforeMissingVendor) "Missing vendor executable must not rewrite .mcp.json"
  Remove-Item -LiteralPath $projectEnvPath
  foreach ($case in @(
    @('{"mcpServers":{"manual":{"command":"iris-agentic-dev.exe"}}}', 'mcp-vendor-executable-missing'),
    @('{"mcpServers":{"iris-agentic-dev":{"command":"custom-launcher"}}}', 'mcp-vendor-custom-command-preserved'),
    @('{"mcpServers":{"a":{"command":"iris-agentic-dev"},"b":{"command":"iris-agentic-dev.exe"}}}', 'mcp-vendor-command-ambiguous'),
    @('{', 'mcp-vendor-config-invalid')
  )) {
    Set-Content -Encoding UTF8 -LiteralPath $mcpConfigPath -Value $case[0]
    $before = (Get-FileHash $mcpConfigPath).Hash
    $result = & $preferVendorIrisMcpScriptUnderTest -ProjectRoot $mcpPreferenceProjectRoot -Mode Write
    Assert-True ($result.status -eq $case[1]) "Expected $($case[1]), got $($result.status)"
    Assert-True ((Get-FileHash $mcpConfigPath).Hash -eq $before) "Must preserve manual configuration"
  }

}
finally {
  if (Test-Path -LiteralPath $mcpPreferenceProjectRoot) {
    Remove-Item -LiteralPath $mcpPreferenceProjectRoot -Recurse -Force
  }
}

$deployedSyntheticCredential = [guid]::NewGuid().ToString("N")
$deployedUpgradeSourceProject = New-TestProject
$deployedUpgradeRemote = Join-Path (Get-AgentsTestTemp) ("agents-upgrade-remote-" + [System.Guid]::NewGuid().ToString("N") + ".git")
$deployedUpgradeProjectRoot = Join-Path (Get-AgentsTestTemp) ("agents-deployed-upgrade-" + [System.Guid]::NewGuid().ToString("N"))
try {
  $upgradeSourceAgentsRoot = Join-Path $deployedUpgradeSourceProject ".agents"
  $upgradeSourceUpdater = Join-Path $upgradeSourceAgentsRoot "scripts/update-agents.ps1"
  $upgradeSourcePreferenceScript = Join-Path $upgradeSourceAgentsRoot "scripts/prefer-vendor-iris-mcp.ps1"
  $upgradeSourceVendorExe = Join-Path $upgradeSourceAgentsRoot "vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $upgradeSourceVendorExe) | Out-Null
  [System.IO.File]::WriteAllBytes($upgradeSourceVendorExe, [byte[]](1, 2, 3))

  $upgradeSourceMetadata = Join-Path $upgradeSourceAgentsRoot "vendor/iris-agentic-dev/managed-build.json"
  [IO.File]::WriteAllText($upgradeSourceMetadata, '{"schema":"iris-managed-vendor/v1","patch":"managed-sessions-v3"}', [Text.UTF8Encoding]::new($false))
  $currentUpdaterText = [System.IO.File]::ReadAllText($scriptUnderTest, [System.Text.Encoding]::UTF8)
  $preferenceBlockStart = $currentUpdaterText.IndexOf('$preferVendorIrisMcpScript = Join-Path $capabilityRoot "scripts/prefer-vendor-iris-mcp.ps1"')
  $preferenceBlockEnd = $currentUpdaterText.IndexOf('foreach ($item in (Get-GitHooksStatus', $preferenceBlockStart)
  Assert-True (($preferenceBlockStart -ge 0) -and ($preferenceBlockEnd -gt $preferenceBlockStart)) "Upgrade fixture should locate the new MCP preference block"
  $legacyUpdaterText = $currentUpdaterText.Substring(0, $preferenceBlockStart) + $currentUpdaterText.Substring($preferenceBlockEnd)
  Assert-True (-not $legacyUpdaterText.Contains('scripts/prefer-vendor-iris-mcp.ps1')) "Upgrade fixture legacy updater must predate MCP preference"
  [System.IO.File]::WriteAllText($upgradeSourceUpdater, $legacyUpdaterText, (New-Object System.Text.UTF8Encoding($false)))
  Remove-Item -LiteralPath $upgradeSourcePreferenceScript

  git -C $upgradeSourceAgentsRoot add -A
  Assert-True ($LASTEXITCODE -eq 0) "Upgrade fixture should stage the legacy capability"
  git -C $upgradeSourceAgentsRoot commit -m "test: seed deployed legacy updater" | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Upgrade fixture should commit the legacy capability"

  git init --bare $deployedUpgradeRemote | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Upgrade fixture should create a local bare remote"
  git -C $upgradeSourceAgentsRoot remote add origin $deployedUpgradeRemote
  Assert-True ($LASTEXITCODE -eq 0) "Upgrade fixture should register the local bare remote"
  git -C $upgradeSourceAgentsRoot push -u origin HEAD | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Upgrade fixture should publish the legacy capability"

  New-Item -ItemType Directory -Force -Path $deployedUpgradeProjectRoot | Out-Null
  $deployedAgentsRoot = Join-Path $deployedUpgradeProjectRoot ".agents"
  git clone $deployedUpgradeRemote $deployedAgentsRoot | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Upgrade fixture should clone a deployed legacy capability"
  Add-Content -Encoding UTF8 -Path (Join-Path $deployedAgentsRoot ".git/info/exclude") -Value @(
    "/config/",
    "/memory/",
    "/rules/",
    "/skills/",
    "/scripts/",
    "/work/"
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $deployedUpgradeProjectRoot "AGENTS.md") -Value "# Deployed Upgrade Test"
  New-Item -ItemType Directory -Force -Path (Join-Path $deployedAgentsRoot "config") | Out-Null
  $deployedMcpPath = Join-Path $deployedUpgradeProjectRoot ".mcp.json"
  $deployedProjectEnvPath = Join-Path $deployedAgentsRoot "config/project-env.json"
  Set-Content -Encoding UTF8 -Path $deployedMcpPath -Value @"
{
  "mcpServers": {
    "deployed-iris": {
      "command": "D:/legacy/iris-agentic-dev.exe",
      "args": ["mcp", "--namespace", "DEPLOYED"],
      "env": {
        "IRIS_USERNAME": "preserve-deployed-user",
        "IRIS_PASSWORD": "$deployedSyntheticCredential",
        "IRIS_NAMESPACE": "DEPLOYED"
      }
    },
    "deployed-other": {
      "command": "node",
      "args": ["other.js"]
    }
  }
}
"@
  Set-Content -Encoding UTF8 -Path $deployedProjectEnvPath -Value @"
{
  "iris": {
    "host": "preserve-deployed-host",
    "username": "preserve-deployed-user",
    "password": "$deployedSyntheticCredential",
    "namespace": "DEPLOYED"
  },
  "mcp": {
    "serverName": "deployed-iris",
    "serverPath": "D:/legacy/iris-agentic-dev.exe",
    "includeBuiltInSkills": false
  },
  "preservedObject": {
    "value": "keep-me"
  }
}
"@

  [System.IO.File]::WriteAllText($upgradeSourceUpdater, $currentUpdaterText, (New-Object System.Text.UTF8Encoding($false)))
  Copy-Item -LiteralPath $preferVendorIrisMcpScriptUnderTest -Destination $upgradeSourcePreferenceScript
  [IO.File]::WriteAllBytes($upgradeSourceVendorExe, [byte[]](4, 5, 6))
  $upgradeDigest = (Get-FileHash -LiteralPath $upgradeSourceVendorExe -Algorithm SHA256).Hash.ToLowerInvariant()
  [IO.File]::WriteAllText($upgradeSourceMetadata, ('{"schema":"iris-managed-vendor/v1","patch":"managed-sessions-v5","sha256":"' + $upgradeDigest + '"}'), [Text.UTF8Encoding]::new($false))
  git -C $upgradeSourceAgentsRoot add scripts/update-agents.ps1 scripts/prefer-vendor-iris-mcp.ps1 vendor/iris-agentic-dev
  Assert-True ($LASTEXITCODE -eq 0) "Upgrade fixture should stage the new updater runtime"
  git -C $upgradeSourceAgentsRoot commit -m "test: publish vendor MCP preference" | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Upgrade fixture should commit the new updater runtime"
  git -C $upgradeSourceAgentsRoot push | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Upgrade fixture should publish the new updater runtime"
  $publishedUpgradeHead = (git -C $upgradeSourceAgentsRoot rev-parse HEAD).Trim()

  $legacyDeployedUpdater = Join-Path $deployedAgentsRoot "scripts/update-agents.ps1"
  $legacyDeployedHead = (git -C $deployedAgentsRoot rev-parse HEAD).Trim()
  Assert-True (-not ([System.IO.File]::ReadAllText($legacyDeployedUpdater, [System.Text.Encoding]::UTF8).Contains('scripts/prefer-vendor-iris-mcp.ps1'))) "Deployed fixture should start from the legacy updater"
  $deployedUpgradeOutput = & $legacyDeployedUpdater -ProjectRoot $deployedUpgradeProjectRoot -Mode Write -Detailed | Out-String
  Assert-Contains $deployedUpgradeOutput "mcp-vendor-command-applied" "One deployed-project Write should self-update and apply vendor MCP convergence"
  Assert-Contains $deployedUpgradeOutput "agents-updated" "A self-updating Write should preserve the Git update status after restart"
  Assert-Contains $deployedUpgradeOutput $legacyDeployedHead "A self-updating Write should preserve oldHash after restart"
  Assert-Contains $deployedUpgradeOutput $publishedUpgradeHead "A self-updating Write should preserve newHash after restart"
  Assert-True ((git -C $deployedAgentsRoot rev-parse HEAD).Trim() -eq $publishedUpgradeHead) "Deployed capability should fast-forward to the published updater"
  Assert-True (Test-Path -LiteralPath (Join-Path $deployedAgentsRoot "scripts/prefer-vendor-iris-mcp.ps1") -PathType Leaf) "Deployed sparse checkout should materialize the new MCP preference script"

  $deployedMcpAfterUpgrade = Get-Content -Raw -Encoding UTF8 -Path $deployedMcpPath | ConvertFrom-Json
  $deployedProjectEnvAfterUpgrade = Get-Content -Raw -Encoding UTF8 -Path $deployedProjectEnvPath | ConvertFrom-Json
  Assert-True ($deployedMcpAfterUpgrade.mcpServers.'deployed-iris'.command -eq ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe") "Deployed upgrade should update .mcp.json to the vendor executable"
  Assert-True ($deployedProjectEnvAfterUpgrade.mcp.serverPath -eq ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe") "Deployed upgrade should update project-env.json to the vendor executable"
  Assert-True ($deployedMcpAfterUpgrade.mcpServers.'deployed-iris'.env.IRIS_PASSWORD -eq $deployedSyntheticCredential) "Deployed upgrade must preserve MCP connection fields"
  Assert-True ($deployedMcpAfterUpgrade.mcpServers.'deployed-other'.command -eq "node") "Deployed upgrade must preserve unrelated MCP servers"
  Assert-True ($deployedProjectEnvAfterUpgrade.iris.password -eq $deployedSyntheticCredential) "Deployed upgrade must preserve project-env connection fields"
  Assert-True ($deployedProjectEnvAfterUpgrade.preservedObject.value -eq "keep-me") "Deployed upgrade must preserve unrelated project-env objects"

  $deployedBuild = Get-Content -LiteralPath (Join-Path $deployedAgentsRoot "vendor/iris-agentic-dev/managed-build.json") -Raw -Encoding UTF8 | ConvertFrom-Json
  Assert-True ($deployedBuild.patch -eq "managed-sessions-v5") "Normal update must replace deployed v3 build metadata"
  $deployedDigest = (Get-FileHash -LiteralPath (Join-Path $deployedAgentsRoot "vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe") -Algorithm SHA256).Hash.ToLowerInvariant()
  Assert-True ($deployedDigest -eq $deployedBuild.sha256 -and $deployedDigest -eq $upgradeDigest) "Normal update must distribute matching vendor bytes and metadata"

  $deployedMcpStable = [System.IO.File]::ReadAllText($deployedMcpPath, [System.Text.Encoding]::UTF8)
  $deployedProjectEnvStable = [System.IO.File]::ReadAllText($deployedProjectEnvPath, [System.Text.Encoding]::UTF8)
  $deployedSecondWrite = & (Join-Path $deployedAgentsRoot "scripts/update-agents.ps1") -ProjectRoot $deployedUpgradeProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $deployedSecondWrite "mcp-vendor-command-unchanged" "Repeated deployed-project Write should be idempotent"
  Assert-True ([System.IO.File]::ReadAllText($deployedMcpPath, [System.Text.Encoding]::UTF8) -eq $deployedMcpStable) "Repeated deployed-project Write must preserve .mcp.json bytes"
  Assert-True ([System.IO.File]::ReadAllText($deployedProjectEnvPath, [System.Text.Encoding]::UTF8) -eq $deployedProjectEnvStable) "Repeated deployed-project Write must preserve project-env.json bytes"
}
finally {
  foreach ($path in @($deployedUpgradeProjectRoot, $deployedUpgradeRemote, $deployedUpgradeSourceProject)) {
    if (Test-Path -LiteralPath $path) {
      Remove-Item -LiteralPath $path -Recurse -Force
    }
  }
}

$gitStateProjectRoot = New-TestProject
$gitStateRemote = Join-Path (Get-AgentsTestTemp) ("agents-git-state-remote-" + [System.Guid]::NewGuid().ToString("N"))
$gitStatePublisher = Join-Path (Get-AgentsTestTemp) ("agents-git-state-publisher-" + [System.Guid]::NewGuid().ToString("N"))
try {
  $gitStateAgentsRoot = Join-Path $gitStateProjectRoot ".agents"
  git -C $gitStateAgentsRoot config user.email "test@example.invalid"
  git -C $gitStateAgentsRoot config user.name "Test User"
  git -C $gitStateAgentsRoot config core.autocrlf false
  # Seed old tracked documentation before publishing the capability.
  foreach ($relative in @("docs/imedical-knowledge.md", "docs/component-version-management.md", "docs/validation/old/report.md", "docs/deploy/old/sample.md")) {
    $oldDoc = Join-Path $gitStateAgentsRoot $relative
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $oldDoc) | Out-Null
    Set-Content -Encoding UTF8 -LiteralPath $oldDoc -Value "old managed documentation"
  }
  git -C $gitStateAgentsRoot add .
  git -C $gitStateAgentsRoot commit -m "test: seed updater Git state fixture" | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Git state fixture should commit the initial capability"
  $gitStateBranch = (git -C $gitStateAgentsRoot branch --show-current).Trim()
  git init --bare $gitStateRemote | Out-Null
  git -C $gitStateAgentsRoot remote add origin $gitStateRemote
  git -C $gitStateAgentsRoot push -u origin $gitStateBranch | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Git state fixture should publish the initial capability"

  $equalHash = (git -C $gitStateAgentsRoot rev-parse HEAD).Trim()
  $equalOutput = & (Join-Path $gitStateAgentsRoot "scripts/update-agents.ps1") -ProjectRoot $gitStateProjectRoot -Mode DryRun -Detailed | Out-String
  Assert-Contains $equalOutput "agents-up-to-date" ("Equal HEAD and upstream should report agents-up-to-date. Output: " + $equalOutput)
  Assert-Contains $equalOutput $equalHash "Up-to-date detail should include the current Git hash"
  Assert-Contains $equalOutput "plugin-available" "Up-to-date Git state should continue into local convergence checks"
  Assert-True (-not $equalOutput.Contains("agents-updated")) "Equal HEAD and upstream must not report agents-updated"
  Assert-Contains (Get-Content -Raw -LiteralPath (Join-Path $gitStateAgentsRoot ".git/info/sparse-checkout")) "/scripts/lib/**" "Up-to-date Git state should still refresh sparse checkout"

  git clone $gitStateRemote $gitStatePublisher | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Git state fixture should clone a publisher"
  git -C $gitStatePublisher config user.email "test@example.invalid"
  git -C $gitStatePublisher config user.name "Test User"
  New-Item -ItemType Directory -Force -Path (Join-Path $gitStatePublisher "docs") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $gitStatePublisher "docs/remote-update.md") -Value "remote update"
  New-Item -ItemType Directory -Force -Path (Join-Path $gitStatePublisher "docs/guides") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $gitStatePublisher "maintenance/governance") | Out-Null
  Move-Item -LiteralPath (Join-Path $gitStatePublisher "docs/imedical-knowledge.md") -Destination (Join-Path $gitStatePublisher "docs/guides/imedical-knowledge.md")
  Move-Item -LiteralPath (Join-Path $gitStatePublisher "docs/component-version-management.md") -Destination (Join-Path $gitStatePublisher "maintenance/governance/component-version-management.md")
  Remove-Item -LiteralPath (Join-Path $gitStatePublisher "docs/validation/old/report.md")
  Remove-Item -LiteralPath (Join-Path $gitStatePublisher "docs/deploy/old/sample.md")
  git -C $gitStatePublisher add -A docs maintenance
  git -C $gitStatePublisher commit -m "test: publish remote updater change" | Out-Null
  git -C $gitStatePublisher push | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Git state fixture should publish a remote-only commit"

  $behindOldHash = (git -C $gitStateAgentsRoot rev-parse HEAD).Trim()
  $remoteHash = (git -C $gitStatePublisher rev-parse HEAD).Trim()
  # Strict read-only modes must leave old managed paths until an updating run.
  $null = & (Join-Path $gitStateAgentsRoot "scripts/update-agents.ps1") -ProjectRoot $gitStateProjectRoot -Mode Check -NoPull
  $null = & (Join-Path $gitStateAgentsRoot "scripts/update-agents.ps1") -ProjectRoot $gitStateProjectRoot -Mode DryRun -NoPull
  Assert-True ((git -C $gitStateAgentsRoot rev-parse HEAD).Trim() -eq $behindOldHash) "Read-only modes must not migrate docs"
  Assert-True (Test-Path -LiteralPath (Join-Path $gitStateAgentsRoot "docs/imedical-knowledge.md")) "Read-only modes must keep old docs"
  Add-Content -Encoding UTF8 -LiteralPath (Join-Path $gitStateAgentsRoot ".git/info/exclude") -Value "/docs/validation/custom.md"
  Set-Content -Encoding UTF8 -LiteralPath (Join-Path $gitStateAgentsRoot "docs/validation/custom.md") -Value "user-owned documentation"
  $behindOutput = & (Join-Path $gitStateAgentsRoot "scripts/update-agents.ps1") -ProjectRoot $gitStateProjectRoot -Mode DryRun -Detailed | Out-String
  Assert-Contains $behindOutput "agents-updated" "A local-behind branch should fast-forward and report agents-updated"
  Assert-Contains $behindOutput $behindOldHash "Updated detail should include oldHash"
  Assert-Contains $behindOutput $remoteHash "Updated detail should include newHash and upstreamHash"
  Assert-Contains $behindOutput "plugin-available" "A completed fast-forward should continue into local convergence checks"
  Assert-True ((git -C $gitStateAgentsRoot rev-parse HEAD).Trim() -eq $remoteHash) "A local-behind branch should fast-forward to upstream"

  Assert-True (Test-Path -LiteralPath (Join-Path $gitStateAgentsRoot "docs/guides/imedical-knowledge.md")) "Updater should materialize the new documentation path"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $gitStateAgentsRoot "docs/imedical-knowledge.md"))) "Updater should remove the old tracked documentation path"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $gitStateAgentsRoot "docs/component-version-management.md"))) "Updater should remove old source-only docs"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $gitStateAgentsRoot "maintenance"))) "Updater sparse refresh must exclude maintenance docs"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $gitStateAgentsRoot "docs/deploy"))) "Updater should remove emptied historical directories"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $gitStateAgentsRoot "docs/validation/old"))) "Updater should remove empty nested directories"
  Assert-Contains (Get-Content -Raw -LiteralPath (Join-Path $gitStateAgentsRoot "docs/validation/custom.md")) "user-owned documentation" "Updater must preserve ignored custom remnants"

  Set-Content -Encoding UTF8 -Path (Join-Path $gitStateAgentsRoot "docs/local-ahead.md") -Value "local ahead"
  git -C $gitStateAgentsRoot add docs/local-ahead.md
  git -C $gitStateAgentsRoot commit -m "test: create local-only updater commit" | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Git state fixture should create a clean local-ahead commit"
  $localAheadHash = (git -C $gitStateAgentsRoot rev-parse HEAD).Trim()
  $hostPowerShell = if ($PSVersionTable.PSEdition -eq "Core") { Join-Path $PSHOME "pwsh.exe" } else { Join-Path $PSHOME "powershell.exe" }
  $previousErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try {
    $aheadOutput = & $hostPowerShell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $gitStateAgentsRoot "scripts/update-agents.ps1") -ProjectRoot $gitStateProjectRoot -Mode DryRun -Detailed 2>&1 | Out-String
    $aheadExitCode = $LASTEXITCODE
  }
  finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }
  Assert-True ($aheadExitCode -ne 0) "A local-ahead branch should stop the updater"
  Assert-Contains $aheadOutput "pull-blocked-ahead" "A local-ahead branch should report pull-blocked-ahead"
  Assert-Contains $aheadOutput $localAheadHash "Local-ahead detail should include the local hash"

  Set-Content -Encoding UTF8 -Path (Join-Path $gitStatePublisher "docs/remote-diverged.md") -Value "remote diverged"
  git -C $gitStatePublisher add docs/remote-diverged.md
  git -C $gitStatePublisher commit -m "test: create remote side of divergence" | Out-Null
  git -C $gitStatePublisher push | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "Git state fixture should publish the remote side of a divergence"
  $ErrorActionPreference = "Continue"
  try {
    $divergedOutput = & $hostPowerShell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $gitStateAgentsRoot "scripts/update-agents.ps1") -ProjectRoot $gitStateProjectRoot -Mode DryRun -Detailed 2>&1 | Out-String
    $divergedExitCode = $LASTEXITCODE
  }
  finally {
    $ErrorActionPreference = $previousErrorActionPreference
  }
  Assert-True ($divergedExitCode -ne 0) "A diverged branch should stop the updater"
  Assert-Contains $divergedOutput "pull-blocked-diverged" "A diverged branch should report pull-blocked-diverged"
}
finally {
  foreach ($path in @($gitStateProjectRoot, $gitStateRemote, $gitStatePublisher)) {
    if (Test-Path -LiteralPath $path) {
      Remove-Item -LiteralPath $path -Recurse -Force
    }
  }
}

$legacySparseProjectRoot = Join-Path (Get-AgentsTestTemp) ("agents-legacy-sparse-test-" + [System.Guid]::NewGuid().ToString("N"))
try {
  $legacySparseAgentsRoot = Join-Path $legacySparseProjectRoot ".agents"
  New-Item -ItemType Directory -Force -Path (Join-Path $legacySparseAgentsRoot "scripts/lib") | Out-Null
  git -C $legacySparseAgentsRoot init | Out-Null
  git -C $legacySparseAgentsRoot config user.email "test@example.invalid" | Out-Null
  git -C $legacySparseAgentsRoot config user.name "Test User" | Out-Null
  Copy-Item -LiteralPath $scriptUnderTest -Destination (Join-Path $legacySparseAgentsRoot "scripts/update-agents.ps1")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/refresh-agents-sparse.js") -Destination (Join-Path $legacySparseAgentsRoot "scripts/refresh-agents-sparse.js")
  Copy-Item -LiteralPath $workspaceContextModuleUnderTest -Destination (Join-Path $legacySparseAgentsRoot "scripts/lib/WorkspaceContext.psm1")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/migrate-demand-ownership.js") -Destination (Join-Path $legacySparseAgentsRoot "scripts/migrate-demand-ownership.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/workspace-context.js") -Destination (Join-Path $legacySparseAgentsRoot "scripts/lib/workspace-context.js")
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/sync-documentation-entry.js") -Destination (Join-Path $legacySparseAgentsRoot "scripts/sync-documentation-entry.js")
  foreach ($name in @("project-plugin-profile.js","configuration-file-io.js")) {
    Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/lib/$name") -Destination (Join-Path $legacySparseAgentsRoot "scripts/lib/$name")
  }
  New-Item -ItemType Directory -Force -Path (Join-Path $legacySparseAgentsRoot "vendor") | Out-Null
  Copy-Item -LiteralPath (Join-Path $repoRoot "vendor/jsonc-parser") -Destination (Join-Path $legacySparseAgentsRoot "vendor/jsonc-parser") -Recurse
  git -C $legacySparseAgentsRoot add scripts/lib/project-plugin-profile.js scripts/lib/configuration-file-io.js vendor/jsonc-parser
  git -C $legacySparseAgentsRoot add scripts/update-agents.ps1 scripts/sync-documentation-entry.js scripts/lib/WorkspaceContext.psm1 scripts/refresh-agents-sparse.js scripts/migrate-demand-ownership.js scripts/lib/workspace-context.js
  git -C $legacySparseAgentsRoot commit -m "test: seed legacy sparse checkout" | Out-Null
  git -C $legacySparseAgentsRoot sparse-checkout init --no-cone
  git -C $legacySparseAgentsRoot sparse-checkout set --no-cone "/scripts/*.ps1"
  Assert-True ($LASTEXITCODE -eq 0) "Legacy sparse checkout should accept the runtime script pattern"

  Assert-True (Test-Path -LiteralPath (Join-Path $legacySparseAgentsRoot "scripts/update-agents.ps1") -PathType Leaf) "Legacy sparse checkout should keep update-agents.ps1"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $legacySparseAgentsRoot "scripts/lib/WorkspaceContext.psm1"))) "Legacy sparse checkout should omit WorkspaceContext.psm1 before recovery"
  $legacySparseCheckOutput = & (Join-Path $legacySparseAgentsRoot "scripts/update-agents.ps1") -ProjectRoot $legacySparseProjectRoot -Mode Check -Detailed | Out-String
  Assert-Contains $legacySparseCheckOutput "workspace-context-resolver-missing" "Check should report a legacy sparse runtime gap without mutating the checkout"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $legacySparseAgentsRoot "scripts/lib/WorkspaceContext.psm1"))) "Check should not repair a legacy sparse checkout"
  $legacySparseOutput = & (Join-Path $legacySparseAgentsRoot "scripts/update-agents.ps1") -ProjectRoot $legacySparseProjectRoot -Mode DryRun -NoPull -ResumedAfterSelfUpdate -Detailed | Out-String
  Assert-Contains $legacySparseOutput "workspace-context-resolver-restored" "Self-updated updater should restore runtime modules omitted by a legacy sparse checkout"
  Assert-True (Test-Path -LiteralPath (Join-Path $legacySparseAgentsRoot "scripts/lib/WorkspaceContext.psm1")) "Legacy sparse recovery should materialize WorkspaceContext.psm1"
  Assert-True (Test-Path -LiteralPath (Join-Path $legacySparseAgentsRoot "scripts/sync-documentation-entry.js")) "Sparse recovery must deploy the documentation entry helper"
  Assert-True (Test-Path -LiteralPath (Join-Path $legacySparseAgentsRoot "scripts/migrate-demand-ownership.js")) "Sparse recovery must deploy the demand migration helper"
  Assert-Contains (Get-Content -Raw -LiteralPath (Join-Path $legacySparseAgentsRoot ".git/info/sparse-checkout")) "/scripts/lib/**" "Legacy sparse recovery should persist the current runtime sparse paths"
}
finally {
  if (Test-Path -LiteralPath $legacySparseProjectRoot) {
    Remove-Item -Recurse -Force -LiteralPath $legacySparseProjectRoot
  }
}

$docsEntryProjectRoot = New-TestProject
try {
  $entryFile = Join-Path $docsEntryProjectRoot "AGENTS.md"
  Set-Content -Encoding UTF8 -LiteralPath $entryFile -Value "# Existing Project without docs route"
  $beforeEntry = [System.IO.File]::ReadAllText($entryFile)
  $updater = Join-Path $docsEntryProjectRoot ".agents/scripts/update-agents.ps1"
  $preview = & $updater -ProjectRoot $docsEntryProjectRoot -Mode DryRun -NoPull -Detailed | Out-String
  Assert-Contains $preview "docs-entry-missing" "DryRun should discover a missing documentation entry"
  Assert-True ([System.IO.File]::ReadAllText($entryFile) -eq $beforeEntry) "DryRun must preserve AGENTS"
  $applied = & $updater -ProjectRoot $docsEntryProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $applied "docs-entry-added" "Write should append the documentation entry"
  $afterEntry = [System.IO.File]::ReadAllText($entryFile)
  Assert-True ($afterEntry.StartsWith($beforeEntry)) "Write must preserve existing project prose"
  Assert-Contains $afterEntry ".agents/docs/README.md" "The project must have a reachable docs route"
  $repeated = & $updater -ProjectRoot $docsEntryProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $repeated "docs-entry-ok" "Repeated Write should not duplicate the route"
  Assert-True ([System.IO.File]::ReadAllText($entryFile) -eq $afterEntry) "Repeated Write must not change AGENTS"
}
finally {
  Remove-Item -Recurse -Force -LiteralPath $docsEntryProjectRoot
}

$missingAgentsEntryProjectRoot = New-TestProject
try {
  Remove-Item -LiteralPath (Join-Path $missingAgentsEntryProjectRoot "AGENTS.md")
  $missingAgentsEntryOutput = & (Join-Path $missingAgentsEntryProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $missingAgentsEntryProjectRoot -Mode DryRun -NoPull | Out-String
  Assert-Contains $missingAgentsEntryOutput "agents-entry-missing" "Missing AGENTS.md should be reported for later project context maintenance"
  Assert-True (-not $missingAgentsEntryOutput.Contains("Action required:")) "Missing AGENTS.md should not block .agents update"
}
finally {
  Remove-Item -Recurse -Force -LiteralPath $missingAgentsEntryProjectRoot
}

$sourceRepositoryLikeRoot = New-TestProject
try {
  New-Item -ItemType Directory -Force -Path (Join-Path $sourceRepositoryLikeRoot "scripts") | Out-Null
  Copy-Item -LiteralPath $scriptUnderTest -Destination (Join-Path $sourceRepositoryLikeRoot "scripts/update-agents.ps1")
  New-Item -ItemType Directory -Force -Path (Join-Path $sourceRepositoryLikeRoot ".agents/skills/agent-kit-maintenance") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $sourceRepositoryLikeRoot ".agents/skills/agent-kit-maintenance/SKILL.md") -Value "# Repository-local maintenance skill"

  & (Join-Path $sourceRepositoryLikeRoot "scripts/update-agents.ps1") -ProjectRoot $sourceRepositoryLikeRoot -Mode Write -NoPull | Out-Null
  Assert-True (Test-Path -LiteralPath (Join-Path $sourceRepositoryLikeRoot ".agents/skills/agent-kit-maintenance/SKILL.md")) "source-repository execution should preserve the repository-local maintenance skill"
}
finally {
  Remove-Item -Recurse -Force -LiteralPath $sourceRepositoryLikeRoot
}

$legacyProfileProjectRoot = New-TestProject
try {
  $legacyConfigRoot = Join-Path $legacyProfileProjectRoot ".agents/config"
  New-Item -ItemType Directory -Force -Path $legacyConfigRoot | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $legacyConfigRoot "plugin_profile.md") -Value @(
    "# Plugin Profile",
    "",
    "| plugin | status | initSkill | dependsOn | notes |",
    "|---|---|---|---|---|",
    "| agent-context-kit | enabled | project-context-maintenance | - | default plugin state |",
    "| sample-plugin-legacy | enabled | sample-skill | - | legacy canonical name |"
  )
  $legacySkillRoot = Join-Path $legacyProfileProjectRoot ".agents/skills/removed-legacy-skill"
  New-Item -ItemType Directory -Force -Path $legacySkillRoot | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $legacySkillRoot "SKILL.md") -Value @(
    "---",
    "name: removed-legacy-skill",
    "description: Legacy plugin skill thin-index.",
    "thin-index: true",
    "source: .agents/plugins/sample-plugin-legacy/skills/removed-legacy-skill/SKILL.md",
    "---"
  )

  $legacyDryRunOutput = & (Join-Path $legacyProfileProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $legacyProfileProjectRoot -Mode DryRun -NoPull -Detailed -Plugin sample-plugin-legacy | Out-String
  Assert-Contains $legacyDryRunOutput "plugin-profile-name-migration-planned" "DryRun should plan migration from a manifest legacy name"
  Assert-Contains $legacyDryRunOutput "stale plugin skill thin-index" "DryRun should report stale skill thin-indexes from the legacy plugin path"
  Assert-True (Test-Path -LiteralPath (Join-Path $legacySkillRoot "SKILL.md")) "DryRun must preserve stale legacy skill thin-indexes"

  $legacyWriteOutput = & (Join-Path $legacyProfileProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $legacyProfileProjectRoot -Mode Write -NoPull -Detailed -Plugin sample-plugin-legacy | Out-String
  Assert-Contains $legacyWriteOutput "plugin-profile-name-migrated" "Write should migrate a manifest legacy name"
  Assert-Contains $legacyWriteOutput "stale plugin skill thin-index" "Write should report stale legacy skill cleanup"
  $migratedPluginProfile = Get-ProfileTable (Split-Path -Parent $legacyConfigRoot)
  Assert-Contains $migratedPluginProfile "sample-plugin | enabled" "Legacy enabled status should be preserved under the current plugin name"
  Assert-True (-not $migratedPluginProfile.Contains("| sample-plugin-legacy |")) "Write should remove the legacy plugin profile key"
  Assert-True (-not (Test-Path -LiteralPath $legacySkillRoot)) "Write should remove an empty stale legacy skill directory"
  $legacyAliasProfileUpdate = & (Join-Path $legacyProfileProjectRoot ".agents/scripts/update-plugin-profile.ps1") -ProjectRoot $legacyProfileProjectRoot -Plugin sample-plugin-legacy -Status disabled | Out-String
  Assert-Contains $legacyAliasProfileUpdate "plugin-profile-updated" "Profile updater should accept a manifest legacy name"
  $profileAfterLegacyAliasUpdate = Get-ProfileTable (Split-Path -Parent $legacyConfigRoot)
  Assert-Contains $profileAfterLegacyAliasUpdate "sample-plugin | disabled" "Profile updater should write the current plugin name for a legacy alias"
}
finally {
  if (Test-Path -LiteralPath $legacyProfileProjectRoot) {
    Remove-Item -LiteralPath $legacyProfileProjectRoot -Recurse -Force
  }
}

$overlayCapabilityProject = New-TestProject
$overlayProject = $null
$overlayDocsSibling = Join-Path (Get-AgentsTestTemp) ("agents-overlay-docs-sibling-" + [guid]::NewGuid().ToString("N"))
try {
  $overlayCapabilityVendorExe = Join-Path $overlayCapabilityProject ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $overlayCapabilityVendorExe) | Out-Null
  [System.IO.File]::WriteAllBytes($overlayCapabilityVendorExe, [byte[]](1, 2, 3))
  $overlayProject = New-OverlayTestProject -CapabilityProjectRoot $overlayCapabilityProject
  Set-Content -Encoding UTF8 -Path (Join-Path $overlayProject.WorkspaceRoot ".mcp.json") -Value @'
{
  "mcpServers": {
    "iris-agentic-dev": {
      "command": "D:/tools/iris-agentic-dev.exe",
      "args": ["mcp"],
      "env": {
        "IRIS_NAMESPACE": "OVERLAY"
      }
    }
  }
}
'@
  Set-Content -Encoding UTF8 -Path (Join-Path $overlayProject.ContextRoot "config/project-env.json") -Value @'
{
  "mcp": {
    "serverName": "iris-agentic-dev",
    "serverPath": "D:/tools/iris-agentic-dev.exe",
    "namespace": "OVERLAY",
    "password": "overlay-secret"
  },
  "preserved": {
    "source": "overlay-project"
  }
}
'@
  $ruleBefore = [System.IO.File]::ReadAllText((Join-Path $overlayProject.ContextRoot "rules/project.md"), [System.Text.Encoding]::UTF8)
  $memoryBefore = [System.IO.File]::ReadAllText((Join-Path $overlayProject.ContextRoot "memory/project-memory.md"), [System.Text.Encoding]::UTF8)
  $capabilityStatusBefore = (git -C $overlayProject.CapabilityRoot status --short | Out-String)
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $overlayProject.ContextRoot ".git"))) "Overlay ContextRoot must start without .git"
  $overlayIrisMcpAdapter = Join-Path $overlayProject.ContextRoot "scripts/iris-mcp.js"
  Assert-True (Test-Path -LiteralPath $overlayIrisMcpAdapter -PathType Leaf) "Overlay initializer should generate the iris-mcp.js runtime adapter"
  $overlayIrisMcpAdapterContent = [System.IO.File]::ReadAllText($overlayIrisMcpAdapter, [System.Text.Encoding]::UTF8)
  Assert-Contains $overlayIrisMcpAdapterContent "capability.json" "Overlay iris-mcp.js adapter should resolve CapabilityRoot from the manifest"
  Assert-True (-not $overlayIrisMcpAdapterContent.Contains($overlayProject.CapabilityRoot)) "Overlay iris-mcp.js adapter must not embed an absolute CapabilityRoot"
  $overlayIrisMcpHelp = (& node $overlayIrisMcpAdapter --help 2>&1 | Out-String)
  Assert-True ($LASTEXITCODE -eq 0) "Overlay iris-mcp.js adapter should preserve the canonical helper exit code"
  Assert-Contains $overlayIrisMcpHelp "Usage:" "Overlay iris-mcp.js adapter should forward arguments to the canonical helper"

  $overlayWriteOutput = & (Join-Path $overlayProject.ContextRoot "scripts/update-agents.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -Mode Write -Detailed | Out-String
  Assert-Contains $overlayWriteOutput "capability-pull-skipped-overlay" "Overlay Write should skip capability fetch and pull"
  Assert-Contains $overlayWriteOutput "docs-layout-setup-required" "Overlay Write must request explicit first docs setup"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $overlayProject.WorkspaceRoot "docs"))) "Overlay update must not silently initialize docs"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $overlayProject.ContextRoot "config/documentation-layout.json"))) "Overlay update must not create docs ownership configuration"
  Assert-Contains $overlayWriteOutput "mcp-vendor-command-applied" "Overlay Write should prefer the bundled MCP executable through the vendor Junction"
  Assert-True (-not $overlayWriteOutput.Contains("agents-git-missing")) "Overlay ContextRoot should not require .git"
  Assert-Contains $overlayWriteOutput (Split-Path -Leaf $overlayCapabilityProject) "Overlay plugin discovery should report the CapabilityRoot source path"
  Assert-True (Test-Path -LiteralPath (Join-Path $overlayProject.ContextRoot "config/sample_profile.md") -PathType Leaf) "Overlay config should be written to ContextRoot"
  Assert-True (Test-Path -LiteralPath (Join-Path $overlayProject.ContextRoot "skills/sample-skill/SKILL.md") -PathType Leaf) "Overlay plugin thin-index should be written to ContextRoot"
  Assert-True (Test-Path -LiteralPath (Join-Path $overlayProject.ContextRoot "skills/i18n-agent/SKILL.md") -PathType Leaf) "Overlay agent thin-index should be written to ContextRoot"
  Assert-True (Test-Path -LiteralPath (Join-Path $overlayProject.ContextRoot "skills/coordinator-agent/SKILL.md") -PathType Leaf) "Overlay coordinator-agent thin-index should be written to ContextRoot"
  Assert-True (Test-Path -LiteralPath (Join-Path $overlayProject.ContextRoot "skills/iris-change-agent/SKILL.md") -PathType Leaf) "Overlay iris-change-agent thin-index should be written to ContextRoot"
  Assert-True (Test-Path -LiteralPath (Join-Path $overlayProject.ContextRoot "scripts/agent-orchestrator.js") -PathType Leaf) "Overlay should generate the agent orchestrator runtime adapter"
  $overlayOrchestratorHelp = (& node (Join-Path $overlayProject.ContextRoot "scripts/agent-orchestrator.js") help 2>&1 | Out-String)
  Assert-True ($LASTEXITCODE -eq 0) "Overlay agent orchestrator adapter should preserve the canonical helper exit code: $overlayOrchestratorHelp"
  Assert-Contains $overlayOrchestratorHelp "Commands:" "Overlay agent orchestrator adapter should forward to the canonical runtime"
  $overlayPluginThinIndex = [System.IO.File]::ReadAllText((Join-Path $overlayProject.ContextRoot "skills/sample-skill/SKILL.md"), [System.Text.Encoding]::UTF8)
  Assert-Contains $overlayPluginThinIndex "source: .agents/plugins/sample-plugin/skills/sample-skill/SKILL.md" "Overlay plugin thin-index should keep a logical capability source"
  Assert-True (-not $overlayPluginThinIndex.Contains($overlayProject.CapabilityRoot)) "Overlay plugin thin-index must not embed an absolute CapabilityRoot"
  $overlayVendorThinIndex = [System.IO.File]::ReadAllText((Join-Path $overlayProject.ContextRoot "skills/vendor-test-skill/SKILL.md"), [System.Text.Encoding]::UTF8)
  Assert-Contains $overlayVendorThinIndex "source: .agents/vendor/test-vendor/skills/vendor-test-skill/SKILL.md" "Overlay vendor thin-index should keep a logical capability source"
  Assert-True (-not $overlayVendorThinIndex.Contains($overlayProject.CapabilityRoot)) "Overlay vendor thin-index must not embed an absolute CapabilityRoot"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $overlayProject.ContextRoot ".git"))) "Overlay update must not create ContextRoot .git"
  Assert-True ([System.IO.File]::ReadAllText((Join-Path $overlayProject.ContextRoot "rules/project.md"), [System.Text.Encoding]::UTF8) -eq $ruleBefore) "Overlay update must preserve project rule"
  Assert-True ([System.IO.File]::ReadAllText((Join-Path $overlayProject.ContextRoot "memory/project-memory.md"), [System.Text.Encoding]::UTF8) -eq $memoryBefore) "Overlay update must preserve project memory"
  $overlayMcpConfig = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $overlayProject.WorkspaceRoot ".mcp.json") | ConvertFrom-Json
  Assert-True ($overlayMcpConfig.mcpServers.'iris-agentic-dev'.command -eq ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe") "Overlay MCP command should use the workspace-relative vendor path"
  Assert-True ($overlayMcpConfig.mcpServers.'iris-agentic-dev'.env.IRIS_NAMESPACE -eq "OVERLAY") "Overlay MCP convergence must preserve connection fields"
  $overlayProjectEnv = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $overlayProject.ContextRoot "config/project-env.json") | ConvertFrom-Json
  Assert-True ($overlayProjectEnv.mcp.serverPath -eq ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe") "Overlay project-env MCP path should use the workspace-relative vendor path"
  Assert-True ($overlayProjectEnv.mcp.namespace -eq "OVERLAY") "Overlay project-env convergence must preserve the namespace"
  Assert-True ($overlayProjectEnv.mcp.password -eq "overlay-secret") "Overlay project-env convergence must preserve connection credentials"
  Assert-True ($overlayProjectEnv.preserved.source -eq "overlay-project") "Overlay project-env convergence must preserve unrelated configuration"
  Assert-True ((git -C $overlayProject.CapabilityRoot status --short | Out-String) -eq $capabilityStatusBefore) "Overlay update must not change capability Git status"

  # A configured Overlay owns its local docs only; nearby workspaces remain unrelated.
  Enable-TestProjectDocsLayout -Root $overlayProject.WorkspaceRoot -CapabilityRoot $overlayProject.CapabilityRoot
  Assert-TestDocsDescriptionRefresh -Root $overlayProject.WorkspaceRoot -Updater (Join-Path $overlayProject.ContextRoot "scripts/update-agents.ps1")
  $overlayDocsOwner = Join-Path $overlayProject.ContextRoot "config/project.jsonc"
  $overlayDocsOwnerHash = (Get-FileHash -LiteralPath $overlayDocsOwner -Algorithm SHA256).Hash
  $overlayMissingDocs = Get-TestEmptyDocsDirectory -Root $overlayProject.WorkspaceRoot
  Remove-Item -LiteralPath $overlayMissingDocs -Force
  $overlayAgentIndex = Join-Path $overlayProject.ContextRoot 'skills/coordinator-agent/SKILL.md'
  $overlayCurrentAgentIndex = [IO.File]::ReadAllText($overlayAgentIndex)
  $overlayOldAgentIndex = $overlayCurrentAgentIndex.Replace('.agents/config/project.jsonc', '.agents/config/plugin_profile.md')
  [IO.File]::WriteAllText($overlayAgentIndex, $overlayOldAgentIndex, [Text.UTF8Encoding]::new($false))
  New-Item -ItemType Directory -Force -Path (Join-Path $overlayDocsSibling ".agents/config"), (Join-Path $overlayDocsSibling "docs") | Out-Null
  [IO.File]::WriteAllText((Join-Path $overlayDocsSibling ".agents/config/documentation-layout.json"), "unrelated-invalid-config", [Text.UTF8Encoding]::new($false))
  [IO.File]::WriteAllText((Join-Path $overlayDocsSibling "docs/keep.md"), "unrelated sibling knowledge", [Text.UTF8Encoding]::new($false))
  $overlayDocsPreview = & (Join-Path $overlayProject.ContextRoot "scripts/update-agents.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -Mode DryRun -NoPull -Detailed | Out-String
  Assert-Contains $overlayDocsPreview "docs-layout-directories-missing" "Overlay DryRun should report the current workspace's missing docs directories"
  Assert-True (-not (Test-Path -LiteralPath $overlayMissingDocs)) "Overlay DryRun must not restore docs directories"
  Assert-AgentThinIndexStatus $overlayDocsPreview 'thin-index-stale' 'coordinator-agent'
  Assert-True ([IO.File]::ReadAllText($overlayAgentIndex) -ceq $overlayOldAgentIndex) 'Overlay DryRun must preserve the local agent index'
  $overlayDocsWrite = & (Join-Path $overlayProject.ContextRoot "scripts/update-agents.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $overlayDocsWrite "docs-layout-updated" "Configured Overlay Write should restore declared empty docs directories"
  Assert-AgentThinIndexStatus $overlayDocsWrite 'updated' 'coordinator-agent'
  Assert-True ([IO.File]::ReadAllText($overlayAgentIndex) -ceq $overlayCurrentAgentIndex) 'Overlay Write must refresh the agent index in ContextRoot'
  Assert-True (Test-Path -LiteralPath $overlayMissingDocs -PathType Container) "Overlay docs restoration must target the current workspace"
  Assert-True ((Get-FileHash -LiteralPath $overlayDocsOwner -Algorithm SHA256).Hash -eq $overlayDocsOwnerHash) "Ordinary Overlay update must preserve local docs ownership configuration"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $overlayCapabilityProject "docs"))) "Overlay docs restoration must not initialize the capability owner's knowledge base"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $overlayProject.CapabilityRoot "config/documentation-layout.json"))) "Overlay docs ownership must remain in ContextRoot"
  Assert-True ((git -C $overlayProject.CapabilityRoot status --short | Out-String) -eq $capabilityStatusBefore) "Overlay docs updates must preserve shared capability Git state"
  Assert-True ([IO.File]::ReadAllText((Join-Path $overlayDocsSibling ".agents/config/documentation-layout.json")) -eq "unrelated-invalid-config") "Overlay docs updates must preserve sibling configuration"
  Assert-True (@(Get-ChildItem -LiteralPath (Join-Path $overlayDocsSibling "docs") -Force).Count -eq 1) "Overlay docs updates must not populate sibling docs"
  Assert-True (-not $overlayDocsWrite.Contains((Split-Path -Leaf $overlayDocsSibling))) "Overlay docs updates must not report unrelated sibling workspaces"

  & (Join-Path $overlayProject.CapabilityRoot "scripts/update-plugin-profile.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -ContextRoot $overlayProject.ContextRoot -CapabilityRoot $overlayProject.CapabilityRoot -Plugin sample-plugin -Status disabled | Out-Null
  $disabledOverlayOutput = & (Join-Path $overlayProject.ContextRoot "scripts/update-agents.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -Mode DryRun -NoPull -Detailed -Plugin sample-plugin | Out-String
  Assert-Contains $disabledOverlayOutput "plugin-explicit-selection-disabled" "Explicit selection must not silently enable a disabled plugin"
  & (Join-Path $overlayProject.CapabilityRoot "scripts/update-plugin-profile.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -ContextRoot $overlayProject.ContextRoot -CapabilityRoot $overlayProject.CapabilityRoot -Plugin sample-plugin -Status enabled | Out-Null

  & (Join-Path $overlayProject.CapabilityRoot "scripts/generate-plugin-thin-index.ps1") -PluginPath (Join-Path $overlayProject.CapabilityRoot "plugins/sample-plugin") -ProjectRoot $overlayProject.WorkspaceRoot -ContextRoot $overlayProject.ContextRoot -CapabilityRoot $overlayProject.CapabilityRoot -Mode DryRun | Out-Null
  & (Join-Path $overlayProject.CapabilityRoot "scripts/generate-agent-thin-index.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -ContextRoot $overlayProject.ContextRoot -CapabilityRoot $overlayProject.CapabilityRoot -Mode DryRun | Out-Null
  & (Join-Path $overlayProject.CapabilityRoot "scripts/generate-vendor-thin-index.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -ContextRoot $overlayProject.ContextRoot -CapabilityRoot $overlayProject.CapabilityRoot -Skill vendor-test-skill -Mode DryRun | Out-Null
  $explicitDependencyOutput = & (Join-Path $overlayProject.CapabilityRoot "scripts/resolve-plugin-skill-dependencies.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -ContextRoot $overlayProject.ContextRoot -CapabilityRoot $overlayProject.CapabilityRoot -Plugin sample-plugin -OutputFormat Json | Out-String
  Assert-Contains $explicitDependencyOutput "test.vendor.required" "Explicit roots should resolve dependencies from CapabilityRoot"
  & (Join-Path $overlayProject.CapabilityRoot "scripts/sync-claudecode-skills.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -ContextRoot $overlayProject.ContextRoot -CapabilityRoot $overlayProject.CapabilityRoot -Mode DryRun | Out-Null
  & (Join-Path $overlayProject.CapabilityRoot "scripts/sync-vendor-skills.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -ContextRoot $overlayProject.ContextRoot -CapabilityRoot $overlayProject.CapabilityRoot -Skill vendor-test-skill -Runtime ClaudeCode -Mode DryRun | Out-Null

  $overlayNoPullOutput = & (Join-Path $overlayProject.ContextRoot "scripts/update-agents.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -Mode DryRun -NoPull -Detailed | Out-String
  Assert-Contains $overlayNoPullOutput "capability-pull-skipped-overlay" "Overlay NoPull should remain explicitly idempotent"
  Assert-True (-not $overlayNoPullOutput.Contains("agents-git-missing")) "Overlay NoPull should not validate ContextRoot as a Git repo"

  # The same shared capability also supports a workspace-owned source Git.
  $physicalCode = Join-Path $overlayProject.WorkspaceRoot "code"
  New-Item -ItemType Directory -Path $physicalCode | Out-Null
  & git -C $physicalCode init -q
  if ($LASTEXITCODE -ne 0) { throw "Cannot initialize physical source Git fixture" }
  [IO.File]::WriteAllText((Join-Path $physicalCode "sample.cls"), "source must survive update")
  $physicalManifestPath = Join-Path $overlayProject.ContextRoot "capability.json"
  $physicalManifest = Get-Content -LiteralPath $physicalManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $physicalManifest.sourceRoots = @([pscustomobject]@{ name = "backend"; path = "code"; target = "code"; gitRoot = "code" })
  [IO.File]::WriteAllText($physicalManifestPath, ($physicalManifest | ConvertTo-Json -Depth 10), [Text.UTF8Encoding]::new($false))
  $physicalBefore = (& git -C $physicalCode status --porcelain=v1) -join "`n"
  $physicalConfigBefore = [IO.File]::ReadAllText((Join-Path $overlayProject.ContextRoot "rules/project.md"))
  $physicalDry = & (Join-Path $overlayProject.ContextRoot "scripts/update-agents.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -Mode DryRun -NoPull -Detailed | Out-String
  Assert-Contains $physicalDry "source-directory-ok" "Overlay DryRun should validate physical source"
  Assert-True (-not $physicalDry.Contains("workspace-overlay-blocked")) "physical source should not block Overlay update"
  $physicalWrite = & (Join-Path $overlayProject.ContextRoot "scripts/update-agents.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $physicalWrite "source-directory-ok" "Overlay Write should preserve physical source"
  Assert-True (([IO.File]::ReadAllText((Join-Path $physicalCode "sample.cls"))) -eq "source must survive update") "physical source bytes must survive update"
  Assert-True (((& git -C $physicalCode status --porcelain=v1) -join "`n") -eq $physicalBefore) "source Git status must survive update"
  Assert-True (([IO.File]::ReadAllText((Join-Path $overlayProject.ContextRoot "rules/project.md"))) -eq $physicalConfigBefore) "local project rules must survive update"

  Remove-Item -LiteralPath (Join-Path $overlayProject.CapabilityRoot ".git") -Recurse -Force
  $missingCapabilityGitOutput = & (Join-Path $overlayProject.ContextRoot "scripts/update-agents.ps1") -ProjectRoot $overlayProject.WorkspaceRoot -Mode Check -NoPull -Detailed | Out-String
  Assert-Contains $missingCapabilityGitOutput "capability-git-missing" "Overlay should reject CapabilityRoot without .git"
  Assert-True (-not $missingCapabilityGitOutput.Contains("agents-git-missing")) "Capability Git errors must not be reported against ContextRoot"
}
finally {
  if ($null -ne $overlayProject) {
    foreach ($path in @($overlayProject.WorkspaceRoot, $overlayProject.SourceTarget, $overlayProject.GitRoot, $overlayDocsSibling)) {
      if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Recurse -Force }
    }
  }
  if (Test-Path -LiteralPath $overlayCapabilityProject) {
    Remove-Item -LiteralPath $overlayCapabilityProject -Recurse -Force
  }
}

$projectRoot = New-TestProject
try {
  New-Item -ItemType Directory -Force -Path (Join-Path $projectRoot ".agents/config") | Out-Null
  $projectVendorExe = Join-Path $projectRoot ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $projectVendorExe) | Out-Null
  [System.IO.File]::WriteAllBytes($projectVendorExe, [byte[]](1, 2, 3))
  Set-Content -Encoding UTF8 -Path (Join-Path $projectRoot ".mcp.json") -Value @'
{
  "mcpServers": {
    "iris-agentic-dev": {
      "command": "D:/tools/iris-agentic-dev.exe",
      "args": ["mcp"],
      "env": {
        "IRIS_NAMESPACE": "TEST"
      }
    }
  }
}
'@
  New-Item -ItemType Directory -Force -Path (Join-Path $projectRoot ".agents/skills/agent-kit-maintenance") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/skills/agent-kit-maintenance/SKILL.md") -Value "# Maintenance-only Skill"
  Set-Content -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/config/sample_profile.md") -Value @(
    "# Sample Profile",
    "",
    "## Basic",
    "",
    "- projectName: real-project",
    "- preservedField: manual-value",
    "- oldField: legacy-value"
  )

  $summaryOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode DryRun -NoPull | Out-String
  Assert-Contains $summaryOutput "Agent kit update summary" "Default output should be summarized"
  Assert-Contains $summaryOutput "docs-layout-setup-required" "An ordinary DryRun must report optional docs setup"
  Assert-Contains $summaryOutput "Project documentation:" "The default summary must show actionable documentation notes"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot "docs"))) "An ordinary DryRun must not create a project knowledge base"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/config/documentation-layout.json"))) "An ordinary DryRun must not opt a project into docs governance"
  Assert-Contains $summaryOutput "Available plugins:" "Default output should list available plugins"
  Assert-Contains $summaryOutput "sample-plugin" "Default output should report sample plugin as available"
  Assert-Contains $summaryOutput "agent-context-kit" "Default output should process the default context plugin"
  Assert-Contains $summaryOutput "git-hooks-not-enabled" "Default output should report available but disabled git hooks"
  Assert-Contains $summaryOutput "mcp-vendor-command-planned" "DryRun update should plan bundled MCP command convergence"
  Assert-True (-not $summaryOutput.Contains("vendor-skill-synced")) "Default update must not sync vendor skills to user runtime directories"
  Assert-Contains $summaryOutput "Optional entrypoint notes:" "Default output should report optional entrypoint notes"
  Assert-True ([string]::IsNullOrWhiteSpace((git -C $projectRoot config --local --get core.hooksPath))) "Update must not set core.hooksPath automatically"
  Assert-True (-not $summaryOutput.Contains("Action required:")) "Missing or non-symlink optional entrypoints should not require action"
  Assert-True (-not $summaryOutput.Contains("sample_profile.md")) "Available plugins must not have templates merged by default"
  Assert-True (-not $summaryOutput.Contains("sample_rule.md")) "Available plugins must not generate thin-index by default"

  $unenabledPluginOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode DryRun -NoPull -Detailed -Plugin sample-plugin | Out-String
  Assert-Contains $unenabledPluginOutput "plugin-init-required" "Explicit available plugin should require init instead of being processed"
  Assert-True (-not $unenabledPluginOutput.Contains("config-missing-key")) "Explicit available plugin must not merge config before enablement"
  Assert-True (-not $unenabledPluginOutput.Contains("sample_rule.md")) "Explicit available plugin must not generate thin-index before enablement"

  $detailedDefaultOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode DryRun -NoPull -Detailed | Out-String
  Assert-Contains $detailedDefaultOutput "runtime-adapter-skipped" "Detailed output should report that runtime adapters are opt-in"

  $enableSampleOutput = & (Join-Path $projectRoot ".agents/scripts/update-plugin-profile.ps1") -ProjectRoot $projectRoot -Plugin sample-plugin -Status enabled | Out-String
  Assert-Contains $enableSampleOutput "plugin-profile-updated" "Profile updater should report updated status"
  $pluginProfileAfterEnable = Get-ProfileTable (Join-Path $projectRoot ".agents")
  Assert-Contains $pluginProfileAfterEnable "sample-plugin" "Profile updater should write selected plugin"
  Assert-Contains $pluginProfileAfterEnable "enabled" "Profile updater should mark selected plugin enabled"

  $dryRunOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode DryRun -NoPull -Detailed -Plugin sample-plugin | Out-String
  Assert-Contains $dryRunOutput "config-missing-key" "DryRun should report missing config keys"
  Assert-Contains $dryRunOutput "config-deprecated-candidate" "DryRun should report deprecated config candidates"
  Assert-Contains $dryRunOutput "config-migration-unchanged" "DryRun should invoke plugin config migration"
  Assert-Contains $dryRunOutput "sample migration received DryRun" "DryRun should pass DryRun to plugin config migration"

  $beforeWrite = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/config/sample_profile.md")
  Assert-Contains $beforeWrite "projectName: real-project" "DryRun must not overwrite existing config values"
  Assert-True (-not $beforeWrite.Contains("newField: template-default")) "DryRun must not append missing config keys"
  Assert-True (-not $dryRunOutput.Contains("removedPlaceholder")) "DryRun must not request removed TODO fields"
  Assert-True (-not $dryRunOutput.Contains("mixedPlaceholder")) "DryRun must not request mixed TODO placeholders"
  Assert-True (-not $dryRunOutput.Contains("emptyPlaceholder")) "DryRun must not request empty optional fields"
  Assert-True (-not $dryRunOutput.Contains("requiredPlaceholder")) "Required runtime settings belong to owner validation"

  $writeOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode Write -NoPull -Detailed -Plugin sample-plugin | Out-String
  Assert-Contains $writeOutput "config-merged-key" "Write should merge missing config keys"
  Assert-Contains $writeOutput "docs-layout-setup-required" "An ordinary Write must request explicit first docs setup"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot "docs"))) "An ordinary Write must not initialize docs"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/config/documentation-layout.json"))) "An ordinary Write must not create docs ownership configuration"
  Assert-Contains $writeOutput "config-migration-applied" "Write should apply plugin config migration"
  Assert-Contains $writeOutput "sample migration received Write" "Write should pass Write to plugin config migration"
  Assert-Contains $writeOutput "git-hooks-not-enabled" "Write should report hooks are available but not enabled"
  Assert-Contains $writeOutput "agent-thin-index" "Write should include agent thin-index phase"
  Assert-Contains $writeOutput "vendor-thin-index" "Write should include vendor thin-index phase"
  Assert-Contains $writeOutput "runtime-adapter-skipped" "Write should keep runtime adapters opt-in"
  Assert-Contains $writeOutput "skill-dependency-required" "Write should report required vendor capability"
  Assert-Contains $writeOutput "skill-dependency-optional" "Write should report optional vendor capability"
  Assert-Contains $writeOutput "mcp-vendor-command-applied" "Write update should apply bundled MCP command convergence"
  Assert-Contains $writeOutput "maintenance-only-skill-removed" "Write should report removal of deployed maintenance-only skill"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/skills/agent-kit-maintenance"))) "Write should remove deployed maintenance-only skill"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/config/project.jsonc")) "Write should create plugin profile"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/skills/i18n-agent/SKILL.md")) "Write should generate i18n-agent skill thin-index"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/skills/coordinator-agent/SKILL.md")) "Write should generate coordinator-agent skill thin-index"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/skills/iris-change-agent/SKILL.md")) "Write should generate iris-change-agent skill thin-index"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/scripts/agent-orchestrator.js")) "Write should retain the deployed agent orchestrator"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/skills/vendor-test-skill/SKILL.md")) "Write should generate vendor skill thin-index"
  $updatedMcpConfig = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".mcp.json") | ConvertFrom-Json
  Assert-True ($updatedMcpConfig.mcpServers.'iris-agentic-dev'.command -eq ".agents/vendor/iris-agentic-dev/windows-x64/iris-agentic-dev.exe") "Update Write should prefer the bundled MCP executable"
  Assert-True ($updatedMcpConfig.mcpServers.'iris-agentic-dev'.env.IRIS_NAMESPACE -eq "TEST") "Update Write must preserve MCP connection fields"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/skills/root-vendor/SKILL.md"))) "Write should not generate optional vendor skill thin-index"

  $profileBeforeCheck = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/config/sample_profile.md")
  $thinIndexBeforeCheck = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/skills/sample-skill/SKILL.md")
  $checkOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode Check -NoPull -Detailed -Plugin sample-plugin | Out-String
  Assert-Contains $checkOutput "config-migration-unchanged" "Check should accept an unchanged plugin config migration"
  Assert-Contains $checkOutput "sample migration received DryRun" "Check should pass DryRun to plugin config migration"
  Assert-Contains $checkOutput "checked migration received Check" "Check should invoke explicitly supported migration validation"
  Assert-True (-not $checkOutput.Contains("config-migration-failed")) "Check should not report config-migration-failed for a DryRun-only migration"
  Assert-True ((Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/config/sample_profile.md")) -eq $profileBeforeCheck) "Check must not modify plugin profile files"
  Assert-True ((Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/skills/sample-skill/SKILL.md")) -eq $thinIndexBeforeCheck) "Check must not modify generated thin-index files"
  $migrationFixturePath = Join-Path $projectRoot ".agents/plugins/sample-plugin/scripts/migrate-sample.ps1"
  $migrationFixtureBytes = [IO.File]::ReadAllBytes($migrationFixturePath)
  try {
    foreach ($failureBody in @('exit 9', 'Write-Output "invalid-json"', 'Write-Output ''{"status":"config-migration-conflict","target":"test","reason":"fixture conflict"}''')) {
      [IO.File]::WriteAllText($migrationFixturePath, $failureBody)
      $ErrorActionPreference = "Continue"
      $migrationFailure = & powershell -NoProfile -ExecutionPolicy Bypass -File $scriptUnderTest -ProjectRoot $projectRoot -Mode Check -NoPull -Detailed -Plugin sample-plugin 2>&1 | Out-String
      $ErrorActionPreference = "Stop"
      Assert-True ($LASTEXITCODE -ne 0) "Required migration failures must fail the updater process"
      Assert-Contains $migrationFailure "Required plugin configuration migration incomplete" "Migration failure should explain retained progress"
      Assert-True ((Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/config/sample_profile.md")) -eq $profileBeforeCheck) "Failed Check must preserve configuration"
    }
  }
  finally {
    $ErrorActionPreference = "Stop"
    [IO.File]::WriteAllBytes($migrationFixturePath, $migrationFixtureBytes)
  }
  $migrationRecovered = & powershell -NoProfile -ExecutionPolicy Bypass -File $scriptUnderTest -ProjectRoot $projectRoot -Mode Check -NoPull -Detailed -Plugin sample-plugin 2>&1 | Out-String
  Assert-True ($LASTEXITCODE -eq 0) "Correcting the migration should allow an ordinary retry"
  Assert-AgentThinIndexRefresh -ProjectRoot $projectRoot
  $nativeWrite = & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -RuntimeAdapter Codex -Agent -Detailed | Out-String
  Assert-Contains $nativeWrite "runtime-agent-ready" "Codex native adaptation should succeed"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".codex/agents/i18n-agent.toml")) "Codex native Agent should be generated"
  $nativeCheck = & $scriptUnderTest -ProjectRoot $projectRoot -Mode Check -NoPull -Detailed | Out-String
  Assert-Contains $nativeCheck "runtime-agent-ready" "ordinary updates should inspect managed native Agents"
  $runtimeDry = & $scriptUnderTest -ProjectRoot $projectRoot -Mode DryRun -NoPull -RuntimeAdapter CodeBuddy -Detailed | Out-String
  Assert-Contains $runtimeDry "runtime-adapter-planned" "Runtime DryRun should plan a link"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot ".codebuddy"))) "Runtime DryRun must not create a directory"
  $runtimeWrite = & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -RuntimeAdapter CodeBuddy -Detailed | Out-String
  Assert-Contains $runtimeWrite "runtime-adapter-linked" "Runtime Write should create a link"
  $runtimeCheck = & $scriptUnderTest -ProjectRoot $projectRoot -Mode Check -RuntimeAdapter CodeBuddy -Detailed | Out-String
  Assert-Contains $runtimeCheck "runtime-adapter-unchanged" "Runtime Check should verify the existing link"
  $runtimeConflict = $false
  try { & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -RuntimeAdapter ClaudeCode -Detailed | Out-Null }
  catch { $runtimeConflict = $_.Exception.Message.Contains("Runtime skill adaptation incomplete") }
  Assert-True $runtimeConflict "Runtime Write must fail on a pre-existing Claude skill directory"
  Assert-True ((Get-Content -Raw (Join-Path $projectRoot ".claude/skills/vendor-test-skill/SKILL.md")).Contains("Existing user skill")) "Runtime conflict must preserve custom skills"
  $agentSkillThinIndex = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/skills/i18n-agent/SKILL.md")
  Assert-Contains $agentSkillThinIndex ".agents/agents/i18n-agent/AGENT.md" "Agent thin-index should point to canonical AGENT.md"
  Assert-Contains $agentSkillThinIndex "YAML metadata" "Agent thin-index should route to embedded metadata"
  Assert-Contains $agentSkillThinIndex ".agents/workflows/i18n-change.workflow.md" "Agent thin-index should point to default workflow"
  Assert-True (-not $agentSkillThinIndex.Contains(".codex/agents")) "Agent thin-index must not generate tool adapter content"
  $coordinatorThinIndex = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/skills/coordinator-agent/SKILL.md")
  Assert-Contains $coordinatorThinIndex ".agents/workflows/standard-change.workflow.md" "Coordinator thin-index should point to standard-change"
  $irisChangeThinIndex = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/skills/iris-change-agent/SKILL.md")
  Assert-Contains $irisChangeThinIndex ".agents/workflows/iris-change.workflow.md" "IRIS change thin-index should point to iris-change"
  $profileAfterWrite = Get-ProfileTable (Join-Path $projectRoot ".agents")
  Assert-Contains $profileAfterWrite "agent-context-kit | enabled" "Default context plugin should be enabled"
  Assert-Contains $profileAfterWrite "sample-plugin | enabled" "Write must preserve enabled plugin state"
  Assert-True (-not $profileAfterWrite.Contains("initialized")) "Stable plugin profile must not write initialized"
  Assert-True (-not $profileAfterWrite.Contains("indexed")) "Stable plugin profile must not write indexed"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/sample_rule.md")) "Write should generate rule thin-index before stale cleanup is tested"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/legacy_rule.md")) "Write should generate legacy rule thin-index without source frontmatter"
  $sampleRuleThinIndex = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/rules/sample_rule.md")
  Assert-Contains $sampleRuleThinIndex "task-affinity: [sample, rule, propagation]" "Rule thin-index should propagate task-affinity frontmatter"
  Assert-Contains $sampleRuleThinIndex "thin-index: true" "Rule thin-index should declare thin-index frontmatter"
  Assert-Contains $sampleRuleThinIndex "source: .agents/plugins/sample-plugin/rules/sample_rule.md" "Rule thin-index should declare source frontmatter"
  Assert-Contains $sampleRuleThinIndex "description: Use when testing rule frontmatter propagation." "Rule thin-index should propagate description frontmatter"
  $legacyRuleThinIndex = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/rules/legacy_rule.md")
  Assert-True (-not $legacyRuleThinIndex.StartsWith("---")) "Legacy rule thin-index should keep existing non-frontmatter shape"
  Assert-Contains $legacyRuleThinIndex ".agents/plugins/sample-plugin/rules/legacy_rule.md" "Legacy rule thin-index should still point to its source"
  $sampleSkillThinIndex = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/skills/sample-skill/SKILL.md")
  Assert-True (-not $sampleSkillThinIndex.Contains("task-affinity")) "Skill thin-index should not gain rule task-affinity metadata"
  Assert-Contains $sampleSkillThinIndex "description: Use when testing real skill description propagation." "Skill thin-index should propagate source skill description"
  Assert-Contains $sampleSkillThinIndex "thin-index: true" "Skill thin-index should declare thin-index frontmatter"
  Assert-Contains $sampleSkillThinIndex "source: .agents/plugins/sample-plugin/skills/sample-skill/SKILL.md" "Skill thin-index should declare source frontmatter"
  # Simulate an already deployed pure init entry, then upgrade its owner policy.
  # Existing discovery metadata must converge without Force, including Check failure.
  $refreshSource = Join-Path $projectRoot '.agents/plugins/sample-plugin/skills/sample-skill/SKILL.md'
  $refreshTarget = Join-Path $projectRoot '.agents/skills/sample-skill/SKILL.md'
  $sourceBeforeRefresh = [IO.File]::ReadAllText($refreshSource)
  [IO.File]::WriteAllText($refreshSource, $sourceBeforeRefresh.Replace('Use when testing real skill description propagation.', 'Updated discovery description.'), [Text.UTF8Encoding]::new($false))
  $beforeRefresh = [IO.File]::ReadAllText($refreshTarget)
  $refreshDry = & $scriptUnderTest -ProjectRoot $projectRoot -Mode DryRun -NoPull -Detailed -Plugin sample-plugin | Out-String
  Assert-Contains $refreshDry 'thin-index-stale' 'DryRun must detect stale metadata'
  $checkFailed = $false
  try { & $scriptUnderTest -ProjectRoot $projectRoot -Mode Check -NoPull -Detailed -Plugin sample-plugin | Out-Null } catch { $checkFailed = $true }
  Assert-True $checkFailed 'Check must fail for stale metadata'
  Assert-True ([IO.File]::ReadAllText($refreshTarget) -ceq $beforeRefresh) 'Read-only modes must preserve target bytes'
  $refreshWrite = & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -Detailed -Plugin sample-plugin | Out-String
  Assert-Contains $refreshWrite 'updated' 'Ordinary Write must refresh existing indexes'
  Assert-Contains ([IO.File]::ReadAllText($refreshTarget)) 'Updated discovery description.' 'Updated description must reach discovery layer'
  $writeTime = (Get-Item -LiteralPath $refreshTarget).LastWriteTimeUtc
  & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -Plugin sample-plugin | Out-Null
  Assert-True ((Get-Item -LiteralPath $refreshTarget).LastWriteTimeUtc -eq $writeTime) 'Repeated Write must not rewrite unchanged targets'
  & $scriptUnderTest -ProjectRoot $projectRoot -Mode Check -NoPull -Plugin sample-plugin | Out-Null
  $currentIndex = [IO.File]::ReadAllText($refreshTarget)
  foreach ($customIndex in @($currentIndex + "`nCustom instructions", $currentIndex.Replace('source: .agents/plugins/sample-plugin/', 'source: .agents/plugins/other-plugin/'), $currentIndex.Replace('thin-index: true', "thin-index: true`ncustom: preserve"))) {
    [IO.File]::WriteAllText($refreshTarget, $customIndex, [Text.UTF8Encoding]::new($false))
    $conflictFailed = $false
    try { & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -ForceThinIndex -Plugin sample-plugin | Out-Null } catch { $conflictFailed = $true }
    Assert-True $conflictFailed 'Custom or mismatched targets must block even with Force'
    Assert-True ([IO.File]::ReadAllText($refreshTarget) -ceq $customIndex) 'Conflicts must preserve custom bytes'
  }
  [IO.File]::WriteAllText($refreshTarget, $currentIndex, [Text.UTF8Encoding]::new($false))

  $initName = "sample-plugin-init"
  $initSource = Join-Path $projectRoot ".agents/plugins/sample-plugin/skills/$initName/SKILL.md"
  $initTarget = Join-Path $projectRoot ".agents/skills/$initName/SKILL.md"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $initSource) | Out-Null
  Set-Content -Encoding UTF8 -LiteralPath $initSource -Value "# Init source retained"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $initTarget) | Out-Null
  $oldInit = "---" + [Environment]::NewLine + "thin-index: true" + [Environment]::NewLine + "source: .agents/plugins/sample-plugin/skills/$initName/SKILL.md" + [Environment]::NewLine + "---"
  Set-Content -Encoding UTF8 -LiteralPath $initTarget -Value $oldInit
  $initBefore = Get-Content -Raw -Encoding UTF8 -LiteralPath $initTarget
  $ownerManifestPath = Join-Path $projectRoot ".agents/plugins/sample-plugin/.agents-plugin/plugin.json"
  $ownerManifest = Get-Content -Raw -Encoding UTF8 -LiteralPath $ownerManifestPath | ConvertFrom-Json
  $ownerManifest | Add-Member -NotePropertyName thinIndex -NotePropertyValue ([pscustomobject]@{ excludeSkills = @($initName) })
  $ownerManifest | ConvertTo-Json -Depth 20 | Set-Content -Encoding UTF8 -LiteralPath $ownerManifestPath
  foreach ($previewMode in @("Check", "DryRun")) {
    $initPreview = & $scriptUnderTest -ProjectRoot $projectRoot -Mode $previewMode -NoPull -Detailed -Plugin sample-plugin | Out-String
    Assert-Contains $initPreview "excluded managed plugin skill thin-index" "Updater preview should identify deployed pure init cleanup"
    Assert-True ((Get-Content -Raw -Encoding UTF8 -LiteralPath $initTarget) -eq $initBefore) "Updater preview must preserve old init bytes"
  }
  $keepFile = Join-Path (Split-Path -Parent $initTarget) "user-notes.txt"
  Set-Content -Encoding UTF8 -LiteralPath $keepFile -Value "Keep user notes"
  $initWrite = & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -Detailed -Plugin sample-plugin | Out-String
  Assert-Contains $initWrite "excluded managed plugin skill thin-index" "Updater Write should remove deployed pure init"
  Assert-True (-not (Test-Path -LiteralPath $initTarget)) "Updater must delete the old managed init entry"
  Assert-True (Test-Path -LiteralPath $keepFile) "Updater must preserve other files in the skill directory"
  Assert-True (Test-Path -LiteralPath $initSource) "Updater must retain canonical init source"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/skills/sample-skill/SKILL.md")) "Daily initSkill must remain discoverable"
  & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -Detailed -Plugin sample-plugin | Out-Null
  Assert-True (-not (Test-Path -LiteralPath $initTarget)) "Repeat updater must not recreate excluded init"
  Remove-Item -LiteralPath $keepFile
  $initDirectory = Split-Path -Parent $initTarget
  foreach ($previewMode in @("Check", "DryRun")) {
    $emptyPreview = & $scriptUnderTest -ProjectRoot $projectRoot -Mode $previewMode -NoPull -Detailed -Plugin sample-plugin | Out-String
    Assert-Contains $emptyPreview "excluded empty plugin skill directory" "Updater preview should identify historical empty init directories"
    Assert-True (Test-Path -LiteralPath $initDirectory) "Updater preview must retain the empty directory"
  }
  & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -Detailed -Plugin sample-plugin | Out-Null
  Assert-True (-not (Test-Path -LiteralPath $initDirectory)) "Updater must remove historical empty init directories"
  New-Item -ItemType Directory -Path $initDirectory | Out-Null
  Set-Content -Encoding UTF8 -LiteralPath $initTarget -Value "# User custom init"
  $customInit = Get-Content -Raw -Encoding UTF8 -LiteralPath $initTarget
  & $scriptUnderTest -ProjectRoot $projectRoot -Mode Write -NoPull -Detailed -Plugin sample-plugin | Out-Null
  Assert-True ((Get-Content -Raw -Encoding UTF8 -LiteralPath $initTarget) -eq $customInit) "Updater must preserve custom init files"

  $vendorSkillThinIndex = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/skills/vendor-test-skill/SKILL.md")
  Assert-Contains $vendorSkillThinIndex "description: Use when testing vendor thin-index generation." "Vendor thin-index should propagate source skill description"
  Assert-Contains $vendorSkillThinIndex "thin-index: true" "Vendor thin-index should declare thin-index frontmatter"
  Assert-Contains $vendorSkillThinIndex "source: .agents/vendor/test-vendor/skills/vendor-test-skill/SKILL.md" "Vendor thin-index should point to vendor source"
  $claudeSkillSyncDryRun = & (Join-Path $projectRoot ".agents/scripts/sync-claudecode-skills.ps1") -AgentsRoot (Join-Path $projectRoot ".agents") -ProjectRoot $projectRoot -Mode DryRun | Out-String
  Assert-Contains $claudeSkillSyncDryRun "skipped" "Claude Code skill sync should skip project skills already provided by dedup sources"
  Assert-Contains $claudeSkillSyncDryRun "generated" "Claude Code skill sync should report skills that need project-level sync"
  $vendorSyncWithoutSelection = & (Join-Path $projectRoot ".agents/scripts/sync-vendor-skills.ps1") -AgentsRoot (Join-Path $projectRoot ".agents") -ProjectRoot $projectRoot -Mode Write 2>&1 | Out-String
  Assert-Contains $vendorSyncWithoutSelection "vendor-skill-selection-required" "Vendor runtime Write should reject missing skill selection"
  $vendorSyncReuse = & (Join-Path $projectRoot ".agents/scripts/sync-vendor-skills.ps1") -AgentsRoot (Join-Path $projectRoot ".agents") -ProjectRoot $projectRoot -Skill @("vendor-test-skill") -Runtime ClaudeCode -Mode DryRun | Out-String
  Assert-Contains $vendorSyncReuse "vendor-skill-reused" "Explicit runtime sync should reuse an existing canonical user skill"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot "CODEBUDDY.md"))) "Write must not create missing optional entrypoints"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot "CLAUDE.md.bak"))) "Write must not backup or replace existing optional entrypoints"
  Assert-True ([string]::IsNullOrWhiteSpace((git -C $projectRoot config --local --get core.hooksPath))) "Write must not enable git hooks automatically"

  $installHookOutput = & (Join-Path $projectRoot ".agents/scripts/install-git-hooks.ps1") -ProjectRoot $projectRoot | Out-String
  Assert-Contains $installHookOutput "git-hooks-enabled" "install-git-hooks should report enabled hooks"
  Assert-Contains (git -C $projectRoot config --get core.hooksPath) ".agents/hooks" "install-git-hooks should set core.hooksPath to .agents/hooks"
  $hooksEnabledOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode DryRun -NoPull -Detailed | Out-String
  Assert-Contains $hooksEnabledOutput "git-hooks-enabled" "Update should report enabled git hooks after explicit install"
  $claudeContent = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot "CLAUDE.md")
  Assert-Contains $claudeContent "Existing Claude Entry" "Write must preserve existing optional entrypoint content"

  $afterWrite = Get-Content -Raw -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/config/sample_profile.md")
  Assert-Contains $afterWrite "projectName: real-project" "Write must preserve existing config values"
  Assert-Contains $afterWrite "preservedField: manual-value" "Write must preserve manually maintained values"
  Assert-Contains $afterWrite "oldField: legacy-value" "Write must not delete deprecated candidate fields"
  Assert-Contains $afterWrite "newField: template-default" "Write should append meaningful missing config defaults"
  foreach ($placeholder in @("removedPlaceholder", "mixedPlaceholder", "emptyPlaceholder", "requiredPlaceholder")) {
    Assert-True (-not $afterWrite.Contains($placeholder)) "Write must not recreate removed template placeholders"
  }

  $retainedRulePath = Join-Path $projectRoot ".agents/rules/sample_rule.md"
  $retainedRuleBefore = [IO.File]::ReadAllText($retainedRulePath, [Text.Encoding]::UTF8)
  Remove-Item -LiteralPath (Join-Path $projectRoot ".agents/plugins/sample-plugin/rules/sample_rule.md")
  git -C (Join-Path $projectRoot ".agents") add -A -- plugins/sample-plugin/rules/sample_rule.md | Out-Null
  git -C (Join-Path $projectRoot ".agents") commit -qm "test: upstream removes rule" | Out-Null
  $staleOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode Write -NoPull -Detailed -Plugin sample-plugin | Out-String
  Assert-True (Test-Path -LiteralPath $retainedRulePath -PathType Leaf) "Source absence alone must not remove a plugin thin-index"
  Assert-True ([IO.File]::ReadAllText($retainedRulePath, [Text.Encoding]::UTF8) -ceq $retainedRuleBefore) "An unidentified retired rule must remain unchanged"

  Remove-Item -LiteralPath (Join-Path $projectRoot ".agents/vendor/test-vendor/skills/vendor-test-skill/SKILL.md")
  git -C (Join-Path $projectRoot ".agents") add -A -- vendor/test-vendor/skills/vendor-test-skill/SKILL.md | Out-Null
  git -C (Join-Path $projectRoot ".agents") commit -qm "test: upstream removes vendor skill" | Out-Null
  $staleVendorOutput = & (Join-Path $projectRoot ".agents/scripts/generate-vendor-thin-index.ps1") -AgentsRoot ".agents" -ProjectRoot $projectRoot -Skill @("root-vendor") -CleanupLegacyVendorSkills -Mode Write | Out-String
  Assert-Contains $staleVendorOutput "removed" "Write should remove stale vendor thin-index files"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/skills/vendor-test-skill/SKILL.md"))) "Stale vendor thin-index should be removed"

  $codingPluginRoot = Join-Path $projectRoot ".agents/plugins/coding-iris-plugin"
  $agentContextPluginRoot = Join-Path $projectRoot ".agents/plugins/agent-context-kit"
  New-Item -ItemType Directory -Force -Path $agentContextPluginRoot | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $codingPluginRoot ".agents-plugin") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $codingPluginRoot "rules") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $codingPluginRoot ".agents-plugin/plugin.json") -Value @(
    "{",
    '  "name": "coding-iris-plugin",',
    '  "version": "0.1.0",',
    '  "displayName": "IRIS Coding Plugin",',
    '  "rules": "rules/",',
    '  "initSkill": "coding-iris-init"',
    "}"
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $codingPluginRoot "rules/sftp_server.md") -Value "# sftp_server"
  Set-Content -Encoding UTF8 -Path (Join-Path $codingPluginRoot "rules/iris_agentic_dev.md") -Value "# iris_agentic_dev"
  Set-Content -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/rules/sftp-server.md") -Value @(
    "# Thin Index: sftp-server",
    "",
    "This file is a thin-index.",
    "",
    '- ``.agents/plugins/coding-iris-plugin/rules/sftp-server.md``'
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/rules/iris-agentic-dev.md") -Value @(
    "# Thin Index: iris-agentic-dev",
    "",
    "This file is a thin-index.",
    "",
    "source: .agents/plugins/coding-iris-plugin/rules/iris-agentic-dev.md"
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/rules/project_custom.md") -Value @(
    "# Project Custom",
    "",
    "This is a project rule and mentions thin-index as plain prose only."
  )
  $allPluginCleanupDryRun = & (Join-Path $projectRoot ".agents/scripts/generate-plugin-thin-index.ps1") -PluginPath ".agents/plugins/agent-context-kit" -ProjectRoot $projectRoot -Mode DryRun | Out-String
  Assert-True (-not $allPluginCleanupDryRun.Contains("sftp-server.md")) "Single-owner preview must not inspect another owner legacy rule"
  Assert-True (-not $allPluginCleanupDryRun.Contains("iris-agentic-dev.md")) "Single-owner preview must not infer another owner retirement from missing sources"
  $legacyCodingDryRun = & (Join-Path $projectRoot ".agents/scripts/generate-plugin-thin-index.ps1") -PluginPath ".agents/plugins/coding-iris-plugin" -ProjectRoot $projectRoot -Mode DryRun | Out-String
  Assert-True (-not $legacyCodingDryRun.Contains("sftp-server.md")) "A missing same-owner source is not proof of retirement"
  Assert-True (-not $legacyCodingDryRun.Contains("iris-agentic-dev.md")) "Same-owner legacy spelling remains until an explicit migration identifies it"
  Assert-Contains $legacyCodingDryRun "sftp_server.md" "DryRun should generate current sftp_server thin-index"
  Assert-Contains $legacyCodingDryRun "iris_agentic_dev.md" "DryRun should generate current iris_agentic_dev thin-index"
  $legacyCodingWrite = & (Join-Path $projectRoot ".agents/scripts/generate-plugin-thin-index.ps1") -PluginPath ".agents/plugins/coding-iris-plugin" -ProjectRoot $projectRoot -Mode Write | Out-String
  Assert-True (-not $legacyCodingWrite.Contains("stale plugin rule thin-index")) "Write must not infer rule deletion from source absence"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/sftp-server.md")) "Legacy sftp-server thin-index must be preserved without explicit retirement"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/iris-agentic-dev.md")) "Legacy iris-agentic-dev thin-index must be preserved without explicit retirement"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/project_custom.md")) "Project custom rules must not be removed"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/sftp_server.md")) "Current sftp_server thin-index should be generated"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/iris_agentic_dev.md")) "Current iris_agentic_dev thin-index should be generated"

  $i18nPluginRoot = Join-Path $projectRoot ".agents/plugins/i18n-iris-plugin"
  New-Item -ItemType Directory -Force -Path (Join-Path $i18nPluginRoot ".agents-plugin") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $i18nPluginRoot "rules") | Out-Null
  New-Item -ItemType Directory -Force -Path (Join-Path $i18nPluginRoot "scripts") | Out-Null
  Set-Content -Encoding UTF8 -Path (Join-Path $i18nPluginRoot ".agents-plugin/plugin.json") -Value @(
    "{",
    '  "name": "i18n-iris-plugin",',
    '  "version": "0.1.0",',
    '  "displayName": "IRIS I18N Plugin",',
    '  "rules": "rules/",',
    '  "scripts": "scripts/",',
    '  "initSkill": "i18n-project-init",',
    '  "dependencies": ["coding-iris-plugin"]',
    "}"
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $i18nPluginRoot "scripts/generate-plugin-thin-index.ps1") -Value @(
    "param(",
    '    [string]$PluginPath = ".agents/plugins/i18n-iris-plugin",',
    '    [string]$ProjectRoot = ".",',
    '    [ValidateSet("DryRun", "Write")]',
    '    [string]$Mode = "DryRun",',
    '    [string[]]$ExcludeSkill = @(),',
    '    [string[]]$ExcludeRule = @(),',
    '    [switch]$Force',
    ")",
    "",
    '$ErrorActionPreference = "Stop"',
    '$canonicalScript = Join-Path $PSScriptRoot "..\..\..\scripts\generate-plugin-thin-index.ps1"',
    '& $canonicalScript -PluginPath $PluginPath -ProjectRoot $ProjectRoot -Mode $Mode -ExcludeSkill $ExcludeSkill -ExcludeRule $ExcludeRule -Force:$Force'
  )
  Set-Content -Encoding UTF8 -Path (Join-Path $i18nPluginRoot "rules/i18n_hisui_widget_index.md") -Value "# i18n_hisui_widget_index"
  $i18nInitRequiredOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode DryRun -NoPull -Detailed -Plugin i18n-iris-plugin | Out-String
  Assert-Contains $i18nInitRequiredOutput "plugin-init-required" "Explicit available i18n plugin should require init before dependency checks"

  & (Join-Path $projectRoot ".agents/scripts/update-plugin-profile.ps1") -ProjectRoot $projectRoot -Plugin i18n-iris-plugin -Status enabled | Out-Null
  $i18nBlockedOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode DryRun -NoPull -Detailed -Plugin i18n-iris-plugin | Out-String
  Assert-Contains $i18nBlockedOutput "plugin-dependency-missing" "i18n plugin should be blocked until coding dependency is enabled"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/i18n_hisui_widget_index.md"))) "Blocked i18n plugin must not generate thin-index"

  & (Join-Path $projectRoot ".agents/scripts/update-plugin-profile.ps1") -ProjectRoot $projectRoot -Plugin coding-iris-plugin -Status enabled | Out-Null
  $i18nEnabledOutput = & (Join-Path $projectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $projectRoot -Mode DryRun -NoPull -Detailed -Plugin i18n-iris-plugin | Out-String
  Assert-Contains $i18nEnabledOutput "generated" "Enabled i18n plugin should be allowed to generate thin-index"

  Set-Content -Encoding UTF8 -Path (Join-Path $projectRoot ".agents/rules/i18n-hisui-widget-index.md") -Value @(
    "# Thin Index: i18n-hisui-widget-index",
    "",
    "This file is a thin-index.",
    "",
    '- `.agents/plugins/i18n-iris-plugin/rules/i18n-hisui-widget-index.md`'
  )
  $allPluginCleanupWrite = & (Join-Path $projectRoot ".agents/scripts/generate-plugin-thin-index.ps1") -PluginPath ".agents/plugins/agent-context-kit" -ProjectRoot $projectRoot -Mode Write | Out-String
  Assert-True (-not $allPluginCleanupWrite.Contains("i18n-hisui-widget-index.md")) "Write must stay within the selected owner"
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/i18n-hisui-widget-index.md")) "Another owner legacy thin-index must remain untouched"
  $legacyI18nWrite = & (Join-Path $projectRoot ".agents/scripts/generate-plugin-thin-index.ps1") -PluginPath ".agents/plugins/i18n-iris-plugin" -ProjectRoot $projectRoot -Mode Write | Out-String
  Assert-True (Test-Path -LiteralPath (Join-Path $projectRoot ".agents/rules/i18n_hisui_widget_index.md")) "Current i18n_hisui_widget_index thin-index should be generated"
}
finally {
  if (Test-Path -LiteralPath $projectRoot) {
    Remove-Item -LiteralPath $projectRoot -Recurse -Force
  }
}


# Exercise the real docs CLI through the ordinary updater, entirely in a synthetic project.
$docsProjectRoot = New-TestProject
try {
  $docsUpdater = Join-Path $docsProjectRoot ".agents/scripts/update-agents.ps1"
  $docsCapabilityRoot = Join-Path $docsProjectRoot ".agents"
  $unconfiguredDocsWrite = & $docsUpdater -ProjectRoot $docsProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $unconfiguredDocsWrite "docs-layout-setup-required" "Ordinary Write must leave first docs setup explicitly authorized"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $docsProjectRoot "docs"))) "No-setup ordinary Write must not initialize docs"
  Enable-TestProjectDocsLayout -Root $docsProjectRoot -CapabilityRoot $docsCapabilityRoot
  Assert-TestDocsDescriptionRefresh -Root $docsProjectRoot -Updater $docsUpdater
  $docsOwnerPath = Join-Path $docsProjectRoot ".agents/config/project.jsonc"
  $docsOwnerHash = (Get-FileHash -LiteralPath $docsOwnerPath -Algorithm SHA256).Hash
  $docsLegacyPath = Join-Path $docsProjectRoot "docs/project-custom-legacy/topic.md"
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $docsLegacyPath) | Out-Null
  [IO.File]::WriteAllText($docsLegacyPath, "project-specific existing knowledge", [Text.UTF8Encoding]::new($false))
  $docsMissingDirectory = Get-TestEmptyDocsDirectory -Root $docsProjectRoot
  Remove-Item -LiteralPath $docsMissingDirectory -Force
  foreach ($readOnlyMode in @("Check", "DryRun")) {
    $docsReadOnly = & $docsUpdater -ProjectRoot $docsProjectRoot -Mode $readOnlyMode -NoPull -Detailed | Out-String
    Assert-Contains $docsReadOnly "docs-layout-directories-missing" ("Configured " + $readOnlyMode + " should report missing docs directories")
    Assert-True (-not (Test-Path -LiteralPath $docsMissingDirectory)) ("Docs " + $readOnlyMode + " must not create directories")
    Assert-True ((Get-FileHash -LiteralPath $docsOwnerPath -Algorithm SHA256).Hash -eq $docsOwnerHash) ("Docs " + $readOnlyMode + " must not rewrite ownership")
  }
  $docsRestored = & $docsUpdater -ProjectRoot $docsProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $docsRestored "docs-layout-updated" "Configured Write should restore only declared missing directories"
  Assert-True (Test-Path -LiteralPath $docsMissingDirectory -PathType Container) "Configured Write must materialize the declared directory"
  Assert-True ([IO.File]::ReadAllText($docsLegacyPath) -eq "project-specific existing knowledge") "Ordinary update must preserve unclassified project knowledge in place"
  Assert-True ((Get-FileHash -LiteralPath $docsOwnerPath -Algorithm SHA256).Hash -eq $docsOwnerHash) "Ordinary Write must preserve docs ownership configuration"

  # A file occupying a declared directory is a review note, never an overwrite.
  $docsMissingDirectory = Get-TestEmptyDocsDirectory -Root $docsProjectRoot
  Remove-Item -LiteralPath $docsMissingDirectory -Force
  [IO.File]::WriteAllText($docsMissingDirectory, "user-owned obstruction", [Text.UTF8Encoding]::new($false))
  $docsConflict = & $docsUpdater -ProjectRoot $docsProjectRoot -Mode Write -NoPull | Out-String
  Assert-Contains $docsConflict "docs-layout-review-required" "Directory anomalies must be reported without blocking ordinary updates"
  Assert-Contains $docsConflict "Agent kit update summary" "A docs anomaly must still produce the completed updater summary"
  Assert-True ([IO.File]::ReadAllText($docsMissingDirectory) -eq "user-owned obstruction") "A docs directory anomaly must preserve the existing object"
  Remove-Item -LiteralPath $docsMissingDirectory -Force

  # Older or broken optional runtimes must not make an otherwise valid update fail.
  $optionalDocsScript = Join-Path $docsCapabilityRoot "scripts/project-docs.js"
  [IO.File]::WriteAllText($optionalDocsScript, "process.stdout.write('invalid JSON'); process.exitCode = 2;", [Text.UTF8Encoding]::new($false))
  git -C $docsCapabilityRoot add -- scripts/project-docs.js | Out-Null
  git -C $docsCapabilityRoot commit -qm "test: optional docs runtime reports malformed output" | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "The malformed-runtime fixture commit should succeed"
  $docsChildHost = (Get-Process -Id $PID).Path
  $docsMalformed = & $docsChildHost -NoProfile -ExecutionPolicy Bypass -File $docsUpdater -ProjectRoot $docsProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-True ($LASTEXITCODE -eq 0) "An optional docs runtime failure must not fail the framework update"
  Assert-Contains $docsMalformed "docs-layout-review-required" "Malformed optional docs output must request review"
  git -C $docsCapabilityRoot rm -- scripts/project-docs.js | Out-Null
  git -C $docsCapabilityRoot commit -qm "test: capability version without optional docs runtime" | Out-Null
  Assert-True ($LASTEXITCODE -eq 0) "The old-capability fixture commit should succeed"
  $docsUnavailable = & $docsChildHost -NoProfile -ExecutionPolicy Bypass -File $docsUpdater -ProjectRoot $docsProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-True ($LASTEXITCODE -eq 0) "An older capability missing docs runtime must remain updateable"
  Assert-Contains $docsUnavailable "docs-layout-skipped" "Older capability versions should report a clear docs skip"
  Assert-True ([IO.File]::ReadAllText($docsLegacyPath) -eq "project-specific existing knowledge") "Optional runtime failures must preserve project docs"
}
finally {
  if (Test-Path -LiteralPath $docsProjectRoot) { Remove-Item -LiteralPath $docsProjectRoot -Recurse -Force }
}

# Real owner skills must retain their descriptions through the canonical generator.
$discoveryRoot = Join-Path (Get-AgentsTestTemp) ('iris-discovery-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $discoveryRoot | Out-Null
try {
  & (Join-Path $repoRoot 'scripts/generate-plugin-thin-index.ps1') -PluginPath (Join-Path $repoRoot 'plugins/i18n-iris-plugin') -ProjectRoot $discoveryRoot -ContextRoot (Join-Path $discoveryRoot '.agents') -CapabilityRoot $repoRoot -Mode Write | Out-Null
  foreach ($name in @('i18n-bdp-trans-seed', 'i18n-csp-trans-sync', 'i18n-page-trans-seed', 'i18n-xml-print-template-sync')) {
    $source = [IO.File]::ReadAllText((Join-Path $repoRoot ('plugins/i18n-iris-plugin/skills/' + $name + '/SKILL.md')), [Text.Encoding]::UTF8)
    Assert-True ($source.StartsWith('---')) ('Frontmatter must start on the first line: ' + $name)
    $description = [regex]::Match($source, '(?m)^description:.*').Value.TrimEnd()
    $generated = [IO.File]::ReadAllText((Join-Path $discoveryRoot ('.agents/skills/' + $name + '/SKILL.md')), [Text.Encoding]::UTF8)
    Assert-True (-not [string]::IsNullOrWhiteSpace($description)) ('Source description is required: ' + $name)
    Assert-Contains $generated $description ('Thin index must preserve real description: ' + $name)
  }
} finally { Remove-Item -LiteralPath $discoveryRoot -Recurse -Force }

# Invoke a child host to assert exit codes without terminating this test suite.
$invalidRoot = Join-Path (Get-AgentsTestTemp) ('agents-no-git-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path (Join-Path $invalidRoot '.agents') -Force | Out-Null
try {
  $testHost = (Get-Process -Id $PID).Path
  foreach ($case in @(@('Check', '-NoPull'), @('DryRun'), @('Write'), @('Write', '-NoPull'))) {
    $arguments = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $scriptUnderTest, '-ProjectRoot', $invalidRoot, '-Mode', $case[0], '-Detailed') + @($case | Select-Object -Skip 1)
    $output = & $testHost @arguments | Out-String
    Assert-True ($LASTEXITCODE -eq 1) 'Missing .agents Git must fail with exit code 1'
    Assert-Contains $output 'agents-git-missing' 'Missing .agents Git must be reported'
    Assert-True (-not (Test-Path -LiteralPath (Join-Path $invalidRoot '.agents/.git'))) 'Write must not create a fake .git directory'
    Assert-True (@(Get-ChildItem -LiteralPath (Join-Path $invalidRoot '.agents') -Force).Count -eq 0) 'Preflight failure must prevent later generation'
  }
} finally { Remove-Item -LiteralPath $invalidRoot -Recurse -Force }

# Exercise the real IRIS migration through the ordinary enabled-plugin pipeline.
$autoConfigProjectRoot = New-TestProject
try {
  $autoPluginRoot = Join-Path $autoConfigProjectRoot ".agents/plugins/sample-plugin"
  $autoToolsRoot = Join-Path $autoPluginRoot "scripts/iris-tools"
  New-Item -ItemType Directory -Force -Path $autoToolsRoot | Out-Null
  foreach ($name in @("development-config.js", "source-sync-core.js", "project-env.js")) {
    Copy-Item -LiteralPath (Join-Path $repoRoot ("plugins/coding-iris-plugin/scripts/iris-tools/" + $name)) -Destination (Join-Path $autoToolsRoot $name)
  }
  Copy-Item -LiteralPath (Join-Path $repoRoot "plugins/coding-iris-plugin/scripts/migrate-development-config.ps1") -Destination (Join-Path $autoPluginRoot "scripts/migrate-development-config.ps1")
  Copy-Item -LiteralPath (Join-Path $repoRoot "plugins/coding-iris-plugin/templates/iris-remote-policy.template.jsonc") -Destination (Join-Path $autoPluginRoot "templates/iris-remote-policy.template.jsonc")
  $autoManifestPath = Join-Path $autoPluginRoot ".agents-plugin/plugin.json"
  $autoManifest = Get-Content -LiteralPath $autoManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $autoManifest.configMigrations = @([PSCustomObject]@{ id = "iris-development-config-v1"; script = "scripts/migrate-development-config.ps1" })
  $autoManifest | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath $autoManifestPath -Encoding UTF8
  $autoConfigRoot = Join-Path $autoConfigProjectRoot ".agents/config"
  New-Item -ItemType Directory -Force -Path $autoConfigRoot | Out-Null
  Set-Content -LiteralPath (Join-Path $autoConfigRoot "project_context_profile.md") -Encoding UTF8 -Value "- contextMode: intent-first-on-demand-export"
  [System.IO.File]::WriteAllText((Join-Path $autoConfigRoot "iris_project_profile.md"), "- 默认需求交付类型：project`n", (New-Object System.Text.UTF8Encoding($false)))
  # The fixture's business Git also owns the nested capability directory.
  Add-Content -LiteralPath (Join-Path $autoConfigProjectRoot ".git/info/exclude") -Encoding UTF8 -Value "/.agents/"
  $autoDevelopment = Join-Path $autoConfigRoot "project.jsonc"
  $autoLegacyDevelopment = Join-Path $autoConfigRoot "iris-development.json"
  $autoContextRoot = Join-Path $autoConfigProjectRoot ".agents"
  $autoDevelopmentReader = Join-Path $autoContextRoot "scripts/lib/iris-development-settings.js"
  $policyIO = Join-Path $autoContextRoot "scripts/lib/configuration-file-io.js"
  Copy-Item -LiteralPath (Join-Path $repoRoot "scripts/configure-agents.js") -Destination (Join-Path $autoContextRoot "scripts/configure-agents.js")
  function Read-AutoPolicy {
    $result = & node -e 'const io=require(process.argv[1]); const value=io.parse(io.readText(process.argv[2])).irisRemotePolicy; console.log(JSON.stringify(value??null));' $policyIO $autoDevelopment
    if ($LASTEXITCODE -ne 0) { throw "Cannot read project remote policy" }
    return ($result | ConvertFrom-Json)
  }
  function Read-AutoDevelopment {
    $declaration = & node -e "const state=require(process.argv[1]).inspect(process.argv[2]);process.stdout.write(JSON.stringify(state.value))" $autoDevelopmentReader $autoContextRoot
    if ($LASTEXITCODE -ne 0) { throw "Cannot read project development declaration" }
    return ($declaration | ConvertFrom-Json)
  }
  $autoPolicy = Join-Path $autoConfigRoot "iris-remote-policy.json"
  foreach ($state in @("available", "disabled")) {
    & (Join-Path $autoConfigProjectRoot ".agents/scripts/update-plugin-profile.ps1") -ProjectRoot $autoConfigProjectRoot -Plugin sample-plugin -Status $state | Out-Null
    $inactiveOutput = & (Join-Path $autoConfigProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $autoConfigProjectRoot -Mode Write -NoPull -Detailed | Out-String
    Assert-True ($null -eq (Read-AutoDevelopment)) "Inactive plugins must not create development configuration"
    Assert-True (-not (Test-Path -LiteralPath $autoPolicy)) "Inactive plugins must not create remote policies"
  }
  & (Join-Path $autoConfigProjectRoot ".agents/scripts/update-plugin-profile.ps1") -ProjectRoot $autoConfigProjectRoot -Plugin sample-plugin -Status enabled | Out-Null
  $beforeAutoPreview = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($autoDevelopment))
  foreach ($readMode in @("DryRun", "Check")) {
    $autoPreview = & (Join-Path $autoConfigProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $autoConfigProjectRoot -Mode $readMode -NoPull -Detailed | Out-String
    Assert-Contains $autoPreview "config-migration-planned" "Read-only update modes must report missing private configuration"
    Assert-True ($beforeAutoPreview -eq [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($autoDevelopment))) "Read-only updates must preserve project.jsonc bytes"
    Assert-True (-not (Test-Path -LiteralPath $autoLegacyDevelopment)) "Read-only updates must not create a legacy declaration"
  }
  $autoWritten = & (Join-Path $autoConfigProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $autoConfigProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $autoWritten "iris-development-config-v1" "Ordinary updates must execute the registered development migration"
  Assert-Contains $autoWritten "config-migration-applied" "Write must automatically create missing private configuration"
  $developmentDeclaration = Read-AutoDevelopment
  Assert-True ($null -ne $developmentDeclaration) "Ordinary enabled-plugin update must create the development declaration in project.jsonc"
  Assert-True (-not (Test-Path -LiteralPath $autoLegacyDevelopment)) "Ordinary updates must not regenerate the legacy declaration"
  Assert-True ($null -ne (Read-AutoPolicy)) "Ordinary enabled-plugin update must create the minimal remote policy in project.jsonc"
  Assert-True (-not ((Read-AutoPolicy).PSObject.Properties.Name -contains "qualification")) "Fresh configuration must not manufacture license registration"
  Assert-True (-not (Test-Path -LiteralPath $autoPolicy)) "Fresh configuration must not create a legacy policy"
  Assert-True (-not ($developmentDeclaration.PSObject.Properties.Name -contains "developmentMode")) "Automatic completion must preserve legacy implicit mode bindings"
  Assert-True (-not (Test-Path -LiteralPath (Join-Path $autoConfigProjectRoot ".agents/work/source-sync"))) "Updating configuration must not manufacture a source baseline"
  $autoDevelopmentBefore = [System.IO.File]::ReadAllBytes($autoDevelopment)
  $autoRepeated = & (Join-Path $autoConfigProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $autoConfigProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-True ([Convert]::ToBase64String($autoDevelopmentBefore) -eq [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($autoDevelopment))) "Repeated updates must preserve existing development bytes"
  # Exercise the existing updater against multiple already deployed settings.
  & node -e "const fs=require('node:fs'),io=require(process.argv[1]),file=process.argv[2];fs.writeFileSync(file,io.edit(io.readText(file),[{path:['irisRemotePolicy'],value:undefined}]));" $policyIO $autoDevelopment
  if ($LASTEXITCODE -ne 0) { throw "Cannot seed legacy policy fixture" }
  $oldPolicy = [ordered]@{ schema = "iris-remote-policy/v1"; enabled = $false; poolKey = "fixture"; coordinationRoot = (Join-Path $autoConfigProjectRoot "coordination"); admissionMode = "managed-single-session"; maxConcurrent = 1; qualification = @{ status = "pending"; channels = @{ mcp = @{ processExitVerified = $false } } }; custom = "retain" }
  $oldPolicy | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath $autoPolicy -Encoding UTF8
  $legacyBytes = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($autoPolicy))
  $autoLegacyBackend = Join-Path $autoConfigRoot "iris-session-backend.json"
  $oldBackend = @{ schema = "iris-session-backend/v1"; serverName = "iris-agentic-dev"; command = "iris-agentic-dev"; args = @("mcp") }
  $oldBackend | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $autoLegacyBackend -Encoding UTF8
  foreach ($readMode in @("DryRun", "Check")) {
    $previewCleanup = & (Join-Path $autoConfigProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $autoConfigProjectRoot -Mode $readMode -NoPull -Detailed | Out-String
    Assert-Contains $previewCleanup "Remove obsolete configuration" "Read-only updates must preview obsolete field cleanup"
    Assert-True ([regex]::Matches($previewCleanup, '(?m)^status[ \t]*:[ \t]*project-config-planned[ \t]*\r?$').Count -eq 2) "Read-only updates must report each pending configuration separately"
    Assert-True ($legacyBytes -eq [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($autoPolicy))) "Preview must not rewrite a deployed policy"
  }
  $cleanupOutput = & (Join-Path $autoConfigProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $autoConfigProjectRoot -Mode Write -NoPull -Detailed | Out-String
  Assert-Contains $cleanupOutput "Remove obsolete configuration" "Normal Write updates must clean existing obsolete fields"
  Assert-True ([regex]::Matches($cleanupOutput, '(?m)^status[ \t]*:[ \t]*project-config-applied[ \t]*\r?$').Count -eq 2) "Write must report each migrated configuration separately"
  Assert-True (-not (Test-Path -LiteralPath $autoLegacyBackend)) "Normal Write must retire the verified legacy backend"
  Assert-True (Test-Path -LiteralPath (Join-Path $autoConfigRoot ".migrations/iris-session-backend.json")) "Normal Write must archive the verified legacy backend"
  $cleanPolicy = Read-AutoPolicy
  Assert-True (-not (Test-Path -LiteralPath $autoPolicy)) "Normal Write must retire the verified legacy policy"
  Assert-True (-not ($cleanPolicy.PSObject.Properties.Name -contains "qualification")) "Unused license registration must be removed"
  Assert-True (-not ($cleanPolicy.PSObject.Properties.Name -contains "admissionMode")) "Unused admissionMode must be removed"
  Assert-True ($cleanPolicy.enabled -eq $false -and $cleanPolicy.custom -eq "retain") "Cleanup must preserve explicit disabled state and private additions"
  $cleanBytes = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($autoDevelopment))
  & (Join-Path $autoConfigProjectRoot ".agents/scripts/update-agents.ps1") -ProjectRoot $autoConfigProjectRoot -Mode Write -NoPull | Out-Null
  Assert-True ($cleanBytes -eq [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($autoDevelopment))) "Repeated cleanup must leave project.jsonc byte-identical"
} finally {
  Remove-Item -LiteralPath $autoConfigProjectRoot -Recurse -Force
}

Write-Host "update-agents tests passed"
