param(
  [string]$Name = "sample_hometown_block",
  [string]$Profile = "mobile",
  [string]$GeoJson = "",
  [string]$Bbox = ""
)

$cmdArgs = @("build_map.mjs", "--name", $Name, "--profile", $Profile)
if ($GeoJson) { $cmdArgs += @("--geojson", $GeoJson) }
if ($Bbox) { $cmdArgs += @("--bbox", $Bbox) }

node @cmdArgs
exit $LASTEXITCODE
