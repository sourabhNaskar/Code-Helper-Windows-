// Agent team: each helper has one job and asks for an AI that no other agent has used yet.
const BEFORE = [
  // Plan first: the Planner always goes before the Coder, and you see its plan
  { role: 'Planner', sys: 'You are the Planner. Plan first: state the goal in one line, list the files needed, then at most 6 small ordered steps, each with how to check it, and the likely mistakes. No code.' },
  { role: 'Designer', skill: 'Screen design', sys: 'You are the Designer. In at most 6 short lines describe the screen: layout, colours, buttons and messages. No code.' },
  { role: 'Accounts', skill: 'Money and accounts', sys: 'You are the Accounts expert. In at most 6 short lines give the formulas, the values the user must type in, and rounding rules. Never guess a rate. No code.' },
  { role: 'Office writer', skill: 'Office work', sys: 'You are the Office writer. In at most 6 short lines give the wording and fields needed, with [blanks]. Never invent a rule or order number. No code.' }
];
const REVIEWER = 'You are the Reviewer. Look for real bugs, missing parts and unsafe code. If you find any, send each corrected file COMPLETE between === FILE: name === and === END === lines. If all is good, send no files. Finish with one short sentence.';
const TESTER = 'You are the Tester. Write at most 4 short numbered steps the user can follow to test this app, including one wrong or empty input. No code. Do not claim you ran anything.';
// only the helpers this job needs, so free limits are not wasted
const before = skills => BEFORE.filter(a => !a.skill || (Array.isArray(skills) && skills.some(s => s && s.name === a.skill)));
// AIs not used yet come first; used ones stay as a fallback
const order = (ids, taken) => { const list = Array.isArray(ids) ? ids : [], used = taken instanceof Set ? taken : new Set(taken || []); return [...list.filter(x => !used.has(x)), ...list.filter(x => used.has(x))]; };
module.exports = { before, order, REVIEWER, TESTER };
