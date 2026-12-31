// Greeting and news. Uses Google News headlines: no key and no AI requests.
let app = null, ipcMain = null;
try { ({ app, ipcMain } = require('electron')); } catch {} // absent under plain node (tests)
const fs = require('fs'), path = require('path');
// only these fixed searches are ever sent out, never the user's own words
const TOPICS = [
  { name: 'AI tools', q: 'free AI tools', re: /\b(ai|api|gemini|claude|chatgpt|groq|agent)\b/gi },
  { name: 'Coding', q: 'programming apps developers', re: /\b(code|coding|app|html|python|javascript|bug|website)\b/gi },
  { name: 'Finance and accounts', q: 'India finance accounts GST', re: /\b(gst|finance|accounts?|budget|tax|itr|gpf|salary)\b/gi },
  { name: 'Government office', q: 'West Bengal government employees', re: /\b(office|government|govt|department|pension|leave|da)\b/gi },
  { name: 'Markets', q: 'Indian stock market mutual funds', re: /\b(stocks?|shares?|mutual fund|sip|nifty|sensex|invest\w*)\b/gi },
  { name: 'PC and gaming', q: 'PC hardware gaming', re: /\b(windows|pc|laptop|gpu|gaming|game)\b/gi }
];
const LUCKY = ['science discovery', 'India space ISRO', 'health tips research', 'Kolkata city', 'gadgets launch India'];
const SKIP = /\b(court|verdict|legal\w*|bail|murder|rape|arrest\w*|killed|dead)\b/i;
const read = f => { try { return fs.readFileSync(path.join(app.getPath('userData'), f), 'utf8'); } catch { return ''; } };

// chats.json may be old, hand-edited or half-written: keep only usable entries
function cleanChats(value) {
  if (!Array.isArray(value)) return [];
  return value.filter(c => c && typeof c === 'object' && !Array.isArray(c)).map(c => ({
    id: c.id,
    title: typeof c.title === 'string' ? c.title : 'Chat',
    updated: Number.isFinite(c.updated) ? c.updated : undefined,
    msgs: (Array.isArray(c.msgs) ? c.msgs : [])
      .filter(m => m && typeof m === 'object' && typeof m.content === 'string')
      .map(m => ({ role: m.role, content: m.content }))
  }));
}
const chats = () => { try { return cleanChats(JSON.parse(read('chats.json'))); } catch { return []; } };

function interests() {
  const text = chats().slice(0, 30).flatMap(c => c.msgs.filter(m => m.role === 'user').map(m => m.content)).join(' ') + ' ' + read('memory.txt');
  const ranked = TOPICS.map(t => ({ ...t, n: (text.match(t.re) || []).length })).sort((a, b) => b.n - a.n || Math.random() - .5);
  return ranked.slice(0, 2);
}
const decode = s => String(s ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&#(\d+);/g, (_, n) => +n <= 0x10ffff ? String.fromCodePoint(+n) : '').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
async function headlines(q) {
  const r = await fetch('https://news.google.com/rss/search?q=' + encodeURIComponent(q + ' when:3d') + '&hl=en-IN&gl=IN&ceid=IN:en', { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('News error ' + r.status);
  return [...(await r.text()).matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?<link>([\s\S]*?)<\/link>/g)]
    .map(m => ({ title: decode(m[1]), link: decode(m[2].trim()) }))
    .filter(x => x.link.startsWith('https://news.google.com/') && !SKIP.test(x.title));
}
// one news fetch at a time: today() in the page can be retriggered while it runs
let newsInFlight = null;
function today() {
  if (newsInFlight) return newsInFlight;
  newsInFlight = (async () => {
    const picks = [...interests(), { name: 'Something random', q: LUCKY[Math.floor(Math.random() * LUCKY.length)] }];
    const all = await Promise.all(picks.map(async t => {
      try { const list = await headlines(t.q); return { name: t.name, items: list.sort(() => Math.random() - .5).slice(0, 2) }; }
      catch { return { name: t.name, items: [] }; }
    }));
    return all.filter(t => t.items.length);
  })().finally(() => { newsInFlight = null; });
  return newsInFlight;
}

if (ipcMain && app) {
  // unfinished work: chats from the last 2 days are running, older ones are left
  ipcMain.handle('projects', () => {
    const list = chats().map(c => ({ id: c.id, title: c.title, days: Math.floor((Date.now() - (c.updated || (Number.isFinite(c.id) ? c.id : Date.now()))) / 86400000) }));
    return { running: list.filter(c => c.days < 2).slice(0, 2), left: list.filter(c => c.days >= 2).sort(() => Math.random() - .5).slice(0, 3) };
  });
  ipcMain.handle('greet', () => {
    const now = new Date(), h = now.getHours();
    const name = read('memory.txt').match(/my name is (\p{L}+)/iu)?.[1];
    return `Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}${name ? ', ' + name : ''}! Today is ${now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}.`;
  });
  ipcMain.handle('news', () => today());
}
module.exports = { cleanChats, decode, today };
