[CmdletBinding()]
param(
    [string]$SiteId = '37mpudp07v7yymtofnp'
)

Set-StrictMode -Version 2.0
$ErrorActionPreference = 'Stop'

$ProjectRoot = $PSScriptRoot
$DistDir = Join-Path $ProjectRoot 'dist'
$SourceDir = $null

function Invoke-DeployCli {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Arguments
    )

    $commandLine = '"{0}" {1}' -f $script:DeployCli, $Arguments
    $output = & cmd.exe /d /s /c $commandLine
    $exitCode = $LASTEXITCODE
    $text = [string]::Join("`n", @($output)).Trim()
    $result = $null

    if ($text) {
        try {
            $result = $text | ConvertFrom-Json
        }
        catch {
            $result = $null
        }
    }

    if ($null -ne $result -and $result.ok -eq $true) {
        return $result
    }

    if ($null -ne $result -and $null -ne $result.error) {
        throw ('部署失败 [{0}]: {1}' -f $result.error.code, $result.error.message)
    }

    if ($exitCode -ne 0) {
        throw ('部署 CLI 执行失败，退出码: {0}' -f $exitCode)
    }

    throw '部署 CLI 返回了无法识别的结果。'
}

$pluginRoot = Join-Path $env:USERPROFILE '.trae-cn\plugins\trae-remote-official\deployment'
if (-not (Test-Path $pluginRoot -PathType Container)) {
    throw "未找到 Trae 部署插件目录: $pluginRoot"
}

$script:DeployCli = Get-ChildItem -Path $pluginRoot -Directory |
    Sort-Object { [version]$_.Name } -Descending |
    ForEach-Object {
        Join-Path $_.FullName 'skills\deployment\bin\win32-x64\trae-deploy.exe'
    } |
    Where-Object { Test-Path $_ -PathType Leaf } |
    Select-Object -First 1

if (-not $script:DeployCli) {
    throw '未找到 Trae 部署 CLI，请确认 deployment 插件已安装。'
}

Push-Location $ProjectRoot
try {
    Write-Host '[1/5] 构建网站...' -ForegroundColor Cyan
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) {
        throw 'npm run build 失败，未开始部署。'
    }

    $indexFile = Join-Path $DistDir 'index.html'
    if (-not (Test-Path $indexFile -PathType Leaf)) {
        throw '构建结果缺少 dist/index.html。'
    }

    $publishedFiles = @(Get-ChildItem -Path $DistDir -Recurse -File)
    $totalBytes = ($publishedFiles | Measure-Object -Property Length -Sum).Sum
    if ($publishedFiles.Count -gt 99 -or $totalBytes -gt 52428800) {
        throw '静态文件超过当前发布脚本的限制（99 个文件或 50 MiB），请使用完整部署流程。'
    }

    Write-Host '[2/5] 准备临时发布文件...' -ForegroundColor Cyan
    $SourceDir = Join-Path ([System.IO.Path]::GetTempPath()) ('trae-deploy-' + [guid]::NewGuid().ToString('N'))
    $publicDir = Join-Path $SourceDir 'public'
    New-Item -ItemType Directory -Path $publicDir -Force | Out-Null
    Copy-Item -Path (Join-Path $DistDir '*') -Destination $publicDir -Recurse

    $executionConfig = Join-Path $SourceDir 'execution-config.json'
    [System.IO.File]::WriteAllText($executionConfig, '{}')

    Write-Host '[3/5] 校验目标站点...' -ForegroundColor Cyan
    $site = (Invoke-DeployCli "sites get --site-id $SiteId").data
    if ($site.access_policy -ne 2) {
        throw '目标站点当前不是“所有人可见”，为避免意外变更访问权限，发布已停止。'
    }
    if ($site.display_status -eq 8) {
        throw '目标站点当前被平台限制，无法继续部署。'
    }

    $activeFilters = @(
        '--status pending-build',
        '--status building',
        '--status waiting-deploy-artifact-audit',
        '--status deploying',
        '--status waiting-url-audit',
        '--status publishing',
        '--status offlining',
        '--status releasing',
        '--status promoting'
    ) -join ' '
    $active = (Invoke-DeployCli "deployments list --site-id $SiteId --page-size 100 $activeFilters").data.items
    if (@($active).Count -gt 0) {
        throw ('已有进行中的部署 {0}，请等待其完成后再发布。' -f @($active)[0].deployment_id)
    }

    Write-Host '[4/5] 创建部署...' -ForegroundColor Cyan
    $timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $title = "发布CTP-World-$timestamp"
    $description = '来源=D:/prj/explorable-software;部署范围=最新dist静态构建产物;入口=index.html及spikes实验页;目的=向公众提供Three.js远程观测研究室与业务模型探索。'
    $created = Invoke-DeployCli "deployments create --site-id $SiteId --title $title --description $description --type static-web --source-dir $SourceDir --execution-config $executionConfig --app-tags 101,189,289"

    $deploymentId = $created.data.deployment.deployment_id
    if (-not $deploymentId) {
        $deploymentId = $created.data.deployment_id
    }
    if (-not $deploymentId) {
        throw '部署请求已提交，但无法识别 Deployment ID；请勿直接重试，先检查站点部署历史。'
    }
    Write-Host "Deployment ID: $deploymentId"

    Write-Host '[5/5] 等待上线...' -ForegroundColor Cyan
    while ($true) {
        $waited = Invoke-DeployCli "deployments wait --deployment-id $deploymentId --timeout-seconds 600"
        $deployment = $waited.data.deployment
        if ($deployment.status -eq 9) {
            break
        }
        if ($waited.data.wait_reason -ne 'timeout') {
            throw "部署未成功，Deployment ID: $deploymentId"
        }
        Write-Host '部署仍在进行，继续等待...'
    }

    Write-Host ''
    Write-Host '发布成功！' -ForegroundColor Green
    Write-Host ("访问地址: https://{0}" -f $site.site_config.hostname)
    Write-Host "Deployment ID: $deploymentId"
}
finally {
    if ($SourceDir -and (Test-Path $SourceDir)) {
        try {
            Remove-Item -Path $SourceDir -Recurse -Force
        }
        catch {
            Write-Warning "临时目录清理失败，可稍后手动删除: $SourceDir"
        }
    }
    Pop-Location
}
