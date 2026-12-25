'use strict';
// Independent WinForms update progress UI. Remains open when Electron exits.
// Only the authorized update worker supplies status, nonce, version and paths.
const WINDOWS_PROGRESS_SCRIPT=`$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
$j=ConvertFrom-Json -InputObject $env:ALM_UPDATE_JOB
$rows=@{
 'fr'=@('Mise à jour d''Anime Local Manager','Préparation de la mise à jour','Attente de la fermeture d''ALM','Vérification du fichier d''installation','Installation en cours','Installation réussie','Installation échouée','ALM a été relancé.','Installation terminée. Redémarrage non confirmé. Ouvre ALM manuellement.','Installation terminée. Vérification du redémarrage...','Fermer','Journal','Étape','Le suivi a été interrompu avant le résultat final.','NSIS ne fournit pas de pourcentage précis en mode silencieux.','Fermer ce suivi ? L''installation continuera.','Continuer')
 'en'=@('Anime Local Manager update','Preparing update','Waiting for ALM to close','Verifying installer','Installing update','Installation succeeded','Installation failed','ALM was restarted.','Installed. Restart unconfirmed. Open ALM manually.','Installation completed. Checking restart...','Close','Log','Step','The update helper stopped before reporting a result.','NSIS does not provide a reliable percentage in silent mode.','Close this window? Installation will continue.','Continue')
 'es'=@('Actualización de Anime Local Manager','Preparando actualización','Esperando a que ALM se cierre','Verificando instalador','Instalando actualización','Instalación correcta','Error de instalación','ALM se ha reiniciado.','Instalación finalizada. Reinicio sin confirmar. Abre ALM.','Instalación terminada. Comprobando reinicio...','Cerrar','Registro','Paso','El asistente se detuvo antes del resultado final.','NSIS no indica un porcentaje fiable en modo silencioso.','Cerrar esta ventana? La instalación continuará.','Continuar')
 'de'=@('Anime Local Manager aktualisieren','Update wird vorbereitet','Warte auf das Schließen von ALM','Installationsdatei wird geprüft','Update wird installiert','Installation erfolgreich','Installation fehlgeschlagen','ALM wurde neu gestartet.','Installiert. Neustart unbestätigt. ALM manuell öffnen.','Installation abgeschlossen. Neustart wird geprüft...','Schließen','Protokoll','Schritt','Das Update-Hilfsprogramm wurde vorzeitig beendet.','NSIS liefert keinen genauen Fortschritt in Prozent.','Fenster schließen? Die Installation geht weiter.','Weiter')
 'ja'=@('ALM の更新','更新を準備中','ALM の終了待ち','インストーラーを確認中','インストール中','インストール成功','インストール失敗','ALM が再起動しました。','インストール完了。再起動未確認。ALM を開いてください。','インストール完了。再起動を確認中','閉じる','ログ','手順','結果を取得する前に補助プロセスが終了しました。','NSIS の無人モードでは正確な進捗率は取得できません。','ウィンドウを閉じてもインストールは続きます。','続行')
 'pt-BR'=@('Atualização do Anime Local Manager','Preparando atualização','Aguardando o fechamento do ALM','Verificando instalador','Instalando atualização','Instalação concluída','Falha na instalação','ALM foi reiniciado.','Instalação concluída. Reinício não confirmado. Abra o ALM.','Instalação concluída. Verificando reinício...','Fechar','Registro','Etapa','O assistente foi interrompido antes do resultado.','NSIS não fornece porcentagem exata no modo silencioso.','Fechar? A instalação continuará.','Continuar')
 'zh-CN'=@('ALM 更新','正在准备更新','等待 ALM 关闭','正在验证安装程序','正在安装更新','安装成功','安装失败','ALM 已重新启动。','安装完成。重启未确认，请手动打开 ALM。','安装已完成，正在检查重启。','关闭','日志','步骤','更新助手未报告最终结果就已停止。','NSIS 静默模式不提供准确的百分比。','关闭窗口？安装仍将继续。','继续')
}
$language=[string]$j.language
if(!$rows.ContainsKey($language)){$language='en'}
$t=$rows[$language]
$form=New-Object System.Windows.Forms.Form
$form.Text=$t[0]+' '+$j.version
$form.AutoScaleMode=[System.Windows.Forms.AutoScaleMode]::Dpi
$form.AutoScaleDimensions=New-Object System.Drawing.SizeF(96,96)
$form.ClientSize=New-Object System.Drawing.Size(600,230)
$form.FormBorderStyle=[System.Windows.Forms.FormBorderStyle]::FixedDialog
$form.StartPosition=[System.Windows.Forms.FormStartPosition]::CenterScreen
$form.MaximizeBox=$false;$form.MinimizeBox=$true;$form.ShowInTaskbar=$true
$heading=New-Object System.Windows.Forms.Label
$heading.SetBounds(22,20,548,32)
$heading.Font=New-Object System.Drawing.Font('Segoe UI',12,[System.Drawing.FontStyle]::Bold)
$heading.Text=$t[1];$form.Controls.Add($heading)
$detail=New-Object System.Windows.Forms.Label
$detail.SetBounds(22,62,548,38)
$detail.Text=$t[12]+' 1/4';$form.Controls.Add($detail)
$bar=New-Object System.Windows.Forms.ProgressBar
$bar.SetBounds(22,111,548,23)
$bar.Minimum=0;$bar.Maximum=100;$bar.Style=[System.Windows.Forms.ProgressBarStyle]::Marquee
$bar.MarqueeAnimationSpeed=22;$form.Controls.Add($bar)
$hint=New-Object System.Windows.Forms.Label
$hint.SetBounds(22,143,548,31)
$hint.Font=New-Object System.Drawing.Font('Segoe UI',8)
$hint.Text=$t[14];$form.Controls.Add($hint)
$journal=New-Object System.Windows.Forms.Button
$journal.SetBounds(22,181,137,30)
$journal.Text=$t[11];$journal.Enabled=$false
$journal.Add_Click({
 if((Test-Path -LiteralPath $j.log -PathType Leaf) -and [IO.Path]::GetFileName($j.log) -eq 'update-error.log'){
   try{Start-Process -FilePath (Join-Path ([Environment]::SystemDirectory) 'notepad.exe') -ArgumentList ('"'+$j.log+'"')}catch{$hint.Text=$j.log}
 }
})
$form.Controls.Add($journal)
$close=New-Object System.Windows.Forms.Button
$close.SetBounds(467,181,103,30)
$close.Text=$t[10];$close.Enabled=$false
$close.Add_Click({$form.Close()});$form.Controls.Add($close)
$script:finished=$false;$script:lastPhase='';$script:miss=0;$script:unreadable=0
function Show-Progress([string]$message,[int]$step){
 $heading.Text=$message;$detail.Text=$t[12]+' '+$step+'/4'
 $bar.Style=[System.Windows.Forms.ProgressBarStyle]::Marquee
 $hint.Text=$t[14]
}
function Show-Result([bool]$success,[string]$summary,[string]$more){
 $script:finished=$true;$form.TopMost=$false
 $heading.Text=if($success){$t[5]}else{$t[6]}
 $detail.Text=$summary
 $bar.Style=[System.Windows.Forms.ProgressBarStyle]::Continuous
 $bar.Value=if($success){100}else{0}
 $hint.Text=$more;$close.Enabled=$true;$journal.Enabled=$true;$timer.Stop()
}
function Show-Interrupted {
 if($script:lastPhase -in @('installed','restarting')){
   Show-Result $true $t[8] ($t[11]+': '+$j.log)
 }else{
   Show-Result $false $t[13] ($t[11]+': '+$j.log)
   $heading.Text=$form.Text
   $bar.Visible=$false
 }
}
function Read-Result {
 if($script:finished){return}
 $s=$null
 try{$s=Get-Content -LiteralPath $j.status -Raw -ErrorAction Stop | ConvertFrom-Json}catch{$s=$null}
 # A read may overlap a status write. Allow 15 seconds of consecutive missed polls.
 $workerId=0
 if($s -isnot [pscustomobject] -or $s.nonce -isnot [string] -or $s.nonce -cne $j.nonce -or
    $s.version -isnot [string] -or $s.version -cne $j.version -or $s.phase -isnot [string] -or
    $s.phase -cnotin @('starting','waiting','verifying','installing','installed','restarting','restarted','failed') -or
    ($s.phase -notin @('starting','restarted','failed') -and
     (![int]::TryParse([string]$s.processId,[ref]$workerId) -or $workerId -le 0))){
   $script:unreadable++
   if($script:unreadable -ge 30){Show-Interrupted}
   return
 }
 $script:unreadable=0
 $phase=[string]$s.phase;$code=[string]$s.code
 if($phase -eq 'failed'){Show-Result $false $code ($t[11]+': '+$j.log);return}
 if($phase -eq 'restarted'){Show-Result $true $t[7] ($t[11]+': '+$j.log);if($form.Visible){$dismiss.Start()};return}
 if($phase -eq 'installed' -and $code -eq 'ALM_UPDATE_RESTART_FAILED'){
   Show-Result $true $t[8] ($t[11]+': '+$j.log);return
 }
 if($phase -eq 'installed' -or $phase -eq 'restarting'){Show-Progress $t[9] 4}
 elseif($phase -eq 'installing'){Show-Progress $t[4] 3}
 elseif($phase -eq 'verifying'){Show-Progress $t[3] 2}
 else{Show-Progress $t[2] 1}
 if($phase -ne $script:lastPhase){$script:miss=0;$script:lastPhase=$phase}
 if($phase -eq 'starting'){
   # The launcher normally acknowledges or times out within 35 seconds.
   $script:miss++
   if($script:miss -ge 90){Show-Interrupted}
 }elseif($workerId -gt 0){
   if(!(Get-Process -Id $workerId -ErrorAction SilentlyContinue)){
     $script:miss++
     if($script:miss -ge 5){Show-Interrupted}
   }else{$script:miss=0}
 }
}
$timer=New-Object System.Windows.Forms.Timer
$dismiss=New-Object System.Windows.Forms.Timer
$dismiss.Interval=2500
$dismiss.Add_Tick({$dismiss.Stop();$form.Close()})
$script:announced=$false
function Place-Window {
 $area=[System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position).WorkingArea
 try{
  $owner=[System.Diagnostics.Process]::GetProcessById([int]$j.pid)
  $handle=$owner.MainWindowHandle
  if($handle -ne [IntPtr]::Zero){$area=[System.Windows.Forms.Screen]::FromHandle($handle).WorkingArea}
 }catch{}
 $form.Location=New-Object System.Drawing.Point(($area.Left+[Math]::Max(0,[int](($area.Width-$form.Width)/2))),($area.Top+[Math]::Max(0,[int](($area.Height-$form.Height)/2))))
}
$timer.Interval=500
$timer.Add_Tick({
 if($form.Visible -and $form.IsHandleCreated -and $form.WindowState -ne 'Minimized'){
  $area=[System.Windows.Forms.Screen]::FromControl($form).WorkingArea
  if(!$area.IntersectsWith($form.Bounds)){Place-Window}
  if(!$script:announced -and $form.TopMost -and $area.Contains($form.Bounds)){
   $form.Refresh()
   try{
    [IO.File]::WriteAllText($j.uiReady,(@{nonce=$j.nonce;visible=$true;onScreen=$true;topMost=$true;processId=$PID;windowHandle=$form.Handle.ToInt64()}|ConvertTo-Json -Compress),[System.Text.UTF8Encoding]::new($false))
    $script:announced=$true
   }catch{}
  }
 }
 Read-Result
})
$form.Add_Shown({
 Place-Window
 $form.TopMost=$true
 $form.Activate()
 $form.Refresh()
 Read-Result;if(!$script:finished){$timer.Start()}
})
$form.Add_FormClosing({
 if(!$script:finished){
   $answer=[System.Windows.Forms.MessageBox]::Show($t[15],$t[0],[System.Windows.Forms.MessageBoxButtons]::OKCancel,[System.Windows.Forms.MessageBoxIcon]::Information)
   if($answer -ne [System.Windows.Forms.DialogResult]::OK){$_.Cancel=$true}
 }
})
[void]$form.ShowDialog()
$timer.Stop();$timer.Dispose();$dismiss.Dispose();$form.Dispose()
`;
module.exports={WINDOWS_PROGRESS_SCRIPT};
