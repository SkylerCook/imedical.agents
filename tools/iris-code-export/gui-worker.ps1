#requires -Version 5.1
[CmdletBinding()]
param([Parameter(Mandatory=$true)][string]$StateDirectory,[ValidateRange(1,600)][int]$IdleSeconds=120)
$ErrorActionPreference='Stop'
if ($PSVersionTable.PSVersion.Major -eq 5) { $env:PSModulePath = Join-Path $PSHOME 'Modules' }
[Console]::InputEncoding=New-Object Text.UTF8Encoding($false)
[Console]::OutputEncoding=New-Object Text.UTF8Encoding($false)
$utf8=New-Object Text.UTF8Encoding($false,$true)
$pool=@{}; $blocked=$false; $stop=$false; $lastCleanupVerified=$true
[void][IO.Directory]::CreateDirectory($StateDirectory)
$journal=Join-Path $StateDirectory 'session-state.json'
function Emit($kind,$value) { [Console]::Out.WriteLine((@{kind=$kind;data=$value}|ConvertTo-Json -Depth 15 -Compress)); [Console]::Out.Flush() }
function Save-Json($file,$data) {
    $temp=$file+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
    try {
        [IO.File]::WriteAllText($temp,($data|ConvertTo-Json -Depth 15),$utf8)
        if(Test-Path -LiteralPath $file){[IO.File]::Replace($temp,$file,[System.Management.Automation.Language.NullString]::Value)}else{[IO.File]::Move($temp,$file)}
    } finally {if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Force}}
}
function Save-MissingList($receipt,$receiptFile) {
    $file=Join-Path ([IO.Path]::GetDirectoryName($receiptFile)) 'missing-objects.txt'
    if (([IO.FileInfo]::new($file)).Attributes -ne -1 -and (([IO.FileInfo]::new($file)).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'linked-missing-list-forbidden' }
    $names=@($receipt.items | Where-Object {$_.status -eq 'missing'} | ForEach-Object {
        $name=[string]$_.document
        if($name.Contains('/') -and -not $name.StartsWith('/')){'/'+$name}else{$name}
    })
    $text=if($names.Count){($names -join "`r`n")+"`r`n"}else{''}
    $temp=$file+'.'+[guid]::NewGuid().ToString('N')+'.tmp'
    try {
        [IO.File]::WriteAllText($temp,$text,$utf8)
        if(Test-Path -LiteralPath $file){[IO.File]::Replace($temp,$file,[System.Management.Automation.Language.NullString]::Value)}else{[IO.File]::Move($temp,$file)}
    } finally {if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Force}}
    return $file
}
function Journal($active,$reason) { Save-Json $journal @{schema='iris-export-gui-session/v1';active=$active;blocked=$script:blocked;reason=$reason;at=[DateTime]::UtcNow.ToString('o')} }
function Get-HttpsCertificate($job) {
    if (([uri]$job.url).Scheme -ne 'https') { return }
    try {
        if (-not ('AtelierCertificateTrust' -as [type])) {
            $assembly = Join-Path $PSScriptRoot 'IRISSourceExporter.exe'
            [void][Reflection.Assembly]::Load([IO.File]::ReadAllBytes($assembly))
        }
        $trust = [AtelierCertificateTrust]::Ensure([string]$job.url, [string]$job.certificateUrl, [string]$job.certificateSha256, 15, $PSScriptRoot)
    } catch { throw 'atelier-certificate-check-failed' }
    if (-not $trust.Success) { throw $trust.Code }
    $trust
}
function Prepare-HttpsCertificate($job) {
    $pool.certificateTrust = $null
    $trust = Get-HttpsCertificate $job
    $pool.certificateTrust = $trust.Validator
    if ($trust.Prepared) { Emit 'certificate' @{code=$trust.Code} }
}
function Test-AtelierConnection($job) {
    $address = $null
    if (-not [uri]::TryCreate([string]$job.url, [UriKind]::Absolute, [ref]$address) -or
        $address.Scheme -notin @('http', 'https') -or $address.UserInfo -or $address.Query -or $address.Fragment -or
        $address.AbsolutePath -notmatch '/api/atelier/$') { throw 'invalid-atelier-target' }
    $trust = Get-HttpsCertificate $job
    Add-Type -AssemblyName System.Net.Http
    $handler = if ($trust.Validator) { $trust.Validator.CreateHandler() } else { New-Object Net.Http.HttpClientHandler }
    try {
        $handler.AllowAutoRedirect = $false
        $handler.UseProxy = $false
        $handler.UseCookies = $false
        $handler.UseDefaultCredentials = $false
        $client = New-Object Net.Http.HttpClient($handler)
        try {
            $client.Timeout = [TimeSpan]::FromSeconds(10)
            $response = $client.GetAsync($address, [Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
            try { $status = [int]$response.StatusCode } finally { $response.Dispose() }
        } finally { $client.Dispose() }
    } catch {
        $reason = 'atelier-connection-transport'
        for ($cause = $_.Exception; $cause; $cause = $cause.InnerException) {
            if ($cause -is [OperationCanceledException] -or $cause -is [TimeoutException]) { $reason = 'atelier-connection-timeout'; break }
        }
        return @{exitCode=1;reason=$reason;httpStatus=0;certificateCode=$trust.Code;blocked=$blocked}
    } finally { $handler.Dispose() }
    $reachable = ($status -eq 401 -or ($status -ge 200 -and $status -lt 300))
    @{exitCode=[int](-not $reachable);reason=if(-not $reachable){'atelier-connection-http-'+$status};httpStatus=$status;certificateCode=$trust.Code;blocked=$blocked}
}
function Close-Pool {
    if(-not $pool.workers){Emit 'closed' @{cleanupVerified=$script:lastCleanupVerified;licenseReleaseVerified=$false;results=@();blocked=$script:blocked};return}
    $results=@(); $requests=0
    foreach($w in $pool.workers){$requests+=$w.requests}
    foreach($snapshot in $pool.knownSessions.Values){$results+= & $pool.close $snapshot}
    $verified=($results.Count -gt 0 -and @($results|Where-Object{-not $_.accepted}).Count -eq 0) -or ($requests -eq 0 -and $pool.knownSessions.Count -eq 0)
    foreach($file in $pool.receipts){
        $receipt=[IO.File]::ReadAllText($file,$utf8)|ConvertFrom-Json
        $receipt.logoutRequested=($results.Count -gt 0);$receipt.logoutResponseReceived=($results.Count -gt 0 -and @($results|Where-Object{-not $_.responseReceived}).Count -eq 0)
        $receipt.logoutResults=$results;$receipt.logoutVerified=$verified
        $receipt.logoutReason=if($verified){$null}else{'atelier-logout-unverified'}
        if($results.Count){$receipt.logoutHttpStatus=$results[-1].httpStatus}
        $receipt.sessionRetained=$false
        $receipt.state=if($verified -and @($receipt.items|Where-Object{$_.status -ne 'fetched'}).Count -eq 0){'complete'}else{'partial'}
        Save-Json $file $receipt
    }
    foreach($w in $pool.workers){$w.client.Dispose();$w.handler.Dispose()}
    if($pool.mutex){$pool.mutex.ReleaseMutex();$pool.mutex.Dispose()}
    $pool.Clear()
    $script:lastCleanupVerified=$verified
    if(-not $verified){$script:blocked=$true}
    Journal $false $(if($verified){'closed'}else{'exit-unverified'})
    Emit 'closed' @{cleanupVerified=$verified;licenseReleaseVerified=$false;results=$results;blocked=$script:blocked}
}
function Test-AuthenticatedAtelierConnection($message) {
    $job = $message.job
    $trust = Get-HttpsCertificate $job
    if ($blocked) { throw 'previous-session-unresolved-inspect-before-reconcile' }
    if ($pool.workers) {
        Close-Pool
        if ($blocked) { throw 'previous-session-unresolved-inspect-before-reconcile' }
    }
    $pool.certificateTrust = $trust.Validator
    $pool.lastError = $null
    $pool.checkHttpStatus = 0
    $secret = ConvertTo-SecureString $message.password -AsPlainText -Force
    $credential = New-Object Management.Automation.PSCredential($message.user, $secret)
    $message.password = $null
    Journal $true 'active'
    try {
        $exporter = Join-Path $PSScriptRoot 'export-iris-code.ps1'
        & $exporter -AtelierUrl $job.url -Namespace $job.ns -Credential $credential -SessionContext $pool -OutputDirectory $StateDirectory -TimeoutSec 10 -CheckConnection | Out-Null
        $authenticated = $LASTEXITCODE -eq 0
        $status = [int]$pool.checkHttpStatus
        $reason = if (-not $authenticated) { [string]$pool.lastError }
    } finally {
        $hadSessionPool = [bool]$pool.workers
        if ($hadSessionPool) { Close-Pool }
        else { $pool.Clear(); if (-not $blocked) { Journal $false 'idle' } }
    }
    if ($authenticated -and $blocked) { $reason = 'atelier-logout-unverified' }
    @{exitCode=[int](-not $authenticated -or $blocked);reason=$reason;httpStatus=$status;certificateCode=$trust.Code;authenticated=$authenticated;logoutVerified=($hadSessionPool -and $lastCleanupVerified);blocked=$blocked}
}
$owner=New-Object Threading.Mutex($false,'Local\ImedicalSourceExporterGui')
$owned=$false
try {
    try{$owned=$owner.WaitOne(0)}catch [Threading.AbandonedMutexException]{$owned=$true}
    if(-not $owned){throw 'another-exporter-window-is-running'}
    if(Test-Path -LiteralPath $journal){$prior=[IO.File]::ReadAllText($journal,$utf8)|ConvertFrom-Json;$blocked=[bool]($prior.active -or $prior.blocked);$lastCleanupVerified=-not $blocked}
    Emit 'ready' @{blocked=$blocked;idleSeconds=$IdleSeconds;maximumSessions=10;reason=if($blocked){$prior.reason}else{$null}}
    $reader=New-Object IO.StreamReader([Console]::OpenStandardInput(),$utf8)
    $pending=$reader.ReadLineAsync()
    while(-not $stop){
        if(-not $pending.IsCompleted){
            if($pool.lastUsed -and ([DateTime]::UtcNow-$pool.lastUsed).TotalSeconds -ge $IdleSeconds){Close-Pool}
            Start-Sleep -Milliseconds 100;continue
        }
        $line=$pending.GetAwaiter().GetResult()
        if($null -eq $line){break}
        try {
            $message=$line|ConvertFrom-Json
            if($message.op -eq 'quit'){Close-Pool;$stop=$true;continue}
            if($message.op -eq 'close'){Close-Pool;continue}
            if($message.op -eq 'checkConnection'){
                $result = if ($message.user -and $message.password) { Test-AuthenticatedAtelierConnection $message } else { Test-AtelierConnection $message.job }
                Emit 'connectionCheck' $result
                continue
            }
            if($message.op -eq 'reconcile'){
                if($pool.workers -or -not $message.confirm -or -not $message.evidence -or ([string]$message.evidence).Trim().Length -lt 10){throw 'onsite-cleanup-evidence-required'}
                Save-Json (Join-Path $StateDirectory ('reconciliation-'+[guid]::NewGuid().ToString('N')+'.json')) @{at=[DateTime]::UtcNow.ToString('o');evidence=$message.evidence;licenseReleaseVerified=$false}
                $blocked=$false;$lastCleanupVerified=$false;Journal $false 'operator-reconciled';Emit 'reconciled' @{blocked=$false};continue
            }
            $browse=$message.op -eq 'browse'
            if($message.op -ne 'run' -and -not $browse){throw 'unknown-operation'}
            $job=$message.job
            $plan=$browse -or [bool]$message.plan
            $expand=$plan -and [bool]$job.expandScope
            $online=-not $plan -or $expand -or $browse
            if($online -and $blocked){throw 'previous-session-unresolved-inspect-before-reconcile'}
            $sessions=[int]$job.sessions
            if($sessions -lt 1 -or $sessions -gt 10){throw 'sessions-must-be-1-through-10'}
            if($online -and (-not $message.user -or -not $message.password)){throw 'username-and-password-required'}
            $identity=(@($job.url,$job.ns,$message.user,$message.password,$sessions,[string]$job.certificateUrl,[string]$job.certificateSha256)|ConvertTo-Json -Compress)
            if($online -and $pool.workers -and $pool.requestIdentity -cne $identity){Close-Pool;if($blocked){throw 'previous-session-unresolved'}}
            if($online -and -not $pool.workers){Prepare-HttpsCertificate $job}
            $arguments=@{OutputDirectory=(Join-Path $job.batch 'export');AtelierUrl=$job.url;Namespace=$job.ns;IntervalMs=[int]$job.interval;Sessions=$sessions;CancelFile=(Join-Path $job.batch 'stop.request');PlanOnly=$plan;Resume=[bool]$message.resume;SessionTrial=[bool]$message.trial;ConfirmedSessionBudget=[bool]$message.confirmed}
            if ([int]$message.maxFiles -gt 0) { $arguments.MaxFilesPerRun = [int]$message.maxFiles }
            if (-not $plan -and [int]$message.sampleLimit -gt 0) { $arguments.SampleLimit = [int]$message.sampleLimit }
            if ($message.resume -and $job.confirmedMissing) { $arguments.ConfirmedMissing = [string[]]@($job.confirmedMissing) }
            if($online){
                $secret=ConvertTo-SecureString $message.password -AsPlainText -Force
                $arguments.Credential=New-Object Management.Automation.PSCredential($message.user,$secret)
                $arguments.SessionContext=$pool;Journal $true 'active';$pool.requestIdentity=$identity
            }
            if($message.PSObject.Properties.Name -contains 'password'){$message.password=$null};$identity=$null
            if($job.version){
                $scriptFile=Join-Path $PSScriptRoot 'export-version-baseline.ps1'
                $arguments.Version=$job.version;$arguments.Scope=$job.scope;$arguments.CatalogDirectory=Join-Path $PSScriptRoot 'catalogs';$arguments.ConfirmWebPaths=[bool]$job.confirmWeb
                if(Test-Path -LiteralPath (Join-Path $job.batch 'files.txt')){$arguments.SupplementListFile=Join-Path $job.batch 'files.txt'}
            }else{
                $scriptFile=Join-Path $PSScriptRoot 'export-iris-code.ps1';$arguments.ListFile=Join-Path $job.batch 'files.txt'
                if($expand){$arguments.ListFile=Join-Path $job.batch 'scope.txt';$arguments.ExpandScope=$true}
                if($browse){$arguments.BrowseScope=$true;$arguments.BrowsePath=[string]$job.browsePath}
                if($job.includeWebAssets){$arguments.IncludeWebAssets=$true}
            }
            $pool.lastError=$null
            $output=@(& $scriptFile @arguments 6>&1)|Out-String
            $code=$LASTEXITCODE
            $operationError=if($code -eq 1){$pool.lastError}else{$null}
            if($plan -and $operationError){$output=$operationError}
            $receiptFile=Join-Path $job.batch 'export/baseline-state.json'
            $receipt=$null
            if(-not $plan -and (Test-Path -LiteralPath $receiptFile)){$receipt=[IO.File]::ReadAllText($receiptFile,$utf8)|ConvertFrom-Json}
            if($online -and ($code -eq 1 -or $receipt.reason -or $message.trial)){
                # Stop this operation on error. Only unresolved session cleanup blocks the next
                # explicit attempt; a service/transport failure is not evidence of a leaked session.
                Close-Pool
            }
            if($online -and -not $pool.workers -and -not $blocked){Journal $false 'idle'}
            if(-not $plan -and (Test-Path -LiteralPath $receiptFile)){
                # Report the finalized receipt after cleanup, not the core's earlier snapshot.
                $receipt=[IO.File]::ReadAllText($receiptFile,$utf8)|ConvertFrom-Json
                $summary=[ordered]@{state=$receipt.state;total=@($receipt.items).Count;reason=$receipt.reason;operationError=$operationError;session=$receipt.session;sessionRetained=$receipt.sessionRetained;logoutVerified=$receipt.logoutVerified;logoutReason=$receipt.logoutReason}
                foreach($status in @('fetched','missing','empty','failed','pending','writing')){$summary[$status]=@($receipt.items|Where-Object{$_.status -eq $status}).Count}
                try {$summary.missingListFile=Save-MissingList $receipt $receiptFile} catch {$summary.missingListError=$_.Exception.Message}
                $output=$summary|ConvertTo-Json -Depth 6
            }
            Emit $(if($browse){'browse'}else{'result'}) @{exitCode=$code;plan=$plan;output=$output;batch=$job.batch;retained=[bool]$pool.workers;blocked=$blocked}
        } catch {
            if($message.op -eq 'checkConnection'){Emit 'connectionCheck' @{exitCode=1;reason=$_.Exception.Message;httpStatus=0;certificateCode=$null;authenticated=$false;blocked=$blocked}}
            elseif($message.op -eq 'browse'){Emit 'browse' @{exitCode=1;output=$_.Exception.Message;blocked=$blocked}}
            else{Emit 'error' @{reason=$_.Exception.Message;blocked=$blocked}}
        }
        finally {$pending=$reader.ReadLineAsync()}
    }
} catch {Emit 'fatal' @{reason=$_.Exception.Message}}
finally {if($owned){try{Close-Pool}finally{$owner.ReleaseMutex()}};$owner.Dispose()}
