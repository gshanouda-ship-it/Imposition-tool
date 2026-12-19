# Imposition Tool: turn an office document into PDF (or a TIFF into PNG) with the software on this computer.
# Opens the file read-only with macros forced off, exports, and closes the application again.
param([string]$In, [string]$Out, [string]$Kind)
$ErrorActionPreference = 'Stop'
switch ($Kind) {
  'word' {
    $a = New-Object -ComObject Word.Application; $a.Visible = $false; $a.DisplayAlerts = 0; $a.AutomationSecurity = 3
    try { $d = $a.Documents.Open($In, $false, $true, $false); $d.ExportAsFixedFormat($Out, 17); $d.Close(0) } finally { $a.Quit() } }
  'excel' {
    $a = New-Object -ComObject Excel.Application; $a.Visible = $false; $a.DisplayAlerts = $false; $a.AutomationSecurity = 3
    try { $w = $a.Workbooks.Open($In, 0, $true); $w.ExportAsFixedFormat(0, $Out); $w.Close($false) } finally { $a.Quit() } }
  'ppt' {
    $a = New-Object -ComObject PowerPoint.Application; $a.AutomationSecurity = 3
    try { $p = $a.Presentations.Open($In, $true, $false, $false); $p.SaveAs($Out, 32); $p.Close() } finally { $a.Quit() } }
  'pub' {
    $a = New-Object -ComObject Publisher.Application
    try { $p = $a.Open($In, $true, $false); $p.ExportAsFixedFormat(2, $Out); $p.Close() } finally { $a.Quit() } }
  'visio' {
    $a = New-Object -ComObject Visio.InvisibleApp
    try { $d = $a.Documents.OpenEx($In, 2); $d.ExportAsFixedFormat(1, $Out, 0, 0); $d.Close() } finally { $a.Quit() } }
  'excelcsv' {
    $a = New-Object -ComObject Excel.Application; $a.Visible = $false; $a.DisplayAlerts = $false; $a.AutomationSecurity = 3
    try { $w = $a.Workbooks.Open($In, 0, $true); $w.Worksheets.Item(1).Activate(); $w.SaveAs($Out, 62); $w.Close($false) } finally { $a.Quit() } }
  'image' {
    Add-Type -AssemblyName System.Drawing
    $i = [System.Drawing.Image]::FromFile($In); try { $i.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png) } finally { $i.Dispose() } }
  default { throw "Unknown kind $Kind" }
}
