// Safety rules for commands. Self-update is NOT allowed to change this file.
// There is no "ok" verdict: every AI command needs careful approval. 'block' is for
// clearly destructive commands, 'danger' for ones that change/delete/download, and
// 'caution' for everything else (still shown in full, still needs a yes).
const BLOCK = /\bformat(\.com)?\s+[a-z]:|format-volume|clear-disk|\bdiskpart\b|cipher\s+\/w|vssadmin\s+delete|wbadmin\s+delete|\bbcdedit\b|disablerealtimemonitoring|set-mppreference[^&|]*-disable|-encodedcommand|\s-enc\s|\s-e\s+[a-z0-9+/=]{20,}|invoke-expression|\biex\b|downloadstring|frombase64string|(rd|rmdir|del|erase|remove-item)\b[^&|]*\b[a-z]:\\?(\*|windows|users)?\\?(\s|"|'|$|\*)|\brm\s+-[a-z]*r[a-z]*\s+(\/|~|[a-z]:\\?(\s|$|\*))|\bmkfs\b|\bdd\s+[^&|]*\bof=\/dev\//i;
const DANGER = /\b(del|erase|rd|rmdir|remove-item|rm|move|ren|rename-item|reg\s+(add|delete|import)|shutdown|restart-computer|stop-service|sc(\.exe)?\s+(delete|stop|config|create)|net\s+(user|localgroup|stop|start|share)|netsh|set-executionpolicy|uninstall|taskkill|stop-process|schtasks|takeown|icacls|attrib|curl|wget|invoke-webrequest|invoke-restmethod|iwr|irm|bitsadmin|start-bitstransfer|certutil\s+[^&|]*-urlcache|aria2c|downloadfile|net\.webclient|wmic\b[^&|]*\bdelete\b|powershell|pwsh|cmd(\.exe)?\s+\/c|start-process|runas)\b/i;
// deleting through an interpreter (python -c "...os.remove...", node -e "fs.rm...") is still deleting
const INTERP_DELETE = /\b(python3?|node|perl|ruby|php|powershell|pwsh)\b[^&|]*\b(rmtree|os\.remove|os\.unlink|os\.rmdir|fs\.rm|rmsync|unlinksync|rmdirsync|file\.delete|unlink\s*\(|remove-item|shutil\.)/i;
function verdict(c) {
  // undo simple disguises before judging: cmd carets (d^el), PowerShell backticks,
  // and quotes stuck inside a word ('de'l')
  const s = String(c || '').replace(/[\^`]/g, '').replace(/(?<=[a-z])["'](?=[a-z])/gi, '');
  if (!s.trim()) return 'block';
  return BLOCK.test(s) ? 'block' : (DANGER.test(s) || INTERP_DELETE.test(s)) ? 'danger' : 'caution';
}
const CHECKS = {
  info: { name: 'PC information', cmd: 'Get-CimInstance Win32_OperatingSystem | Format-List Caption,Version,LastBootUpTime,TotalVisibleMemorySize,FreePhysicalMemory' },
  disk: { name: 'Disk space', cmd: 'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Format-Table DeviceID,@{n="SizeGB";e={[int]($_.Size/1GB)}},@{n="FreeGB";e={[int]($_.FreeSpace/1GB)}}' },
  apps: { name: 'Heavy programs', cmd: 'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 12 Name,@{n="MemoryMB";e={[int]($_.WorkingSet64/1MB)}},CPU | Format-Table' },
  net: { name: 'Internet check', cmd: 'Test-NetConnection 8.8.8.8 | Format-List PingSucceeded,InterfaceAlias' },
  errors: { name: 'Recent Windows errors', cmd: 'Get-WinEvent -FilterHashtable @{LogName="System";Level=1,2} -MaxEvents 10 | Format-List TimeCreated,ProviderName,Message' },
  services: { name: 'Stopped auto services', cmd: 'Get-Service | Where-Object {$_.StartType -eq "Automatic" -and $_.Status -ne "Running"} | Format-Table Name,DisplayName' }
};
module.exports = { verdict, CHECKS };
