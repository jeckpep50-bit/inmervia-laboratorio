Add-Type -AssemblyName System.Speech
$digestiveRoot = Join-Path $PSScriptRoot '../docs/digestive/assets/audio'
New-Item -ItemType Directory -Path $digestiveRoot -Force | Out-Null
$digestiveNames = [ordered]@{
  'mouth'='Mouth'; 'esophagus'='Esophagus'; 'stomach'='Stomach'; 'liver'='Liver';
  'gallbladder'='Gallbladder'; 'pancreas'='Pancreas'; 'small-intestine'='Small intestine';
  'large-intestine'='Large intestine'; 'rectum'='Rectum'; 'anus'='Anus'
}
$digestiveSpeech = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$digestiveSpeech.SelectVoice('Microsoft Zira Desktop')
$digestiveSpeech.Rate = -2
foreach ($digestiveKey in $digestiveNames.Keys) {
  $digestiveWav = Join-Path $digestiveRoot ($digestiveKey + '.wav')
  $digestiveMp3 = Join-Path $digestiveRoot ($digestiveKey + '.mp3')
  $digestiveSpeech.SetOutputToWaveFile($digestiveWav)
  $digestiveSpeech.Speak($digestiveNames[$digestiveKey])
  $digestiveSpeech.SetOutputToNull()
  & ffmpeg -hide_banner -loglevel error -y -i $digestiveWav -codec:a libmp3lame -q:a 3 $digestiveMp3
  Remove-Item -LiteralPath $digestiveWav
}
$digestiveSpeech.Dispose()
Write-Output '10 English pronunciation files created.'
