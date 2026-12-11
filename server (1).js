// စစ်ကိုင်းတိုင်း သတင်းစောင့်ကြည့်ရေး — run: node server.js  (Node 18+)  → http://localhost:3000
const http = require('http');
const PORT = process.env.PORT || 3000;
const CACHE_MIN = 10;

// type: indep = လွတ်လပ်သော မီဒီယာ, intl = နိုင်ငံတကာ, state = စစ်ကောင်စီထိန်းချုပ် (နှိုင်းယှဉ်ရန်သာ)
// ⚠️ feed URL တွေကို ကိုယ်တိုင် browser နဲ့ စစ်ပါ။ အလုပ်မလုပ်တာကို ဖယ်/ပြင်ပါ။
const SOURCES = [
  { name: 'Myanmar Now', type: 'indep', url: 'https://myanmar-now.org/en/feed/' },
  { name: 'The Irrawaddy', type: 'indep', url: 'https://www.irrawaddy.com/feed' },
  { name: 'DVB', type: 'indep', url: 'https://english.dvb.no/feed/' },
  { name: 'Mizzima', type: 'indep', url: 'https://eng.mizzima.com/feed' },
  { name: 'Frontier Myanmar', type: 'indep', url: 'https://www.frontiermyanmar.net/en/feed/' },
  { name: 'BBC Burmese', type: 'intl', url: 'https://feeds.bbci.co.uk/burmese/rss.xml' },
  { name: 'Khit Thit Media', type: 'indep', url: ['https://yktnews.com/feed/', 'https://yktnews.com/feed', 'https://yktnews.com/rss', 'https://yktnews.com/rss.xml'] },
  { name: "People's Spring", type: 'indep', kind: 'telegram', url: 'https://t.me/s/PeopleSpring' },
  // type 'nug' = NUG နဲ့ တိုက်ရိုက်ဆက်စပ်သော မီဒီယာ (ရပ်တည်ချက်ပါနိုင်လို့ သီးသန့်အမှတ်အသားပြမယ်)
  // ⚠️ အောက်က ၂ ခုကို channel link အစစ်ရမှ // ဖြုတ်ပြီး ဖြည့်ပါ (Telegram: https://t.me/s/<channel အမည်> ပုံစံ)
  { name: 'PVTV (NUG)', type: 'nug', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCJuCQN7bM8X0kR4TOwE3Ftw' },
  { name: 'မြေလတ်အသံ', type: 'indep', kind: 'telegram', url: 'https://t.me/s/myaelattathan' },
  { name: 'GNLM (စစ်ကောင်စီ)', type: 'state', url: 'https://www.gnlm.com.mm/feed/' },
];

const KEYWORDS = ['sagaing', 'monywa', 'shwebo', 'kale', 'kalay', 'katha', 'kani', 'pale', 'yinmabin',
  'tamu', 'kawlin', 'wetlet', 'depayin', 'myinmu', 'ayadaw', 'budalin', 'salingyi', 'chaung-u', 'khin-u',
  'tabayin', 'taze', 'homalin', 'mawlaik', 'hkamti', 'indaw', 'banmauk', 'pinlebu', 'wuntho', 'kyunhla',
  'စစ်ကိုင်း', 'မုံရွာ', 'ရွှေဘို', 'ကလေး', 'ကသာ', 'ကနီ', 'ပုလဲ', 'ယင်းမာပင်', 'တမူး', 'ကောလင်း', 'ဝက်လက်'];

const clean = s => (s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i')); return m ? m[1] : ''; };

function parseFeed(xml, src) {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) || [];
  return blocks.map(b => {
    const link = tag(b, 'link') || (b.match(/<link[^>]*href="([^"]+)"/i) || [])[1] || '';
    const d = new Date(clean(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated')));
    return { source: src.name, type: src.type, title: clean(tag(b, 'title')), link: clean(link),
      summary: clean(tag(b, 'description') || tag(b, 'media:description') || tag(b, 'summary')).slice(0, 220), date: isNaN(d) ? null : d.toISOString() };
  });
}

// Telegram public channel (t.me/s/...) စာမျက်နှာကနေ post တွေကို ဖတ်တယ်
function parseTelegram(html, src) {
  const blocks = html.split('tgme_widget_message_wrap').slice(1);
  return blocks.map(b => {
    const text = clean(((b.match(/tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/) || [])[1] || '').replace(/<br\s*\/?>/g, ' '));
    const link = (b.match(/tgme_widget_message_date" href="([^"]+)"/) || [])[1] || '';
    const dt = (b.match(/<time[^>]*datetime="([^"]+)"/) || [])[1];
    return { source: src.name, type: src.type, title: text.slice(0, 140), link, summary: text.slice(0, 220),
      date: dt ? new Date(dt).toISOString() : null };
  }).filter(i => i.title);
}

const STOP = new Set('the and for with from that this after into over killed says say amid near more than region'.split(' '));
const words = t => new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 3 && !STOP.has(w)));
const jaccard = (a, b) => { let i = 0; a.forEach(w => b.has(w) && i++); return i / (a.size + b.size - i || 1); };

function cluster(items) {
  const out = [];
  for (const it of items) {
    const w = words(it.title);
    const hit = out.find(c => jaccard(c.w, w) >= 0.45 && Math.abs(new Date(c.date) - new Date(it.date)) < 3 * 864e5);
    if (hit) { if (!hit.items.some(x => x.source === it.source)) hit.items.push(it); }
    else out.push({ w, date: it.date, items: [it] });
  }
  return out.map(c => ({ title: c.items[0].title, date: c.date, outlets: c.items.length, items: c.items }));
}

async function getText(s) {
  let err = 'no response';
  for (const u of [].concat(s.url)) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(20000),
        headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 13) SagaingMonitor', accept: 'application/rss+xml,text/xml,text/html,*/*' } });
      if (r.ok) return await r.text();
      err = 'HTTP ' + r.status;
    } catch (e) { err = e.name === 'TimeoutError' ? 'timeout' : (e.cause && e.cause.code) || e.message; }
  }
  throw new Error(err);
}

let cache = { at: 0, data: null };
async function load() {
  if (cache.data && Date.now() - cache.at < CACHE_MIN * 6e4) return cache.data;
  const results = await Promise.all(SOURCES.map(async s => {
    try {
      const body = await getText(s);
      return { ok: true, name: s.name, items: s.kind === 'telegram' ? parseTelegram(body, s) : parseFeed(body, s) };
    } catch (e) { return { ok: false, name: s.name, why: e.message, items: [] }; }
  }));
  const all = results.flatMap(r => r.items).filter(i => i.title && i.date &&
    KEYWORDS.some(k => (i.title + ' ' + i.summary).toLowerCase().includes(k)))
    .sort((a, b) => new Date(b.date) - new Date(a.date));
  const data = { updated: new Date().toISOString(), failed: results.filter(r => !r.ok).map(r => r.name + ' (' + r.why + ')'),
    stories: cluster(all).slice(0, 80) };
  cache = { at: Date.now(), data };
  return data;
}

const PAGE = `<!doctype html><html lang="my"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>စစ်ကိုင်း သတင်းစောင့်ကြည့်ရေး</title>
<style>
:root{--bg:#fff;--fg:#1a1a1a;--card:#f4f4f2;--mut:#666;--ok:#1a7f4b;--warn:#b26a00;--st:#a32;color-scheme:light dark}
@media(prefers-color-scheme:dark){:root{--bg:#161616;--fg:#eee;--card:#222;--mut:#999;--ok:#4ac98a;--warn:#e0a040;--st:#ff8a70}}
body{margin:0;padding:12px;background:var(--bg);color:var(--fg);font:16px/1.5 system-ui,sans-serif;max-width:640px;margin:auto}
h1{font-size:1.2rem;margin:4px 0}.mut{color:var(--mut);font-size:.82rem}
.c{background:var(--card);border-radius:12px;padding:12px;margin:10px 0}
.b{display:inline-block;font-size:.75rem;padding:1px 8px;border-radius:99px;border:1px solid currentColor;margin-right:6px}
.ok{color:var(--ok)}.warn{color:var(--warn)}.st{color:var(--st)}
a{color:inherit}.src{margin-top:6px;font-size:.88rem}
button{font:inherit;padding:6px 12px;border-radius:8px;border:1px solid var(--mut);background:none;color:var(--fg)}
</style></head><body>
<h1>စစ်ကိုင်းတိုင်း သတင်းစောင့်ကြည့်ရေး</h1>
<div class="mut">သတင်းဌာန အများအပြားက တူညီစွာ ဖော်ပြထားခြင်းကို ပြထားတာဖြစ်ပြီး အတည်ပြုချက် မဟုတ်ပါ။ အရေးကြီးသော အချက်ကို မူရင်း link မှာ ပြန်စစ်ပါ။</div>
<p><button onclick="go(true)">Refresh</button> <span class="mut" id="st"></span></p><div id="list">တင်နေသည်…</div>
<script>
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const lbl={indep:'လွတ်လပ်သော မီဒီယာ',intl:'နိုင်ငံတကာ',state:'စစ်ကောင်စီထိန်းချုပ်',nug:'NUG နှင့်ဆက်စပ်'};
async function go(){
  const d=await (await fetch('/api/news')).json();
  document.getElementById('st').textContent='ပြင်ဆင်ချိန် '+new Date(d.updated).toLocaleString()+(d.failed.length?' · ရယူမရ: '+d.failed.join(', '):'');
  document.getElementById('list').innerHTML=d.stories.map(s=>{
    const n=s.outlets,cls=n>=3?'ok':n==2?'warn':'';
    const t=n>=3?'၃ ခု+ ဖော်ပြ':n==2?'၂ ခု ဖော်ပြ':'၁ ခုတည်း ဖော်ပြ';
    return '<div class="c"><span class="b '+cls+'">'+t+'</span><span class="mut">'+new Date(s.date).toLocaleString()+'</span>'
     +'<div><b>'+esc(s.title)+'</b></div>'
     +s.items.map(i=>'<div class="src"><span class="b '+(i.type=='state'?'st':i.type=='nug'?'warn':'')+'">'+lbl[i.type]+'</span><a href="'+esc(i.link)+'" target="_blank" rel="noopener">'+esc(i.source)+'</a></div>').join('')+'</div>';
  }).join('')||'<p>သတင်း မတွေ့သေးပါ။</p>';
}
go();setInterval(go,600000);
</script></body></html>`;

http.createServer(async (req, res) => {
  if (req.url === '/api/news') {
    const d = await load();
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(d));
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(PAGE);
}).listen(PORT, () => console.log('http://localhost:' + PORT));
