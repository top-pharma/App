# fix-encoding.ps1
Write-Host "🔍 البحث عن ملفات تحتوي على نصوص عربية مشوهة..." -ForegroundColor Cyan

$files = Get-ChildItem -Recurse -Include "*.js" -File | Where-Object {
    $_.FullName -notmatch "node_modules" -and
    $_.FullName -notmatch "dist"
}

$corrupted = @()

foreach ($file in $files) {
    # نقرأ الملف كـ UTF-8
    $content = [System.IO.File]::ReadAllText($file.FullName, [System.Text.Encoding]::UTF8)
    
    # نبحث عن أي رموز مشوهة (مثل Ø£ Ø¥ Ø§ Ù„)
    if ($content -match "Ø|Ù„|Ø§Ù„|ÙŠ") {
        $corrupted += $file.FullName
        Write-Host "❌ $($file.FullName)" -ForegroundColor Red
    }
}

if ($corrupted.Count -eq 0) {
    Write-Host "`n✅ لم يتم العثور على ملفات بنصوص مشوهة." -ForegroundColor Green
} else {
    Write-Host "`n⚠️  تم العثور على $($corrupted.Count) ملفاً يحتاج إصلاحاً." -ForegroundColor Yellow
    Write-Host "سنقوم الآن بإعادة حفظها بترميز UTF-8 بدون BOM..." -ForegroundColor Cyan
    
    foreach ($path in $corrupted) {
        # إعادة قراءة المحتوى وإزالة BOM إن وجد
        $content = [System.IO.File]::ReadAllText($path, [System.Text.Encoding]::UTF8)
        if ($content.Length -gt 0 -and $content[0] -eq [char]0xFEFF) {
            $content = $content.Substring(1)
        }
        
        # إعادة الكتابة بـ UTF-8 (بدون BOM)
        $utf8NoBom = New-Object System.Text.UTF8Encoding $false
        [System.IO.File]::WriteAllText($path, $content, $utf8NoBom)
        Write-Host "✅ تم إصلاح: $($path)" -ForegroundColor Green
    }
    Write-Host "`n🎉 تمت معالجة جميع الملفات." -ForegroundColor Green
}