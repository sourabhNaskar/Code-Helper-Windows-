// Claude-Red integration for Code Helper.
// The complete upstream catalogue is retained for discovery. Only defensive review,
// secure-development and controlled lab-learning profiles are enabled automatically.
// Active testing always requires an explicitly authorized, user-controlled scope.
const fs = require('fs');
const path = require('path');
const catalogue = require('./security-skills/manifest.json');
const ENABLED = new Set(["offensive-api-security","offensive-bug-identification","offensive-crash-analysis","offensive-mitigations","offensive-windows-boundaries","offensive-windows-mitigations","offensive-reporting","offensive-fuzzing-course","offensive-vuln-classes","offensive-mobile","offensive-iot","offensive-tls-attacks","offensive-crypto-attacks"]);
const TERMS = /\\b(security|secure|vulnerabilit|cve|audit|pentest|penetration test|bug bounty|owasp|api|tls|crypto|fuzz|crash|mitigation|hardening|mobile security|iot security|red team|report)\\b/i;
function pick(text) {
  if (!TERMS.test(String(text || ''))) return [];
  return catalogue.skills.filter(s => ENABLED.has(s.name) &&
    (new RegExp(s.name.replace(/^offensive-/, '').replace(/-/g, '|'), 'i').test(text) ||
     new RegExp(s.category.replace(/-/g, '|'), 'i').test(text) ||
     /security|secure|vulnerabilit|cve|audit|pentest|penetration test|bug bounty|owasp|hardening|report/i.test(text)
    )).slice(0, 4);
}
function prompt(skills) {
  if (!skills.length) return '';
  const lines = skills.map(s => '- ' + s.name + ' (' + s.category + '): ' + s.description.slice(0, 260));
  return '\\n\\nClaude-Red defensive reference profiles:\\n' + lines.join('\\n') +
    '\\nUse these only for defensive review, secure design, vulnerability explanation, remediation, and controlled learning labs. ' +
    'Before any active test, require the user to identify assets they own or have written permission to test and define scope. ' +
    'Do not provide credential theft, phishing deployment, persistence, stealth/evasion, malware, keylogging, destructive actions, data exfiltration, or unauthorized access instructions. ' +
    'Never execute tools or commands without the app approval flow.';
}
function list() { return catalogue.skills.map(({name,category,description}) => ({name,category,description,enabled:ENABLED.has(name)})); }
module.exports = { pick, prompt, list, version: catalogue.version, license: catalogue.license };
