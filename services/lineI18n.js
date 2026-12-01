// ============================================================
// lineI18n.js — Thai / English for every LINE message
//
// The bot builds its messages in Thai. For people who chose English,
// translateLineMessage() rewrites the finished message just before it is
// sent, using the Thai → English dictionary in lineI18n.en.json:
//   1. whole-string matches ("ตารางสอบ" → "Exam schedule")
//   2. templates with slots ("อีก {0} วัน" → "in {0} days"), slots translated too
//   3. pieces split on " · ", " | " and new lines, then dates, times and units
// What people typed themselves (task titles, notes, event names) is wrapped
// with userText() and never translated. Button commands (action.text, postback
// data, links) are never changed, so every button still works in both languages.
// ============================================================
'use strict';

const DICT = require('./lineI18n.en.json');

const THAI = /[฀-๿]/;
const MARK = '⁣'; // invisible separator around user-typed text
const LEADING_EMOJI = /^(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{2600}-\u{27BF}][\u{FE0F}\u{200D}\u{20E3}\p{Extended_Pictographic}]*\s*)+/u;

// ─── dictionary indexes ───────────────────────────────────────
const exact = new Map();
const templates = [];
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

for (const [th, en] of Object.entries(DICT)) {
  if (/\{\d\}/.test(th)) {
    addTemplate(th.trim(), en);
    // also without a leading emoji, so "⚡ ⏰ อีก…" still finds the "⏰ อีก…" template
    const bare = th.trim().replace(LEADING_EMOJI, '');
    if (bare !== th.trim() && /^\S/.test(bare)) addTemplate(bare, en.trim().replace(LEADING_EMOJI, ''));
  } else {
    const key = th.trim();
    exact.set(key, en.trim());
    const bare = key.replace(LEADING_EMOJI, '');
    if (bare !== key && !exact.has(bare)) exact.set(bare, en.trim().replace(LEADING_EMOJI, ''));
  }
}

function addTemplate(th, en) {
  {
    const parts = th.split(/(\{\d\})/);
    const literal = parts.filter(p => !/^\{\d\}$/.test(p)).join('');
    if (!THAI.test(literal)) return;
    // a slot may not run across a line break or a " · " unless the template itself has one,
    // so short templates like "{0} นาที" can't swallow a whole multi-line message
    const forbid = [];
    if (!literal.includes('\n')) forbid.push('\\n');
    if (!literal.includes('·')) forbid.push('·');
    const slotRe = forbid.length ? `((?:(?!${forbid.join('|')})[\\s\\S])*?)` : '([\\s\\S]*?)';
    const slots = [];
    const src = parts.map(p => {
      const m = p.match(/^\{(\d)\}$/);
      if (m) { slots.push(+m[1]); return slotRe; }
      return escapeRe(p);
    }).join('');
    templates.push({ re: new RegExp(`^${src}$`), slots, en: en.trim(), weight: literal.replace(/\s/g, '').length });
  }
}
templates.sort((a, b) => b.weight - a.weight || b.slots.length - a.slots.length);

// ─── dates, times and small words that appear inside generated text ───
const MONTHS = { 'ม.ค.': 'Jan', 'ก.พ.': 'Feb', 'มี.ค.': 'Mar', 'เม.ย.': 'Apr', 'พ.ค.': 'May', 'มิ.ย.': 'Jun', 'ก.ค.': 'Jul', 'ส.ค.': 'Aug', 'ก.ย.': 'Sep', 'ต.ค.': 'Oct', 'พ.ย.': 'Nov', 'ธ.ค.': 'Dec',
  'มกราคม': 'January', 'กุมภาพันธ์': 'February', 'มีนาคม': 'March', 'เมษายน': 'April', 'พฤษภาคม': 'May', 'มิถุนายน': 'June', 'กรกฎาคม': 'July', 'สิงหาคม': 'August', 'กันยายน': 'September', 'ตุลาคม': 'October', 'พฤศจิกายน': 'November', 'ธันวาคม': 'December' };
const PHRASES = {
  ...MONTHS,
  'วันอาทิตย์': 'Sunday', 'วันจันทร์': 'Monday', 'วันอังคาร': 'Tuesday', 'วันพุธ': 'Wednesday', 'วันพฤหัสบดี': 'Thursday', 'วันศุกร์': 'Friday', 'วันเสาร์': 'Saturday',
  'อาทิตย์': 'Sun', 'จันทร์': 'Mon', 'อังคาร': 'Tue', 'พุธ': 'Wed', 'พฤหัสบดี': 'Thu', 'พฤหัส': 'Thu', 'ศุกร์': 'Fri', 'เสาร์': 'Sat',
  'อา.': 'Sun', 'จ.': 'Mon', 'อ.': 'Tue', 'พ.': 'Wed', 'พฤ.': 'Thu', 'ศ.': 'Fri', 'ส.': 'Sat',
  'พรุ่งนี้/Tomorrow': 'tomorrow', 'พรุ่งนี้': 'tomorrow', 'วันนี้': 'today',
  'ที่นั่ง': 'Seat', 'ห้อง': 'Room', 'นาที': 'min', 'ชม.': 'hr', 'ไฟล์': 'file(s)', 'รายการ': 'item(s)',
  'สอบ': 'Exam', 'วิชา': 'course(s)', 'คาบ': 'class(es)', 'กิจกรรม': 'activities', 'นก.': 'cr.'
};
const phraseRe = new RegExp(`(?<![\\u0E00-\\u0E7F])(${Object.keys(PHRASES).sort((a, b) => b.length - a.length).map(escapeRe).join('|')})(?![\\u0E00-\\u0E7F])`, 'g');
const monthTokens = Object.keys(MONTHS).filter(k => k.includes('.')).map(escapeRe).join('|');

function phrasePass(s) {
  return s
    // "24 พ.ย. 2569" → "24 Nov 2026" (Buddhist year)
    .replace(new RegExp(`(\\d{1,2})\\s*(${monthTokens})\\s*(25\\d\\d)`, 'g'), (_, d, m, y) => `${d} ${MONTHS[m]} ${+y - 543}`)
    // "13:00 น." → "13:00"
    .replace(/(\d{1,2}[:.]\d{2})\s*น\.(?![฀-๿])/g, '$1')
    .replace(phraseRe, m => PHRASES[m]);
}

// ─── core ─────────────────────────────────────────────────────
function core(s, depth = 0) {
  if (!s || !THAI.test(s) || depth > 6) return s;
  const lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0];
  const t = s.trim();

  const hit = exact.get(t) || exact.get(t.replace(LEADING_EMOJI, ''));
  if (hit !== undefined) {
    const emoji = exact.has(t) ? '' : (t.match(LEADING_EMOJI) || [''])[0];
    return lead + emoji + hit + tail;
  }

  const emojiPrefix = (t.match(LEADING_EMOJI) || [''])[0];
  const bareT = t.slice(emojiPrefix.length);
  for (const tp of templates) {
    const m = t.match(tp.re) || (emojiPrefix && bareT.match(tp.re));
    if (!m) continue;
    let out = tp.en;
    tp.slots.forEach((slot, i) => { out = out.split(`{${slot}}`).join(core(m[i + 1], depth + 1)); });
    const prefix = t.match(tp.re) ? '' : emojiPrefix;
    return lead + prefix + out + tail;
  }

  for (const sep of ['\n', ' · ', ' | ', ' • ', ' — ']) {
    if (t.includes(sep)) {
      return lead + t.split(sep).map(p => core(p, depth + 1)).join(sep) + tail;
    }
  }
  // "(ส่งพรุ่งนี้)" inside a line: translate each outermost bracket on its own
  const unbracketed = translateBrackets(t, depth);
  if (unbracketed !== t) {
    return lead + (THAI.test(stripBrackets(unbracketed)) ? core(unbracketed, depth + 1) : unbracketed) + tail;
  }
  // "Heading: rest" → translate both sides
  const colon = t.indexOf(': ');
  if (colon > 0) return lead + core(t.slice(0, colon), depth + 1) + ': ' + core(t.slice(colon + 2), depth + 1) + tail;
  return lead + phrasePass(t) + tail;
}

// Outermost (...) groups that contain Thai, translated as their own phrase
function translateBrackets(t, depth) {
  let out = '', level = 0, start = -1;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '(') { if (level === 0) start = i; level++; continue; }
    if (ch === ')' && level > 0) {
      level--;
      if (level === 0) {
        const inner = t.slice(start + 1, i);
        out += '(' + (THAI.test(inner) ? core(inner, depth + 1) : inner) + ')';
        start = -1;
      }
      continue;
    }
    if (level === 0) out += ch;
  }
  if (level > 0) return t; // unbalanced: leave as is
  return out;
}

function stripBrackets(t) {
  let out = '', level = 0;
  for (const ch of t) {
    if (ch === '(') { level++; continue; }
    if (ch === ')' && level > 0) { level--; continue; }
    if (level === 0) out += ch;
  }
  return out;
}

// User-typed text inside a string is swapped for a placeholder while translating
function translate(str) {
  if (typeof str !== 'string' || !str) return str;
  if (!str.includes(MARK)) return core(str);
  const saved = [];
  const masked = str.replace(new RegExp(`${MARK}([\\s\\S]*?)${MARK}`, 'g'), (_, inner) => {
    saved.push(inner);
    return `${saved.length - 1}`;
  });
  return core(masked).replace(/(\d+)/g, (_, i) => saved[+i]).split(MARK).join('');
}

function stripMarks(str) {
  return typeof str === 'string' && str.includes(MARK) ? str.split(MARK).join('') : str;
}

// Walk a LINE message; only visible text is touched (labels, text, altText, displayText)
function walk(node, fn) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) { node.forEach(n => walk(n, fn)); return; }
  for (const key of ['text', 'altText', 'label', 'displayText', 'title']) {
    // message actions keep action.text: it is the command the bot receives when tapped
    if (key === 'text' && node.type === 'message' && node.label !== undefined) continue;
    if (typeof node[key] === 'string') node[key] = fn(node[key]);
  }
  for (const [k, v] of Object.entries(node)) {
    if (v && typeof v === 'object' && k !== 'data' && k !== 'uri') walk(v, fn);
  }
}

/**
 * @param {object} message  a LINE message object (text or flex)
 * @param {'th'|'en'} lang
 */
function translateLineMessage(message, lang) {
  if (!message || typeof message !== 'object') return message;
  walk(message, lang === 'en' ? translate : stripMarks);
  return message;
}

// Mark text that the person typed so it is never translated
function userText(str) {
  if (str === undefined || str === null || str === '') return str;
  return `${MARK}${String(str)}${MARK}`;
}

module.exports = { translateLineMessage, translateText: translate, userText, stripMarks };
