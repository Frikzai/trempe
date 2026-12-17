# TREMPE — petit serveur web local (aucune installation requise)
# Sert le dossier "jeu" sur http://localhost:8772/ puis ouvre le navigateur.
param([int]$Port = 8772)
$ErrorActionPreference = 'Stop'
$racine = Join-Path $PSScriptRoot 'jeu'
$types = @{
  '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.mjs'='text/javascript; charset=utf-8';
  '.css'='text/css; charset=utf-8'; '.json'='application/json'; '.png'='image/png'; '.jpg'='image/jpeg'; '.jpeg'='image/jpeg';
  '.webp'='image/webp'; '.svg'='image/svg+xml'; '.woff2'='font/woff2'; '.hdr'='application/octet-stream'; '.ktx2'='image/ktx2';
  '.glb'='model/gltf-binary'; '.gltf'='model/gltf+json'; '.bin'='application/octet-stream'; '.wasm'='application/wasm'; '.txt'='text/plain; charset=utf-8'; '.md'='text/plain; charset=utf-8'
}
$http = New-Object System.Net.HttpListener
$http.Prefixes.Add("http://localhost:$Port/")
try { $http.Start() } catch { Write-Host "Le port $Port est occupé. Fermez l'autre fenêtre ou relancez avec un autre port." -ForegroundColor Red; Read-Host 'Entrée pour quitter'; exit 1 }
Write-Host ""
Write-Host "  TREMPE" -ForegroundColor DarkYellow
Write-Host "  http://localhost:$Port/   (laisser cette fenêtre ouverte pendant le jeu, Ctrl+C pour arrêter)"
Write-Host "  Navigateur conseillé : Chrome ou Edge récent (WebGPU)."
Write-Host ""
Start-Process "http://localhost:$Port/"
while ($http.IsListening) {
  $ctx = $http.GetContext()
  $chemin = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
  if ($chemin -eq '') { $chemin = 'index.html' }
  $fichier = [IO.Path]::GetFullPath((Join-Path $racine $chemin))
  $rep = $ctx.Response
  try {
    if (-not $fichier.StartsWith([IO.Path]::GetFullPath($racine)) -or -not (Test-Path $fichier -PathType Leaf)) {
      $rep.StatusCode = 404; $o = [Text.Encoding]::UTF8.GetBytes('404'); $rep.OutputStream.Write($o, 0, $o.Length)
    } else {
      $ext = [IO.Path]::GetExtension($fichier).ToLower()
      $rep.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
      $octets = [IO.File]::ReadAllBytes($fichier)
      $rep.ContentLength64 = $octets.Length
      $rep.OutputStream.Write($octets, 0, $octets.Length)
    }
  } catch { } finally { $rep.OutputStream.Close() }
}
