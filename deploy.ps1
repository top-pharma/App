# deploy.ps1 — نشر التطوير إلى الإنتاج
param(
    [ValidateSet("frontend", "backend", "all")]
    [string]$Target = "all"
)

Write-Host "`n═══════════════════════════════════════════" -ForegroundColor Cyan
Write-Host "  Pharma System — Deploy to Production" -ForegroundColor Cyan
Write-Host "  Target: $Target" -ForegroundColor Cyan
Write-Host "═══════════════════════════════════════════`n" -ForegroundColor Cyan

# 1) نسخة احتياطية
Write-Host "💾 Backup database..." -ForegroundColor Yellow
$ts = Get-Date -Format 'yyyy-MM-dd-HHmm'
mongodump --uri="mongodb://localhost:27017/Top-Pharma" --out="E:\Work\Top-Pharma 0.2\backups\deploy-$ts" 2>&1 | Out-Null
Write-Host "✅ Backup done`n" -ForegroundColor Green

# 2) Backend
if ($Target -in @("backend", "all")) {
    Write-Host "🔄 Restarting backend..." -ForegroundColor Yellow
    cd "E:\Work\Top-Pharma 0.2\backend"
    pm2 restart pharma-backend --update-env
    Start-Sleep -Seconds 3
    
    $health = curl http://localhost:5000/api/health -UseBasicParsing -ErrorAction SilentlyContinue
    if ($health.StatusCode -eq 200) {
        Write-Host "✅ Backend OK`n" -ForegroundColor Green
    } else {
        Write-Host "❌ Backend FAILED — check logs!" -ForegroundColor Red
        pm2 logs pharma-backend --lines 20 --nostream
        exit 1
    }
}

# 3) Frontend
if ($Target -in @("frontend", "all")) {
    Write-Host "🔨 Building frontend..." -ForegroundColor Yellow
    cd "E:\Work\Top-Pharma 0.2\frontend"
    npm run build
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "❌ Build FAILED" -ForegroundColor Red
        exit 1
    }
    
    Write-Host "🔄 Reloading Nginx..." -ForegroundColor Yellow
    cd "E:\nginx"
    .\nginx.exe -s reload
    
    Start-Sleep -Seconds 2
    $site = curl http://localhost -UseBasicParsing -ErrorAction SilentlyContinue
    if ($site.StatusCode -eq 200) {
        Write-Host "✅ Frontend OK`n" -ForegroundColor Green
    } else {
        Write-Host "❌ Frontend FAILED" -ForegroundColor Red
        exit 1
    }
}

Write-Host "═══════════════════════════════════════════" -ForegroundColor Green
Write-Host "  ✅ DEPLOY COMPLETE" -ForegroundColor Green
Write-Host "═══════════════════════════════════════════`n" -ForegroundColor Green

Write-Host "⚠️  Remind users: Ctrl + Shift + R to clear PWA cache" -ForegroundColor Yellow