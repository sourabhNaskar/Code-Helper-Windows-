const test = require('node:test');
const assert = require('node:assert/strict');
const cyber = require('../cybersecurity-tools');

test('catalogue exposes ten tools with explicit operating modes', () => {
  const list = cyber.list();
  assert.equal(list.length, 10);
  assert.equal(new Set(list.map(x => x.id)).size, 10);
  assert.ok(list.every(x => x.purpose && x.installer && x.mode));
});

test('target policy allows loopback and RFC1918 IPv4 only', () => {
  for (const ip of ['127.0.0.1', '10.0.0.2', '172.16.0.1', '172.31.255.254', '192.168.1.10', '169.254.1.2']) assert.equal(cyber.allowedTarget(ip), true, ip);
  for (const ip of ['8.8.8.8', '172.32.0.1', '192.0.2.1', 'example.com', 'localhost.evil', '192.168.1.1/path']) assert.equal(cyber.allowedTarget(ip), false, ip);
  assert.equal(cyber.allowedTarget('localhost'), true);
});

test('URL normalisation rejects public hosts and non-http protocols', () => {
  assert.match(cyber.targetUrl('192.168.1.10'), /^http:\/\//);
  assert.throws(() => cyber.targetUrl('https://example.com'), /private\/local/);
  assert.throws(() => cyber.targetUrl('ftp://127.0.0.1'), /Only HTTP/);
});

test('network scans are restricted and use bounded command arguments', () => {
  const nmap = cyber.commandFor('nmap', null, '192.168.1.10');
  assert.equal(nmap.exe, 'nmap');
  assert.ok(nmap.args.includes('--top-ports'));
  assert.ok(nmap.args.includes('100'));
  assert.equal(nmap.args.at(-1), '192.168.1.10');
  assert.throws(() => cyber.commandFor('nmap', null, '8.8.8.8'), /permitted local\/private/);
  const nuclei = cyber.commandFor('nuclei', null, '127.0.0.1');
  assert.ok(nuclei.args.includes('2'));
  assert.ok(nuclei.args.includes('medium'));
});

test('project scanners use the selected local folder and no shell command', () => {
  const folder = process.cwd();
  assert.deepEqual(cyber.commandFor('semgrep', folder).args.slice(0, 4), ['scan', '--config', 'auto', '--json']);
  assert.equal(cyber.commandFor('gitleaks', folder).args[0], 'detect');
  assert.equal(cyber.commandFor('trivy', folder).args[0], 'fs');
  assert.throws(() => cyber.commandFor('semgrep', null), /Choose a project folder/);
});

test('SQLmap is catalogue-only and arbitrary tool ids are rejected', () => {
  assert.throws(() => cyber.commandFor('sqlmap', process.cwd(), '127.0.0.1'), /automated active testing is disabled/);
  assert.throws(() => cyber.installFor('powershell'), /Unknown security tool/);
  assert.equal(cyber.displayCommand({ exe: 'nmap', args: ['-sV', '192.168.1.10'] }), 'nmap -sV 192.168.1.10');
});
