// Safety rules for commands. Self-update is NOT allowed to change this file.
const BLOCK = /\bformat(\.com)?\s+[a-z]:|format-volume|clear-disk|\bdiskpart\b|cipher\s+\/w|vssadmin\s+delete|\bbcdedit\b|disablerealtimemonitoring|-encodedcommand|\s-enc\s|invoke-expression|\biex\b|(rd|rmdir|del|erase|remove-item)\b[^&|]*\b[a-z]:\\?(\*|windows|users)?\\?(\s|"|'|$)/i;
const DANGER = /\b(del|erase|rd|rmdir|remove-item|rm|reg\s+(add|delete)|shutdown|restart-computer|stop-service|sc(\.exe)?\s+(delete|stop|config)|net\s+(user|localgroup|stop)|netsh|set-executionpolicy|uninstall|taskkill|stop-process|schtasks|takeown|icacls|curl|wget|invoke-webrequest)\b/i;
const verdict = c => BLOCK.test(c) ? 'block' : DANGER.test(c) ? 'danger' : 'ok';
const CHECKS = {
  info: { name: 'PC information', cmd: 'Get-CimInstance Win32_OperatingSystem | Format-List Caption,Version,LastBootUpTime,TotalVisibleMemorySize,FreePhysicalMemory' },
  disk: { name: 'Disk space', cmd: 'Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | Format-Table DeviceID,@{n="SizeGB";e={[int]($_.Size/1GB)}},@{n="FreeGB";e={[int]($_.FreeSpace/1GB)}}' },
  apps: { name: 'Heavy programs', cmd: 'Get-Process | Sort-Object WorkingSet64 -Descending | Select-Object -First 12 Name,@{n="MemoryMB";e={[int]($_.WorkingSet64/1MB)}},CPU | Format-Table' },
  net: { name: 'Internet check', cmd: 'Test-NetConnection 8.8.8.8 | Format-List PingSucceeded,InterfaceAlias' },
  errors: { name: 'Recent Windows errors', cmd: 'Get-WinEvent -FilterHashtable @{LogName="System";Level=1,2} -MaxEvents 10 | Format-List TimeCreated,ProviderName,Message' },
  services: { name: 'Stopped auto services', cmd: 'Get-Service | Where-Object {$_.StartType -eq "Automatic" -and $_.Status -ne "Running"} | Format-Table Name,DisplayName' }
};
module.exports = { verdict, CHECKS };
