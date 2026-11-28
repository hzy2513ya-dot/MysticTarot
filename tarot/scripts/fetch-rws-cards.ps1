param(
    [string]$OutputDirectory = (Join-Path $PSScriptRoot '..\assets\tarot\rws')
)

$ErrorActionPreference = 'Stop'

Add-Type -AssemblyName System.Drawing

$outputPath = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $outputPath -Force | Out-Null

$cardNames = @()
foreach ($id in 0..21) {
    $cardNames += ('ar{0:D2}.jpg' -f $id)
}

$suits = @(
    @{ Prefix = 'wa' },
    @{ Prefix = 'cu' },
    @{ Prefix = 'sw' },
    @{ Prefix = 'pe' }
)
$ranks = @('ac', '02', '03', '04', '05', '06', '07', '08', '09', '10', 'pa', 'kn', 'qu', 'ki')

foreach ($suit in $suits) {
    foreach ($rank in $ranks) {
        $cardNames += ($suit.Prefix + $rank + '.jpg')
    }
}

$jpegCodec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
    Where-Object { $_.MimeType -eq 'image/jpeg' } |
    Select-Object -First 1
$encoderParameters = New-Object System.Drawing.Imaging.EncoderParameters(1)
$encoderParameters.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter(
    [System.Drawing.Imaging.Encoder]::Quality,
    [long]82
)

$failures = @()
$downloaded = 0

try {
    foreach ($cardName in $cardNames) {
        $tempFile = Join-Path ([System.IO.Path]::GetTempPath()) ('rws-' + [guid]::NewGuid().ToString('N') + '.jpg')
        $destination = Join-Path $outputPath $cardName
        $sourceImage = $null
        $resizedImage = $null
        $graphics = $null

        try {
            $url = 'https://cdn.jsdelivr.net/gh/recklessnymph/rws-tarot-cards@main/Cards/' + $cardName
            Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $tempFile -TimeoutSec 60

            $sourceImage = [System.Drawing.Image]::FromFile($tempFile)
            $width = 300
            $height = [int][Math]::Round($width * $sourceImage.Height / $sourceImage.Width)
            $resizedImage = New-Object System.Drawing.Bitmap($width, $height)
            $graphics = [System.Drawing.Graphics]::FromImage($resizedImage)
            $graphics.Clear([System.Drawing.Color]::FromArgb(15, 13, 42))
            $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
            $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $graphics.DrawImage($sourceImage, 0, 0, $width, $height)
            $resizedImage.Save($destination, $jpegCodec, $encoderParameters)
            $downloaded++
        }
        catch {
            $failures += "$cardName`: $($_.Exception.Message)"
        }
        finally {
            if ($graphics) { $graphics.Dispose() }
            if ($resizedImage) { $resizedImage.Dispose() }
            if ($sourceImage) { $sourceImage.Dispose() }
            if (Test-Path -LiteralPath $tempFile) {
                Remove-Item -LiteralPath $tempFile -Force
            }
        }
    }
}
finally {
    $encoderParameters.Dispose()
}

$files = Get-ChildItem -LiteralPath $outputPath -Filter '*.jpg'
$invalid = @()
foreach ($file in $files) {
    try {
        $image = [System.Drawing.Image]::FromFile($file.FullName)
        try {
            if ($image.Width -le 0 -or $image.Height -le $image.Width) {
                $invalid += $file.Name
            }
        }
        finally {
            $image.Dispose()
        }
    }
    catch {
        $invalid += $file.Name
    }
}

$totalBytes = ($files | Measure-Object -Property Length -Sum).Sum
[pscustomobject]@{
    Downloaded = $downloaded
    Expected = $cardNames.Count
    Files = $files.Count
    TotalBytes = $totalBytes
    Invalid = ($invalid -join ',')
    Failures = ($failures -join ' | ')
} | Format-List

if ($downloaded -ne $cardNames.Count -or $invalid.Count -gt 0) {
    exit 1
}
