'use strict';

const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

const TOOLS = [
  { id: 'nmap', name: 'Nmap', category: 'Network', executable: 'nmap.exe', winget: 'Insecure.Nmap', purpose: 'Discover ports and services on one authorised private lab host.', mode: 'scan' },
  { id: 'zap', name: 'OWASP ZAP', category: 'Web', executable: 'zap.exe', winget: 'ZAP.ZAP', purpose: 'Run a passive baseline assessment against a local/private web app.', mode: 'scan' },
  { id: 'burp', name: 'Burp Suite Community', category: 'Web', executable: 'BurpSuiteCommunity.exe', winget: 'PortSwigger.BurpSuite.Community', purpose: 'Open the web testing proxy for manual, scoped assessment.', mode: 'launch' },
  { id: 'wireshark', name: 'Wireshark', category: 'Network', executable: 'Wireshark.exe', winget: 'WiresharkFoundation.Wireshark', purpose: 'Open packet analysis. Capture only traffic you are authorised to inspect.', mode: 'launch' },
  { id: 'semgrep', name: 'Semgrep', category: 'Code', executable: 'semgrep.exe', python: ['-m', 'pip', 'install', '--user', 'semgrep'], purpose: 'Scan the selected project source code for security patterns.', mode: 'project' },
  { id: 'gitleaks', name: 'Gitleaks', category: 'Code', executable: 'gitleaks.exe', winget: 'Gitleaks.Gitleaks', purpose: 'Find accidentally committed secrets in the selected project.', mode: 'project' },
  { id: 'trivy', name: 'Trivy', category: 'Code', executable: 'trivy.exe', winget: 'AquaSecurity.Trivy', purpose: 'Check a selected project for vulnerable dependencies, secrets and misconfiguration.', mode: 'project' },
  { id: 'mobsf', name: 'MobSF', category: 'Mobile', executable: 'docker.exe', winget: 'Docker.DockerDesktop', purpose: 'Prepare the MobSF container workflow for APK analysis.', mode: 'manual' },
  { id: 'nuclei', name: 'Nuclei', category: 'Web', executable: 'nuclei.exe', winget: 'ProjectDiscovery.Nuclei', purpose: 'Run low-rate, low-severity template checks against one authorised private lab host.', mode: 'scan' },
  { id: 'sqlmap', name: 'SQLmap', category: 'Web', executable: 'sqlmap.py', purpose: 'Manual only: keep available for controlled SQL injection learning; Code Helper never runs it and automated exploitation is not enabled.', mode: 'manual', manualOnly: true }
];

// cheap installed check: look for the executable on PATH (and the bare name)
function isInstalled(executable, env = process.env) {
  const dirs = String(env.PATH || env.Path || '').split(path.delimiter).filter(Boolean);
  const names = [...new Set([executable, executable.replace(/\.(exe|py)$/i, '')])];
  return dirs.some(dir => names.some(name => { try { return fs.existsSync(path.join(dir, name)); } catch { return false; } }));
}

function list() {
  return TOOLS.map(({ id, name, category, executable, winget, python, purpose, mode, manualOnly }) => ({
    id, name, category, executable, installer: winget ? 'winget' : python ? 'python-pip' : 'manual',
    installed: isInstalled(executable), purpose, mode, manualOnly: !!manualOnly
  }));
}

function privateIPv4(ip) {
  const p = ip.split('.').map(Number);
  return p[0] === 10 || p[0] === 127 ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 169 && p[1] === 254);
}
function allowedTarget(input) {
  const value = String(input || '').trim();
  if (!value || value.length > 255 || /[\s/@?#\\]/.test(value)) return false;
  const raw = value.replace(/^https?:\/\//i, '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  if (net.isIP(raw) === 4) return privateIPv4(raw);
  if (net.isIP(raw) === 6) return raw === '::1' || /^f[cd]/i.test(raw) || /^fe[89ab]/i.test(raw);
  return raw.toLowerCase() === 'localhost';
}

function targetUrl(input) {
  const value = String(input || '').trim();
  const url = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : 'http://' + value;
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('Only HTTP or HTTPS lab URLs are accepted.');
  if (!allowedTarget(parsed.hostname)) throw new Error('Target must be localhost or a private/local IP address (RFC1918, loopback or link-local). Public hosts are blocked.');
  return parsed.toString();
}

function commandFor(id, folder, target) {
  const tool = TOOLS.find(x => x.id === id);
  if (!tool) throw new Error('Unknown security tool.');
  if (tool.mode === 'project') {
    if (!folder || !path.isAbsolute(folder)) throw new Error('Choose a project folder first.');
    if (id === 'semgrep') return { exe: 'semgrep', args: ['scan', '--config', 'auto', '--json', '--quiet', folder] };
    if (id === 'gitleaks') return { exe: 'gitleaks', args: ['dir', folder, '--redact', '--report-format', 'json'] };
    if (id === 'trivy') return { exe: 'trivy', args: ['fs', '--scanners', 'vuln,misconfig,secret', '--severity', 'CRITICAL,HIGH,MEDIUM', '--format', 'json', folder] };
  }
  if (tool.mode === 'scan') {
    const scopedUrl = targetUrl(target);
    const host = new URL(scopedUrl).hostname;
    if (id === 'nmap') return { exe: 'nmap', args: ['-sV', '-T3', '--top-ports', '100', '--host-timeout', '60s', host] };
    if (id === 'zap') return { exe: 'zap.exe', args: ['-cmd', '-quickurl', scopedUrl, '-quickprogress', '-config', 'connection.followredirects=false'] };
    if (id === 'nuclei') return { exe: 'nuclei', args: ['-u', scopedUrl, '-severity', 'info,low,medium', '-rate-limit', '2', '-concurrency', '1', '-timeout', '5', '-retries', '0', '-disable-redirects', '-disable-update-check'] };
  }
  if (tool.mode === 'launch') return { exe: tool.executable, args: [] };
  if (id === 'mobsf') return { exe: 'docker', args: ['pull', 'opensecurity/mobile-security-framework-mobsf:latest'] };
  throw new Error('This tool is available for guided/manual use only; automated active testing is disabled.');
}

function installFor(id) {
  const tool = TOOLS.find(x => x.id === id);
  if (!tool) throw new Error('Unknown security tool.');
  if (tool.winget) return { exe: 'winget', args: ['install', '--exact', '--id', tool.winget, '--accept-source-agreements', '--accept-package-agreements', '--silent'] };
  if (tool.python) return { exe: 'py', args: tool.python.slice() };
  throw new Error('No automatic installer is configured. Use the official project installation guide.');
}

function displayCommand(command) {
  return [command.exe, ...command.args].map(x => /[\s"]/g.test(x) ? '"' + x.replace(/"/g, '\\"') + '"' : x).join(' ');
}

module.exports = { list, isInstalled, allowedTarget, targetUrl, commandFor, installFor, displayCommand, TOOLS };
