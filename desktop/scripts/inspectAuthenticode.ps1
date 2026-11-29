<#
  读取一组 PE 文件的 Authenticode 签名事实，落成 JSON 交给 Node 侧门禁解析。

  为什么落文件而不是 stdout：本仓的受限执行环境禁止带管道的子进程
  （Node 的 child_process 用 stdio: 'pipe' 会 EPERM），所以 Node 侧统一用
  stdio: 'ignore' + 临时文件通信。PS 5.1 与 pwsh 7 都兼容本脚本。

  用法：
    pwsh -NoProfile -NonInteractive -ExecutionPolicy Bypass `
      -File inspectAuthenticode.ps1 -Out <json 路径> <文件…>
#>
param(
  [Parameter(Mandatory = $true)]
  [string]$Out,
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$Files
)

$ErrorActionPreference = 'Stop'

$rows = @()
foreach ($file in $Files) {
  # 默认按「缺失」记账：调用方据此区分「文件不在」与「文件在但没签名」。
  $row = [ordered]@{
    path           = $file
    status         = 'Missing'
    statusMessage  = 'file not found'
    signatureType  = $null
    subject        = $null
    issuer         = $null
    thumbprint     = $null
    timestamped    = $false
    notAfter       = $null
  }
  if (Test-Path -LiteralPath $file) {
    try {
      $sig = Get-AuthenticodeSignature -LiteralPath $file
      $row.status = [string]$sig.Status
      $row.statusMessage = [string]$sig.StatusMessage
      $row.signatureType = [string]$sig.SignatureType
      if ($null -ne $sig.SignerCertificate) {
        $row.subject = [string]$sig.SignerCertificate.Subject
        $row.issuer = [string]$sig.SignerCertificate.Issuer
        $row.thumbprint = [string]$sig.SignerCertificate.Thumbprint
        $row.notAfter = $sig.SignerCertificate.NotAfter.ToUniversalTime().ToString('o')
      }
      $row.timestamped = ($null -ne $sig.TimeStamperCertificate)
    }
    catch {
      $row.status = 'InspectError'
      $row.statusMessage = [string]$_.Exception.Message
    }
  }
  $rows += [pscustomobject]$row
}

$json = @($rows) | ConvertTo-Json -Depth 4
Set-Content -LiteralPath $Out -Value $json -Encoding UTF8
