// ============================================================
// dueDate.js — turn a typed deadline into a real date
//
// Task due dates are typed freely ("2/12", "5 ธ.ค.", "พรุ่งนี้",
// "ศุกร์ 17:00", "2026-12-05 23:59", "fri 5pm"). parseDueDate() reads
// them into { date: 'YYYY-MM-DD', time: 'HH:MM' | null }. Relative words
// (พรุ่งนี้, ศุกร์, tomorrow…) count from `baseDate`, the day the task was
// added, so a task saved on Monday as "ส่งพรุ่งนี้" is due on Tuesday even
// when it is read again later.
// ============================================================
'use strict';

const pad2 = n => String(n).padStart(2, '0');
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const THAI_MONTHS = [
  [/^(ม\.?\s?ค\.?|มค|มกรา(คม)?)$/, 1], [/^(ก\.?\s?พ\.?|กพ|กุมภา(พันธ์)?)$/, 2], [/^(มี\.?\s?ค\.?|มีค|มีนา(คม)?)$/, 3],
  [/^(เม\.?\s?ย\.?|เมย|เมษา(ยน)?)$/, 4], [/^(พ\.?\s?ค\.?|พค|พฤษภา(คม)?)$/, 5], [/^(มิ\.?\s?ย\.?|มิย|มิถุนา(ยน)?)$/, 6],
  [/^(ก\.?\s?ค\.?|กค|กรกฎา(คม)?)$/, 7], [/^(ส\.?\s?ค\.?|สค|สิงหา(คม)?)$/, 8], [/^(ก\.?\s?ย\.?|กย|กันยา(ยน)?)$/, 9],
  [/^(ต\.?\s?ค\.?|ตค|ตุลา(คม)?)$/, 10], [/^(พ\.?\s?ย\.?|พย|พฤศจิกา(ยน)?)$/, 11], [/^(ธ\.?\s?ค\.?|ธค|ธันวา(คม)?)$/, 12]
];
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const THAI_MONTH_TOKEN = '(ม\\.?\\s?ค\\.?|มค|มกรา(?:คม)?|ก\\.?\\s?พ\\.?|กพ|กุมภา(?:พันธ์)?|มี\\.?\\s?ค\\.?|มีค|มีนา(?:คม)?|เม\\.?\\s?ย\\.?|เมย|เมษา(?:ยน)?|พ\\.?\\s?ค\\.?|พค|พฤษภา(?:คม)?|มิ\\.?\\s?ย\\.?|มิย|มิถุนา(?:ยน)?|ก\\.?\\s?ค\\.?|กค|กรกฎา(?:คม)?|ส\\.?\\s?ค\\.?|สค|สิงหา(?:คม)?|ก\\.?\\s?ย\\.?|กย|กันยา(?:ยน)?|ต\\.?\\s?ค\\.?|ตค|ตุลา(?:คม)?|พ\\.?\\s?ย\\.?|พย|พฤศจิกา(?:ยน)?|ธ\\.?\\s?ค\\.?|ธค|ธันวา(?:คม)?)';

const TH_DAYS = [['อาทิตย์', 0], ['จันทร์', 1], ['อังคาร', 2], ['พุธ', 3], ['พฤหัสบดี', 4], ['พฤหัส', 4], ['ศุกร์', 5], ['เสาร์', 6]];
const EN_DAYS = [['sunday', 0], ['monday', 1], ['tuesday', 2], ['wednesday', 3], ['thursday', 4], ['friday', 5], ['saturday', 6],
  ['sun', 0], ['mon', 1], ['tue', 2], ['wed', 3], ['thu', 4], ['fri', 5], ['sat', 6]];

function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a, b) {
  return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
}

function validDate(y, m, d) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // e.g. 31/2
  return `${y}-${pad2(m)}-${pad2(d)}`;
}

// A day/month with no year: the next occurrence on or after the base date
// (a deadline is never months in the past), so "5/1" typed in December is next January.
function withYear(baseDate, m, d, y) {
  if (y) {
    if (y < 100) y += 2000;
    if (y > 2400) y -= 543; // Buddhist year
    return validDate(y, m, d);
  }
  const baseY = Number(baseDate.slice(0, 4));
  const thisYear = validDate(baseY, m, d);
  if (!thisYear) return null;
  return daysBetween(baseDate, thisYear) < -60 ? validDate(baseY + 1, m, d) : thisYear;
}

function parseTime(s) {
  let m = s.match(/(\d{1,2})[:.](\d{2})\s*(น\.?|am|pm)?/i);
  if (m) {
    let h = +m[1];
    const min = +m[2];
    if (/pm/i.test(m[3] || '') && h < 12) h += 12;
    if (/am/i.test(m[3] || '') && h === 12) h = 0;
    if (h <= 23 && min <= 59) return `${pad2(h)}:${pad2(min)}`;
  }
  if (/เที่ยงคืน|midnight/i.test(s)) return '23:59';
  if (/เที่ยง|noon/i.test(s)) return '12:00';
  m = s.match(/(\d{1,2})\s*(am|pm)\b/i);
  if (m) {
    let h = +m[1] % 12;
    if (/pm/i.test(m[2])) h += 12;
    return `${pad2(h)}:00`;
  }
  m = s.match(/บ่าย\s*(\d|สอง|สาม|สี่|ห้า)?\s*(โมง)?/);
  if (m) {
    const word = { 'สอง': 2, 'สาม': 3, 'สี่': 4, 'ห้า': 5 };
    const n = m[1] ? (word[m[1]] || +m[1]) : 1;
    return `${pad2(12 + n)}:00`;
  }
  m = s.match(/(\d)\s*ทุ่ม/);
  if (m) return `${pad2(18 + +m[1])}:00`;
  m = s.match(/(\d{1,2})\s*โมง\s*(เช้า|เย็น)?/);
  if (m) {
    let h = +m[1];
    if (m[2] === 'เย็น' && h <= 6) h += 12;
    return h <= 23 ? `${pad2(h)}:00` : null;
  }
  return null;
}

function nextWeekday(baseDate, target, forceNext) {
  const cur = new Date(baseDate + 'T00:00:00Z').getUTCDay();
  let diff = (target - cur + 7) % 7;
  if (forceNext) diff += 7;
  return addDays(baseDate, diff);
}

/**
 * @param {string} text      what the person typed as the due date
 * @param {string} baseDate  'YYYY-MM-DD' (Bangkok) of the day the task was added
 * @returns {{date: string, time: string|null}|null}
 */
function parseDueDate(text, baseDate) {
  if (!text || !baseDate) return null;
  const s = String(text).trim().toLowerCase();
  let date = null;
  let m;

  if ((m = s.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/))) date = validDate(+m[1], +m[2], +m[3]);
  else if ((m = s.match(/(?:^|[^\d:.])(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?(?![\d:])/))) date = withYear(baseDate, +m[2], +m[1], m[3] ? +m[3] : null);
  else if ((m = s.match(new RegExp(`(\\d{1,2})\\s*${THAI_MONTH_TOKEN}\\s*(\\d{2,4})?`)))) {
    const token = m[2].replace(/\s+/g, '');
    const month = (THAI_MONTHS.find(([re]) => re.test(token)) || [])[1];
    if (month) date = withYear(baseDate, month, +m[1], m[3] ? +m[3] : null);
  } else if ((m = s.match(/(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:\s*(\d{4}))?/)) ||
             (m = s.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2})(?:,?\s*(\d{4}))?/))) {
    const [dayPart, monPart] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    date = withYear(baseDate, EN_MONTHS.indexOf(monPart) + 1, +dayPart, m[3] ? +m[3] : null);
  } else if (/มะรืน|day after tomorrow/.test(s)) date = addDays(baseDate, 2);
  else if (/พรุ่งนี้|tomorrow|tmr/.test(s)) date = addDays(baseDate, 1);
  else if (/วันนี้|คืนนี้|today|tonight/.test(s)) date = baseDate;
  else {
    // "อาทิตย์หน้า" means next week, not Sunday: take it out before looking for a weekday
    const nextWeek = /(สัปดาห์|อาทิตย์)หน้า|next\s+week/.test(s);
    const s2 = s.replace(/(สัปดาห์|อาทิตย์)หน้า/g, ' ');
    const forceNext = nextWeek || /next\s+(mon|tue|wed|thu|fri|sat|sun)/.test(s);
    const th = TH_DAYS.find(([name]) => s2.includes(name));
    const en = EN_DAYS.find(([name]) => new RegExp(`\\b${name}\\b`).test(s2));
    const day = th ? th[1] : en ? en[1] : null;
    if (day !== null) date = nextWeekday(baseDate, day, forceNext);
    else if (nextWeek) date = addDays(baseDate, 7);
  }

  if (!date) return null;
  return { date, time: parseTime(s) };
}

const TH_WEEKDAY = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
const TH_MONTH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

function shortThaiDate(dateStr) {
  const d = new Date(dateStr + 'T00:00:00Z');
  return `${TH_WEEKDAY[d.getUTCDay()]} ${d.getUTCDate()} ${TH_MONTH[d.getUTCMonth()]}`;
}

// "ส่งวันนี้ 17:00", "ส่งพรุ่งนี้", "ส่ง ศ. 5 ธ.ค. · อีก 4 วัน", "เลยกำหนด 2 วัน"
function dueLabel(due, today) {
  if (!due) return '';
  const n = daysBetween(today, due.date);
  const t = due.time ? ` ${due.time}` : '';
  if (n < 0) return `เลยกำหนด ${-n} วัน (${shortThaiDate(due.date)})`;
  if (n === 0) return `ส่งวันนี้${t}`;
  if (n === 1) return `ส่งพรุ่งนี้${t}`;
  return `ส่ง ${shortThaiDate(due.date)}${t} · อีก ${n} วัน`;
}

module.exports = { parseDueDate, dueLabel, shortThaiDate, addDays, daysBetween, WEEKDAYS };
