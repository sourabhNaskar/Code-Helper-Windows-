// Claude-Red integration for Code Helper.
// All upstream skill documents are bundled for reference and discovery.
// Only defensive profiles are auto-selected into assistant prompts.
const fs = require('fs');
const path = require('path');
const catalogue = require('./security-skills/manifest.json');
const PAUSED = true; // Temporarily disable Claude-Red prompt injection pending security review.
const ENABLED = new Set(["offensive-api-security","offensive-bug-identification","offensive-crash-analysis","offensive-mitigations","offensive-windows-boundaries","offensive-windows-mitigations","offensive-reporting","offensive-fuzzing-course","offensive-vuln-classes","offensive-mobile","offensive-iot","offensive-tls-attacks","offensive-crypto-attacks"]);
const TERMS = /\b(security|secure|vulnerabilit|cve|audit|pentest|penetration test|bug bounty|owasp|api|tls|crypto|fuzz|crash|mitigation|hardening|mobile security|iot security|red team|report)\b/i;
function pick(text) {
  if (PAUSED) return [];
  const value = String(text || '');
  if (!TERMS.test(value)) return [];
  return catalogue.skills.filter(s => ENABLED.has(s.name) &&
    (new RegExp(s.name.replace(/^offensive-/, '').replace(/-/g, '|'), 'i').test(value) ||
     new RegExp(s.category.replace(/-/g, '|'), 'i').test(value) ||
     /security|secure|vulnerabilit|cve|audit|pentest|penetration test|bug bounty|owasp|hardening|report/i.test(value)
    )).slice(0, 4);
}
function prompt(skills) {
  if (!skills.length) return '';
  const lines = skills.map(s => '- ' + s.name + ' (' + s.category + '): ' + s.description.slice(0, 260));
  return '\n\nClaude-Red defensive reference profiles:\n' + lines.join('\n') +
    '\nUse these only for defensive review, secure design, vulnerability explanation, remediation, and controlled learning labs. ' +
    'Before any active test, require the user to identify assets they own or have written permission to test and define scope. ' +
    'Do not provide credential theft, phishing deployment, persistence, stealth/evasion, malware, keylogging, destructive actions, data exfiltration, or unauthorized access instructions. ' +
    'Never execute tools or commands without the app approval flow.';
}
function list() {
  return catalogue.skills.map(({name,category,description,path:sourcePath}) => ({
    name, category, description, sourcePath,
    bundledPath: 'security-skills/library/' + sourcePath.replace(/^Skills\//, ''),
    enabled: !PAUSED && ENABLED.has(name)
  }));
}
function get(name) {
  const skill = catalogue.skills.find(s => s.name === String(name || ''));
  if (!skill) return { error: 'Unknown skill.' };
  const file = path.join(__dirname, 'security-skills', 'library', skill.path.replace(/^Skills\//, ''));
  try { return { name: skill.name, category: skill.category, content: fs.readFileSync(file, 'utf8') }; }
  catch { return { error: 'Skill document is missing from this installation.' }; }
}
module.exports = { pick, prompt, list, get, paused: PAUSED, version: catalogue.version, license: catalogue.license };
