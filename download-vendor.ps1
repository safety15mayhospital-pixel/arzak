# تشغيل هذا السكربت مرة واحدة فقط والجهاز متصل بالإنترنت لتنزيل المكتبات محلياً
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path "vendor\fontawesome\css", "vendor\fontawesome\webfonts", "vendor\remixicon", "vendor\fonts", "audio\reminders", "audio\athan" | Out-Null

Write-Host "Downloading Tailwind Play CDN..."
Invoke-WebRequest "https://cdn.tailwindcss.com" -OutFile "vendor\tailwindcss.js"

Write-Host "Downloading SheetJS (XLSX)..."
Invoke-WebRequest "https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js" -OutFile "vendor\xlsx.full.min.js"

Write-Host "Downloading Html5-Qrcode..."
Invoke-WebRequest "https://unpkg.com/html5-qrcode" -OutFile "vendor\html5-qrcode.min.js"

Write-Host "Downloading Chart.js..."
Invoke-WebRequest "https://cdn.jsdelivr.net/npm/chart.js" -OutFile "vendor\chart.umd.min.js"

Write-Host "Downloading Font Awesome 6.5.1 CSS..."
Invoke-WebRequest "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/css/all.min.css" -OutFile "vendor\fontawesome\css\all.min.css"

$faFonts = @("fa-solid-900.woff2", "fa-solid-900.ttf", "fa-regular-400.woff2", "fa-regular-400.ttf", "fa-brands-400.woff2", "fa-brands-400.ttf")
foreach ($font in $faFonts) {
  Invoke-WebRequest "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.1/webfonts/$font" -OutFile "vendor\fontawesome\webfonts\$font"
}

Write-Host "Downloading RemixIcon 4.2.0..."
Invoke-WebRequest "https://cdn.jsdelivr.net/npm/remixicon@4.2.0/fonts/remixicon.css" -OutFile "vendor\remixicon\remixicon.css"
Invoke-WebRequest "https://cdn.jsdelivr.net/npm/remixicon@4.2.0/fonts/remixicon.woff2" -OutFile "vendor\remixicon\remixicon.woff2"

"/* Optional local Cairo/Tajawal @font-face rules */" | Out-File -Encoding utf8 "vendor\fonts\fonts.css"

Write-Host "Done! All vendor libraries downloaded for 100% offline use."
