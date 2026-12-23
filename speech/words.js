// A text as it is to be read aloud: numbers in words, signs that nobody says left out, cut into sentences
const ONES = ['nula', 'jedna', 'dva', 'tři', 'čtyři', 'pět', 'šest', 'sedm', 'osm', 'devět', 'deset', 'jedenáct', 'dvanáct', 'třináct', 'čtrnáct', 'patnáct', 'šestnáct', 'sedmnáct', 'osmnáct', 'devatenáct'];
const TENS = ['', '', 'dvacet', 'třicet', 'čtyřicet', 'padesát', 'šedesát', 'sedmdesát', 'osmdesát', 'devadesát'], HUNDREDS = ['', 'sto', 'dvě stě', 'tři sta', 'čtyři sta', 'pět set', 'šest set', 'sedm set', 'osm set', 'devět set'];
const few = (n, one, some, many) => n === 1 ? one : n < 5 ? some : many;
function czech(n) {
  if (n >= 1e9) return String(n);
  const out = [], million = Math.floor(n / 1e6), thousand = Math.floor(n / 1000) % 1000, rest = n % 1000, small = r => [HUNDREDS[Math.floor(r / 100)], r % 100 < 20 ? r % 100 ? ONES[r % 100] : '' : TENS[Math.floor(r % 100 / 10)] + (r % 10 ? ' ' + ONES[r % 10] : '')].filter(Boolean).join(' ');
  if (million) out.push(million === 1 ? 'milion' : small(million) + ' ' + few(million, '', 'miliony', 'milionů'));
  if (thousand) out.push(thousand === 1 ? 'tisíc' : small(thousand) + ' ' + few(thousand, '', 'tisíce', 'tisíc'));
  if (rest || !out.length) out.push(rest ? small(rest) : ONES[0]);
  return out.join(' ');
}
// Languages without an entry leave numbers to the model
const LANGUAGES = {
  cs: text => text.replace(/(\d)[ \u00a0](?=\d{3}(?!\d))/g, '$1').replace(/(\d+),(\d+)/g, '$1 celá $2').replace(/\d+/g, n => n.length < 10 ? czech(Number(n)) : n).replace(/%/g, ' procent').replace(/\bkm\b/g, 'kilometrů')
};
const PIECE = 160;   // a longer sentence is cut at a comma

// Sentences of the text: [{ text: to be said, until: how much of the written text is over after it, 0 to 1 }]
export function sentences(text, lang) {
  const say = LANGUAGES[lang] ?? (t => t), out = [];
  const whole = text.replace(/(?:\.{2,}|…)(?=\s+\p{Ll})/gu, m => ','.padEnd(m.length));   // a pause inside a sentence, the length stays
  const cuts = [...whole.matchAll(/[^.!?…]+(?:[.!?…]+["“”»)]*|$)\s*/g)].flatMap(m => m[0].length > PIECE ? m[0].match(new RegExp(`[^]{1,${PIECE}}(?:[,;:]\\s+|$)|[^]{1,${PIECE}}(?:\\s+|$)`, 'g')) ?? [m[0]] : [m[0]]);
  let at = 0;
  for (const cut of cuts) {
    at += cut.length;
    let t = say(cut.replace(/[„“”"»«*_#|[\]{}<>]/g, ' ').replace(/\s*[–—]\s*/g, ', ').replace(/…|\.{2,}/g, '.')).replace(/\s+/g, ' ').trim();
    if (!/[\p{L}\d]/u.test(t)) { if (out.length) out.at(-1).until = at / text.length; continue; }
    if (!/[.!?,;:]$/.test(t)) t += '.';
    const last = out.at(-1);
    if (last && (last.text.length < 14 || t.length < 14) && last.text.length + t.length < PIECE) { last.text += ' ' + t; last.until = at / text.length; }   // very short ones sound better together
    else out.push({ text: t, until: at / text.length });
  }
  if (out.length) out.at(-1).until = 1;
  return out;
}
