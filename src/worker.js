import damietta from './src/damietta.json';
import districts01 from './src/districts.json';
import districts02 from './src/districts-02.json';
import districts03 from './src/districts-03.json';
const districts = [...districts01, ...districts02, ...districts03];
const districtKey = r => r.governorate + '/' + r.area;
const districtCounts = districts.reduce((m,r) => (m.set(districtKey(r),(m.get(districtKey(r)) || 0) + 1),m), new Map());
const publishedDistricts = districts.filter(r => (districtCounts.get(districtKey(r)) || 0) >= 25);
const staticRows = [...damietta, ...publishedDistricts.map(r => ({...r, specialty: 'طب الأسنان', source_name: r.source_name || 'موقع العيادة', phones: JSON.stringify((r.numbers || []).map(number => ({number}))), hours: JSON.stringify(r.hours || {})}))];
/* أسنان الغربية — دليل أطباء ومراكز الأسنان في محافظة الغربية
   Cloudflare Worker + D1. كل الصفحات بتترندر من السيرفر، والبيانات من قاعدة D1. */

const DAM = 'دمياط';
const GH = 'الغربية';
const staticCounts = Object.entries(staticRows.reduce((a,r)=>(a[r.governorate]=(a[r.governorate]||0)+1,a),{})).map(([governorate,n])=>({governorate,n}));
const liveGovs = [GH, ...staticCounts.map(r=>r.governorate)];
const coverage = liveGovs.join('، ');
const SITE = {
  name: 'أسنان مصر',
  tagline: 'دليل أطباء ومراكز الأسنان في مصر',
  origin: 'https://asnan-gharbia.awel-shoghlana.workers.dev',
};

const DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const DAY_EN = { Saturday: 'السبت', Sunday: 'الأحد', Monday: 'الاثنين', Tuesday: 'الثلاثاء', Wednesday: 'الأربعاء', Thursday: 'الخميس', Friday: 'الجمعة' };
const KIND_AR = { dentist: 'طبيب أسنان', centre: 'مركز / عيادة' };
const PAGE_SIZE = 18;

/* ---------- أدوات ---------- */
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (n) => Number(n || 0).toLocaleString('en-US');
const todayCairo = () => {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  const wd = get('weekday');
  return { day: DAY_EN[wd] || '', hm: `${get('hour')}:${get('minute')}` };
};
const toMin = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + (m || 0); };
// ٤ م / ١٢ ص — تنسيق وقت مقروء
function arTime(hm) {
  const [h0, m] = String(hm).split(':').map(Number);
  const suffix = h0 >= 12 ? 'م' : 'ص';
  const h = h0 % 12 === 0 ? 12 : h0 % 12;
  return m ? `${h}:${String(m).padStart(2, '0')} ${suffix}` : `${h} ${suffix}`;
}

// حالة اليوم: مفتوح دلوقتي، أو أقرب ميعاد فتح جاي. من غير مواعيد = null (مافيش شارة خالص).
function openState(hours) {
  if (!hours) return null;
  const t = todayCairo();
  const todayIdx = DAYS.indexOf(t.day);
  if (todayIdx < 0) return null;
  const now = toMin(t.hm);
  const todaySpan = hours[t.day];
  if (todaySpan) {
    const [a, b] = todaySpan.split('-');
    const o = toMin(a), c = toMin(b);
    const isOpen = c > o ? now >= o && now < c : now >= o;
    if (isOpen) return { open: true, label: 'مفتوح الآن', day: t.day, today: todaySpan };
    if (now < o) return { open: false, label: `يفتح ${arTime(a)}`, day: t.day, today: todaySpan };
  }
  for (let i = 1; i <= 7; i++) {
    const d = DAYS[(todayIdx + i) % 7];
    const span = hours[d];
    if (!span) continue;
    const at = span.split('-')[0];
    const when = i === 1 ? 'غدًا' : d;
    return { open: false, label: `يفتح ${when} ${arTime(at)}`, day: t.day, today: todaySpan || null };
  }
  return null;
}
const telHref = (p) => 'tel:' + String(p).replace(/\s/g, '');
const waNumber = (p) => {
  const d = String(p).replace(/\D/g, '');
  if (d.startsWith('20')) return d;
  if (d.startsWith('0')) return '20' + d.slice(1);
  return d;
};
const isMobile = (p) => /^01[0125]\d{8}$/.test(String(p).replace(/\D/g, ''));
const mapHref = (r) => r.map_url || (r.lat ? `https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lon}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((r.name || '') + ' ' + (r.address || '') + ' ' + (r.governorate || GH) + ' مصر')}`);
const initials = (name) => {
  const clean = String(name || '').replace(/^(د\.|دكتور|دكتورة|مركز|عيادة|عيادات)\s*/, '').trim();
  const w = clean.split(/\s+/).filter(Boolean);
  return (w[0] ? w[0][0] : '') + (w[1] ? w[1][0] : '');
};
const parsePhones = (raw) => { try { return JSON.parse(raw || '[]'); } catch { return []; } };
const parseHours = (raw) => { try { return JSON.parse(raw || '{}'); } catch { return {}; } };

/* ---------- الأيقونات ---------- */
const IC = {
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>',
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 5c0-.6.4-1 1-1h2.6c.5 0 .9.3 1 .8l.8 3c.1.4 0 .8-.4 1L7.6 10a12 12 0 0 0 6.4 6.4l1.2-1.4c.2-.3.6-.4 1-.3l3 .8c.5.1.8.5.8 1V19c0 .6-.4 1-1 1h-1C10.8 20 4 13.2 4 6V5Z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 6l-6 6 6 6"/></svg>',
  wa: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.2 1.2-1.7 1.2-.5.1-1 .1-1.7-.1-1.2-.4-2.6-1.3-3.8-2.9-.9-1.1-1.4-2.2-1.5-3 0-.6.2-1.1.5-1.5.2-.2.4-.3.6-.3h.5c.2 0 .3 0 .5.4l.6 1.5c.1.2 0 .4-.1.5l-.4.5c-.1.2-.2.3 0 .5.5.9 1.3 1.7 2.2 2.1.2.1.4.1.5-.1l.5-.6c.1-.2.3-.2.5-.1l1.5.7c.2.1.3.2.3.3 0 .2 0 .7-.1 1Z"/></svg>',
  ext: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
};

/* ---------- الهيكل ---------- */
function layout({ title, desc, body, active = '', noindex = false }) {
  const t = title ? `${title} · ${SITE.name}` : `${SITE.name} — ${SITE.tagline}`;
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t)}</title>
<meta name="description" content="${esc(desc || SITE.tagline)}">
${noindex ? '<meta name="robots" content="noindex">' : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/plex-arabic-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/kufi-arabic-600.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/fonts.css">
<link rel="stylesheet" href="/assets/styles.css">
<meta property="og:title" content="${esc(t)}">
<meta property="og:description" content="${esc(desc || SITE.tagline)}">
<meta property="og:type" content="website">
<meta property="og:locale" content="ar_EG">
</head>
<body>
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="/">
      <span class="brand-mark"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3.5c-1.6 0-2.4.8-4 .8S5 3.7 4.2 5.3c-1 2.1.1 4.4.8 6.6.5 1.6.7 3.4 1 5.1.2 1.4.6 3 1.7 3 1 0 1.3-1.4 1.6-2.8.3-1.4.6-2.7 1.7-2.7s1.4 1.3 1.7 2.7c.3 1.4.6 2.8 1.6 2.8 1.1 0 1.5-1.6 1.7-3 .3-1.7.5-3.5 1-5.1.7-2.2 1.8-4.5.8-6.6C18.9 3.7 17.6 4.3 16 4.3s-2.4-.8-4-.8Z"/></svg></span>
      <span>${esc(SITE.name)}<small>دليل أطباء ومراكز الأسنان</small></span>
    </a>
    <nav class="nav">
      <a href="/search?kind=dentist" class="${active === 'doctors' ? 'is-active' : ''}">الأطباء</a>
      <a href="/search?kind=centre" class="${active === 'centres' ? 'is-active' : ''}">المراكز</a>
      <a href="/search" class="${active === 'search' ? 'is-active' : ''}">بحث</a>
      <a href="/about" class="${active === 'about' ? 'is-active' : ''}">عن الدليل</a>
      <a href="/claim" class="nav-cta">أضف عيادتك</a>
    </nav>
  </div>
  <nav class="gov-picker" aria-label="تصفح حسب المحافظة">
    <div class="wrap">${liveGovs.length <= 6 ? `<span>المحافظات</span>${liveGovs.map(g=>`<a href="/search?gov=${encodeURIComponent(g)}">${esc(g)}</a>`).join('')}` : `<form method="get" action="/search" class="gov-form"><label for="header-gov">تصفح حسب المحافظة</label><select id="header-gov" name="gov"><option value="">كل المحافظات المتاحة</option>${liveGovs.map(g=>`<option value="${esc(g)}">${esc(g)}</option>`).join('')}</select><button type="submit">اعرض</button></form>`}</div>
  </nav>
  <div class="mobile-nav">
    <div class="wrap">
      <a href="/search?kind=dentist">الأطباء</a>
      <a href="/search?kind=centre">المراكز</a>
      <a href="/search">بحث</a>
      <a href="/about">عن الدليل</a>
    </div>
  </div>
</header>
${body}
<footer class="site-footer">
  <div class="wrap">
    <div class="footer-cols">
      <div>
        <h3>${esc(SITE.name)}</h3>
        <p>دليل مستقل لأطباء ومراكز الأسنان في المحافظات المتاحة. البيانات مجمّعة من مصادر عامة منشورة، وكل بيان مكتوب جنبه مصدره وتاريخ آخر مراجعة. الدليل مش حصر كامل لكل طبيب في أي محافظة، ومش متأكَّد من كل عيادة مباشرة. مش بننشر صور الأطباء، ومش بنحجز نيابة عن حد.</p>
      </div>
      <div>
        <h3>تصفح</h3>
        <a href="/search?kind=dentist">كل الأطباء</a>
        <a href="/search?kind=centre">المراكز والعيادات</a>
        <a href="/about">مصادر البيانات</a>
      </div>
      <div>
        <h3>للأطباء</h3>
        <a href="/claim">عدّل بياناتك أو أضف رقمك</a>
        <a href="/report">بلّغ عن معلومة غلط</a>
      </div>
    </div>
    <div class="footer-bottom">
      <span>البيانات من مصادر عامة. تاريخ مراجعة المصدر موجود في كل ملف.</span>
      <span>دليل مستقل · مصر</span>
    </div>
  </div>
</footer>
${title === 'مقارنة الأطباء' ? '' : compareBar('fixed')}
<div class="sr" aria-live="polite" data-compare-live></div>
<script src="/assets/app.js?v=2" defer></script>
</body>
</html>`;
}

/* ---------- كروت ---------- */
function card(r) {
  const phones = parsePhones(r.phones);
  const hours = parseHours(r.hours);
  const st = openState(hours);
  const chips = [];
  chips.push(`<span class="chip ${r.kind === 'centre' ? 'chip-accent' : ''}">${esc(KIND_AR[r.kind] || 'طبيب أسنان')}</span>`);
  if (st) chips.push(`<span class="chip ${st.open ? 'chip-open' : 'chip-next'}">${st.label}</span>`);
  return `<article class="doc-card">
    <div class="card-top">
      <h3><a href="/p/${encodeURIComponent(r.slug)}">${esc(r.name)}</a></h3>
    </div>
    <div>${chips.join(' ')}</div>
    <div class="card-meta">
      <div class="row">${IC.pin}<span>${esc(r.area || '')}${r.governorate ? '، ' + esc(r.governorate) : ''}${r.address ? ' — ' + esc(r.address) : ''}</span></div>
      ${st && st.today ? `<div class="row">${IC.clock}<span>${esc(st.day)}: <span class="num">${esc(st.today.replace('-', ' — '))}</span></span></div>` : ''}
      ${phones.length ? `<div class="row">${IC.phone}<span class="num">${esc(phones[0].number)}</span></div>` : `<div class="row">${IC.phone}<span class="muted">الرقم غير منشور</span></div>`}
    </div>
    <div class="card-foot">
      <a class="btn btn-outline" href="/p/${encodeURIComponent(r.slug)}" style="padding:8px 14px;font-size:13.5px">الملف الكامل</a>
      ${phones.length ? `<a class="btn btn-ghost" href="${esc(telHref(phones[0].number))}" style="font-size:13.5px">اتصال</a>` : `<span class="small muted">${esc(r.source_name || '')}</span>`}
    </div>
    ${r.kind === 'dentist' ? `<button class="btn compare-add" type="button" data-compare-slug="${esc(r.slug)}" data-compare-name="${esc(r.name)}" hidden>أضف للمقارنة</button>` : ''}
  </article>`;
}

function searchForm({ q = '', area = '', kind = '', areas = [] }) {
  return `<form class="search-card" method="get" action="/search">
    <h2>ابحث عن طبيب أو مركز</h2>
    <div class="search-row">
      <div class="field">
        <label for="q">الاسم أو الشارع</label>
        <input class="input" id="q" name="q" value="${esc(q)}" placeholder="مثال: تقويم، شارع البحر، مركز النخبة" autocomplete="off">
      </div>
      <div class="field">
        <label for="area">المدينة أو المركز</label>
        <select class="select" id="area" name="area">
          <option value="">كل المدن</option>
          ${areas.map((a) => `<option value="${esc(a.area)}" ${a.area === area ? 'selected' : ''}>${esc(a.area)} (${num(a.n)})</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label for="kind">النوع</label>
        <select class="select" id="kind" name="kind">
          <option value="">الكل</option>
          <option value="dentist" ${kind === 'dentist' ? 'selected' : ''}>طبيب أسنان</option>
          <option value="centre" ${kind === 'centre' ? 'selected' : ''}>مركز أو عيادة</option>
        </select>
      </div>
      <button class="btn btn-primary" type="submit">اعرض النتائج</button>
    </div>
    <div class="search-hint">${IC.pin}<span>البحث بيشتغل على الاسم والعنوان والمدينة من قاعدة البيانات مباشرة.</span></div>
  </form>`;
}

/* ---------- الصفحة الرئيسية ---------- */
async function home(env) {
  const areas = (await env.DB.prepare(`SELECT area, COUNT(*) n FROM records WHERE status='published' AND area IS NOT NULL GROUP BY area ORDER BY n DESC`).all()).results || [];
  const totals = (await env.DB.prepare(`SELECT COUNT(*) total,
      SUM(CASE WHEN kind='dentist' THEN 1 ELSE 0 END) dentists,
      SUM(CASE WHEN kind='centre' THEN 1 ELSE 0 END) centres,
      SUM(CASE WHEN phones IS NOT NULL AND phones != '[]' THEN 1 ELSE 0 END) phones,
      SUM(CASE WHEN hours IS NOT NULL AND hours != '{}' THEN 1 ELSE 0 END) hours
    FROM records WHERE status='published'`).first()) || {};
  const govs = [{governorate: GH, n: totals.total}, ...staticCounts];
  const featured = (await env.DB.prepare(`SELECT * FROM records WHERE status='published' AND phones IS NOT NULL AND phones != '[]'
      ORDER BY (hours IS NOT NULL AND hours != '{}') DESC, area LIMIT 6`).all()).results || [];

  const body = `
  <main>
    <section class="hero">
      <div class="wrap hero-inner">
        <div>
          <span class="eyebrow">دليل مستقل · ${esc(coverage)}</span>
          <h1>أطباء الأسنان،<br>بمصادر مكتوبة ورا كل اسم</h1>
          <p class="lede">ابحث بالمدينة أو بالاسم أو بالشارع، شوف العنوان والمواعيد وطريقة الوصول، واعرف من فين جات المعلومة قبل ما تتحرك من البيت.</p>
          <div class="stats">
            <div class="stat"><b class="num">${num(totals.total + staticRows.length)}</b><span>طبيب ومركز في الدليل</span></div>
            <div class="stat"><b class="num">${num(areas.length + new Set(staticRows.map(r => r.area)).size)}</b><span>مدينة ومركز</span></div>
            <div class="stat"><b class="num">${num(totals.phones + staticRows.filter(r=>parsePhones(r.phones).length).length)}</b><span>رقم منشور علنًا</span></div>
          </div>
        </div>
        ${searchForm({ areas })}
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <div class="section-head">
          <div>
            <h2 class="section-title">المحافظات</h2>
            <p class="section-sub">تصفح الملفات المتاحة في المحافظات المتاحة. الدليل لا يشمل كل الأطباء أو المراكز.</p>
          </div>
        </div>
        <div class="area-grid" style="margin-bottom:34px">
          ${govs.map((g) => `<a class="area-card" href="/search?gov=${encodeURIComponent(g.governorate)}"><b>${esc(g.governorate)}</b><span class="num">${num(g.n)}</span></a>`).join('')}
        </div>
        <div class="section-head">
          <div>
            <h2 class="section-title">مدن الغربية</h2>
            <p class="section-sub">الغربية مش مدينة واحدة. اختار مركزك وشوف اللي فيه.</p>
          </div>
        </div>
        <div class="area-grid">
          ${areas.map((a) => `<a class="area-card" href="/search?area=${encodeURIComponent(a.area)}"><b>${esc(a.area)}</b><span class="num">${num(a.n)}</span></a>`).join('')}
        </div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <div class="section-head">
          <div>
            <h2 class="section-title">ملفات فيها رقم ومواعيد</h2>
            <p class="section-sub">دي الملفات اللي فيها رقم تليفون منشور ومواعيد عمل، فتقدر تتواصل وتتحرك على طول.</p>
          </div>
          <a class="btn btn-outline" href="/search">كل النتائج</a>
        </div>
        <div class="card-grid">${featured.map(card).join('')}</div>
      </div>
    </section>

    <section class="section">
      <div class="wrap">
        <h2 class="section-title" style="margin-bottom:26px">إزاي بنجمع البيانات</h2>
        <div class="card-grid">
          <div class="doc-card">
            <span class="chip">١</span>
            <h3>من صفحات منشورة علنًا</h3>
            <p class="small muted">الاسم والتخصص والعنوان والمواعيد بنجيبهم من صفحات العيادات والأدلة الطبية المنشورة للعامة، ومن صفحات الأطباء نفسهم.</p>
          </div>
          <div class="doc-card">
            <span class="chip">٢</span>
            <h3>كل صف ليه مصدر</h3>
            <p class="small muted">في آخر كل ملف مكتوب مصدر البيانات وتاريخ آخر قراءة، ولينك الصفحة الأصلية. لو المصدر مش منشور، الخانة بتفضل فاضية.</p>
          </div>
          <div class="doc-card">
            <span class="chip">٣</span>
            <h3>والطبيب بيصحّح بنفسه</h3>
            <p class="small muted">أي طبيب يقدر يطالب بملفه ويصحّح بياناته أو يضيف رقمه ومواعيده، وأي زائر يقدر يبلّغ عن معلومة غلط.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section" style="padding-top:0">
      <div class="wrap">
        <div class="cta-band">
          <div>
            <h2>انت طبيب أسنان في الغربية؟</h2>
            <p>الملف بتاعك غالبًا موجود بالفعل. طالب بيه، صحّح العنوان والمواعيد، وضيف رقم العيادة والواتساب.</p>
          </div>
          <a class="btn" href="/claim">اطالب بملفي</a>
        </div>
      </div>
    </section>
  </main>`;
  return layout({ body, active: 'home' });
}

/* ---------- البحث ---------- */
async function search(env, url) {
  const q = (url.searchParams.get('q') || '').trim();
  const area = (url.searchParams.get('area') || '').trim();
  const inputGov = url.searchParams.get('gov');
  const gov = liveGovs.includes(inputGov) ? inputGov : '';
  const kind = (url.searchParams.get('kind') || '').trim();
  const openOnly = url.searchParams.get('open') === '1';
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);

  const ghAreas = (await env.DB.prepare(`SELECT area, COUNT(*) n FROM records WHERE status='published' GROUP BY area`).all()).results || [];
  const otherAreas = Object.entries(staticRows.filter(r=>!gov || r.governorate===gov).reduce((acc, r) => { acc[r.area] = (acc[r.area] || 0) + 1; return acc; }, {})).map(([area,n])=>({area,n}));
  const govs = [{governorate:GH,n:ghAreas.reduce((acc,r)=>acc+r.n,0)},...staticCounts];
  const areas = (gov === GH ? ghAreas : gov ? otherAreas : [...ghAreas, ...otherAreas]).sort((a,b)=>b.n-a.n);

  const where = [`status='published'`];
  const args = [];
  if (kind === 'dentist' || kind === 'centre') { where.push('kind = ?'); args.push(kind); }
  if (area) { where.push('area = ?'); args.push(area); }
  if (q) { where.push('(name LIKE ? OR address LIKE ? OR specialty LIKE ?)'); const like = `%${q}%`; args.push(like, like, like); }

  const rows = gov && gov !== GH ? [] : (await env.DB.prepare(`SELECT * FROM records WHERE ${where.join(' AND ')}
      ORDER BY (phones IS NOT NULL AND phones != '[]') DESC, (hours IS NOT NULL AND hours != '{}') DESC, name
      `).bind(...args).all()).results || [];
  if (gov !== GH) rows.push(...staticRows.filter(r => (!gov || r.governorate===gov) && (!kind || r.kind === kind) && (!area || r.area === area) && (!q || [r.name,r.address,r.specialty].some(v => v?.toLowerCase().includes(q.toLowerCase())))));

  let list = rows;
  if (openOnly) list = rows.filter((r) => { const s = openState(parseHours(r.hours)); return s && s.open; });
  const topAreas = areas.slice(0, 3);

  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const slice = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const qs = (p) => {
    const u = new URLSearchParams();
    if (q) u.set('q', q); if (gov) u.set('gov', gov); if (area) u.set('area', area); if (kind) u.set('kind', kind); if (openOnly) u.set('open', '1');
    if (p > 1) u.set('page', String(p));
    const s = u.toString();
    return '/search' + (s ? '?' + s : '');
  };
  const heading = kind === 'centre' ? 'المراكز والعيادات' : kind === 'dentist' ? 'أطباء الأسنان' : 'كل النتائج';
  const pagerBtns = [];
  const from = Math.max(1, page - 2), to = Math.min(pages, from + 4);
  for (let p = from; p <= to; p++) pagerBtns.push(p === page ? `<span class="is-current num">${p}</span>` : `<a class="num" href="${qs(p)}">${p}</a>`);

  const activeCount = (q ? 1 : 0) + (area ? 1 : 0) + (kind ? 1 : 0) + (openOnly ? 1 : 0) + (gov ? 1 : 0);
  const filterForm = (prefix) => `
        <form method="get" action="/search">
          <div class="field"><label for="${prefix}q">بحث</label><input class="input" id="${prefix}q" name="q" value="${esc(q)}" placeholder="اسم أو شارع"></div>
          <div class="field"><label for="${prefix}g">المحافظة</label>
            <select class="select" id="${prefix}g" name="gov"><option value="">كل المحافظات</option>
            ${govs.map((g) => `<option value="${esc(g.governorate)}" ${g.governorate === gov ? 'selected' : ''}>${esc(g.governorate)} (${num(g.n)})</option>`).join('')}</select></div>
          <div class="field"><label for="${prefix}a">المدينة</label>
            <select class="select" id="${prefix}a" name="area"><option value="">كل المدن</option>
            ${areas.map((a) => `<option value="${esc(a.area)}" ${a.area === area ? 'selected' : ''}>${esc(a.area)} (${num(a.n)})</option>`).join('')}</select></div>
          <div class="field"><label for="${prefix}k">النوع</label>
            <select class="select" id="${prefix}k" name="kind"><option value="">الكل</option>
            <option value="dentist" ${kind === 'dentist' ? 'selected' : ''}>طبيب أسنان</option>
            <option value="centre" ${kind === 'centre' ? 'selected' : ''}>مركز أو عيادة</option></select></div>
          <label class="check"><input type="checkbox" name="open" value="1" ${openOnly ? 'checked' : ''}> مفتوح دلوقتي بس</label>
          <button class="btn btn-primary" type="submit">طبّق الفلتر</button>
        </form>`;

  const body = `
  <main class="wrap">
    <div class="list-layout">
      <section class="results">
        <details class="filters-mobile">
          <summary><span>تصفية</span>${activeCount ? `<span class="filter-count">${num(activeCount)}</span>` : ''}</summary>
          <div class="filters-mobile-body">${filterForm('m-')}</div>
        </details>
        <div class="results-head">
          <h1>${esc(heading)}${area ? ' في ' + esc(area) : gov ? ' في ' + esc(gov) : ''}</h1>
          <span class="count">${num(total)} نتيجة</span>
        </div>
        ${kind !== 'centre' ? compareBar('inline') : ''}
        ${slice.length ? `<div class="card-grid results-grid">${slice.map(card).join('')}</div>` : `<div class="empty">
          <h3>مفيش نتايج مطابقة للفلتر ده</h3>
          <p>أسهل خطوة: شيل فلتر واحد. أو اختار مدينة جنبك من دول، كلهم فيهم ملفات بمصادرها.</p>
          <div class="empty-actions">
            <a class="btn btn-primary" href="/search">كل النتائج</a>
            ${topAreas.map((a) => `<a class="btn btn-outline" href="/search?area=${encodeURIComponent(a.area)}">${esc(a.area)} <span class="num">(${num(a.n)})</span></a>`).join('')}
          </div>
        </div>`}
        ${pages > 1 ? `<div class="pager">${page > 1 ? `<a href="${qs(page - 1)}" aria-label="السابق">›</a>` : ''}${pagerBtns.join('')}${page < pages ? `<a href="${qs(page + 1)}" aria-label="التالي">‹</a>` : ''}</div>` : ''}
      </section>
      <aside class="filters filters-desktop">
        <h2>تصفية النتائج</h2>
        ${filterForm('f-')}
        <p class="small muted" style="margin-top:16px">${num(rows.length)} ملف مطابق قبل فلتر المواعيد.</p>
      </aside>
    </div>
  </main>`;
  return layout({ title: `${heading}${area ? ' في ' + area : ''}`, desc: `${heading} في ${gov || "المحافظات المتاحة"}${area ? ' — ' + area : ''}. ${num(total)} نتيجة بمصدر مكتوب.`, body, active: 'search' });
}

/* ---------- ملف ---------- */
async function profile(env, slug) {
  const staticRecord = staticRows.find(r => r.slug === slug);
  const r = staticRecord || await env.DB.prepare(`SELECT * FROM records WHERE slug = ? AND status='published'`).bind(slug).first();
  if (!r) return null;
  const phones = parsePhones(r.phones);
  const hours = parseHours(r.hours);
  const st = openState(hours);
  const related = staticRecord ? staticRows.filter(d => d.governorate === r.governorate && d.area === r.area && d.slug !== slug).slice(0,3) : (await env.DB.prepare(`SELECT * FROM records WHERE status='published' AND area = ? AND slug != ? ORDER BY (phones IS NOT NULL AND phones != '[]') DESC, name LIMIT 3`).bind(r.area, slug).all()).results || [];
  const mobile = phones.find((p) => p.whatsapp === true && isMobile(p.number));

  const hoursRows = Object.keys(hours).length
    ? `<div class="hours">${DAYS.filter((d) => hours[d]).map((d) => `<div class="${st && st.day === d ? 'today' : ''}"><span class="d">${d}</span><span class="t num">${esc(hours[d].replace('-', ' — '))}</span></div>`).join('')}</div>`
    : `<span class="muted">المواعيد مش منشورة في المصدر. اتصل قبل ما تروح.</span>`;

  const contact = `
    <div class="contact-card">
      <h2>التواصل والوصول</h2>
      <p class="hint">${st ? (st.open ? 'العيادة مفتوحة الآن حسب المواعيد المنشورة.' : `العيادة مقفولة دلوقتي، ${st.label} حسب المواعيد المنشورة.`) : 'المواعيد مش منشورة في المصدر، فالأفضل تكلم قبل ما تروح.'}</p>
      ${phones.length
        ? phones.slice(0, 3).map((p) => `<a class="btn btn-primary" href="${esc(telHref(p.number))}">${IC.phone}<span class="num">${esc(p.number)}</span></a>`).join('')
        : `<div class="no-phone">الرقم مش منشور علنًا في المصادر اللي جمعناها. تقدر توصله من صفحته على المصدر، أو لو انت صاحب العيادة ضيف رقمك من زرار «طالب بالملف».</div>`}
      ${mobile ? `<a class="btn btn-wa" href="https://wa.me/${esc(waNumber(mobile.number))}" target="_blank" rel="noopener">${IC.wa} واتساب</a>` : ''}
      <a class="btn btn-dir" href="${esc(mapHref(r))}" target="_blank" rel="noopener">${IC.pin} الاتجاهات على الخريطة</a>
      ${r.source_url ? `<a class="btn btn-src" href="${esc(r.source_url)}" target="_blank" rel="noopener nofollow">${IC.ext} صفحة المصدر</a>` : ''}
      <div class="source-note">
        المصدر: ${esc(r.source_name || 'غير محدد')}<br>
        آخر قراءة للبيانات: <span class="num">${esc((r.retrieved_at || '').slice(0, 10))}</span><br>
        <a href="/report?slug=${esc(r.slug)}">بلّغ عن معلومة غلط في الملف ده</a>
      </div>
    </div>`;

  const body = `
  <main class="wrap profile">
    <nav class="crumbs">
      <a href="/">الرئيسية</a> ${IC.arrow}
      <a href="/search?area=${encodeURIComponent(r.area || '')}&gov=${encodeURIComponent(r.governorate || '')}">${esc(r.area || '')}${r.governorate ? '، ' + esc(r.governorate) : ''}</a> ${IC.arrow}
      <span>${esc(r.name)}</span>
    </nav>
    <div class="profile-grid">
      <div>
        <div class="profile-head">
          <div class="avatar">${esc(initials(r.name))}</div>
          <div>
            <h1>${esc(r.name)}</h1>
            <div class="badges">
              <span class="chip ${r.kind === 'centre' ? 'chip-accent' : ''}">${esc(KIND_AR[r.kind] || 'طبيب أسنان')}</span>
              ${st ? `<span class="chip ${st.open ? 'chip-open' : 'chip-next'}">${st.label}</span>` : `<span class="chip chip-soft">المواعيد غير منشورة</span>`}
              ${r.claimed ? `<span class="chip chip-soft">بيانات مؤكدة من صاحب العيادة</span>` : `<span class="chip chip-soft">بيانات من مصدر عام</span>`}
            </div>
          </div>
        </div>
        <dl class="facts">
          <div class="fact"><dt>التخصص</dt><dd>${esc(r.specialty || 'طب وتجميل الأسنان')}</dd></div>
          <div class="fact"><dt>المدينة</dt><dd>${esc(r.area || 'غير محدد')}${r.governorate ? ' — محافظة ' + esc(r.governorate) : ''}</dd></div>
          <div class="fact"><dt>العنوان</dt><dd>${r.address ? esc(r.address) : '<span class="muted">العنوان مش منشور في المصدر</span>'}</dd></div>
          <div class="fact"><dt>المواعيد</dt><dd>${hoursRows}</dd></div>
          <div class="fact"><dt>الهاتف</dt><dd>${phones.length ? phones.map((p) => `<a class="num" href="${esc(telHref(p.number))}">${esc(p.number)}</a>`).join(' · ') : '<span class="muted">غير منشور</span>'}</dd></div>
        </dl>
        <p class="small muted" style="margin-top:16px">المواعيد والأرقام دي منقولة زي ما هي من المصدر المنشور، من غير تعديل. أكّدها مع العيادة قبل ما تروح.</p>
      </div>
      <aside>${contact}</aside>
    </div>
    ${related.length ? `<section class="section" style="padding-bottom:0"><h2 class="section-title">كمان في ${esc(r.area || 'الغربية')}</h2><div class="card-grid" style="margin-top:20px">${related.map(card).join('')}</div></section>` : ''}
  </main>`;
  return layout({ title: r.name, desc: `${r.name} — ${KIND_AR[r.kind] || 'طبيب أسنان'} في ${r.area || 'الغربية'}. ${r.address || ''}`, body, active: 'search' });
}

/* ---------- صفحات نصية ---------- */
function about(env) {
  const body = `
  <main class="wrap prose">
    <h1>عن الدليل</h1>
    <p class="lede">أسنان مصر دليل مجاني لأطباء ومراكز الأسنان في المحافظات المتاحة، مجمّع من مصادر عامة منشورة. الهدف إن المريض يعرف الاسم والعنوان والمواعيد قبل ما يتحرك، ويعرف مصدر كل معلومة. الدليل مش قائمة كاملة، ومفيش تأكيد مباشر من العيادات إن المعلومة لسه زي ما هي.</p>

    <h2>البيانات جاية منين</h2>
    <ul>
      <li><b>دكاترة مصر (dakatramisr.com)</b> — أدلة الأطباء بالمدينة، ومنها العنوان والمواعيد وإحداثيات المكان.</li>
      <li><b>عنواني (3enwany.com)</b> — أرقام التليفونات المنشورة في صفحات الأطباء.</li>
      <li><b>دليلي ميديكال، ميديكال سويفت، أدريا، مادنتي</b> — صفحات مراكز وعيادات الأسنان بأرقامها وعناوينها.</li>
    </ul>
    <p>كل ملف في الدليل مكتوب في آخره اسم المصدر وتاريخ آخر قراءة ولينك الصفحة الأصلية. لو خانة مش موجودة في المصدر، بتفضل فاضية — مش بنخمّن رقم ولا عنوان ولا مواعيد.</p>

    <h2>اللي مش موجود عن قصد</h2>
    <ul>
      <li><b>صور الأطباء.</b> نشر صورة دكتور من غير إذنه مسؤولية قانونية، فمفيش صور في الدليل خالص. بدالها لينك لصفحة الطبيب على المصدر.</li>
      <li><b>أرقام مش منشورة.</b> بعض المصادر بتخفي الرقم ورا زرار «إظهار الرقم». مش بنحاول نلف حولها، بنسيب الخانة فاضية ونقول للمريض إن الرقم مش منشور.</li>
      <li><b>تقييمات وآراء.</b> الدليل مش بيعرض تقييمات، عشان مايبقاش فيه رأي منسوب لحد من غير مصدره.</li>
    </ul>

    <h2>لو انت طبيب أو صاحب مركز</h2>
    <p>لو ملفك موجود وعايز تصحّح العنوان أو المواعيد أو تضيف رقمك، استخدم صفحة <a href="/claim">طالب بالملف</a>. بنراجع الطلب وبنحدّث البيانات، وبنكتب في الملف إنه اتأكد من صاحبه.</p>

    <h2>حدود الدليل</h2>
    <p>الدليل مش جهة طبية ومش بيحجز ولا بيدفع ولا بيرشّح طبيب على حساب تاني. الترتيب أبجدي، والملفات اللي فيها رقم ومواعيد بتظهر الأول لأنها الأنفع للمريض.</p>
    <p><b>المواعيد.</b> اللي بننشره هو جدول المواعيد زي ما العيادة نشرته، مع لينك المصدر. المواعيد بتتغير، فأكّدها مع العيادة بالتليفون قبل ما تروح.</p>
    <p><b>الكمال.</b> الدليل مش بيغطي كل الأطباء ولا كل العيادات في أي محافظة. بننشر بس الملفات اللي لقينا لها مصدر منشور، والباقي بيتضاف لما نلاقيه.</p>
    <p><b>التصحيح والحذف.</b> أي زائر يقدر يبلّغ عن معلومة غلط من <a href="/report">صفحة البلاغ</a>. ولو انت الطبيب أو صاحب المركز، تقدر تطلب تعديل بياناتك أو حذف ملفك بالكامل من <a href="/claim">صفحة طالب بالملف</a> أو بنفس صفحة البلاغ، وبننفّذ طلب الحذف وبنشيل الملف من الدليل.</p>
  </main>`;
  return layout({ title: 'عن الدليل', desc: 'مصادر بيانات دليل أسنان مصر، وحدوده، وإزاي الطبيب يصحّح ملفه.', body, active: 'about' });
}

function claimPage({ done = false, error = '', prefill = '' } = {}) {
  const body = `
  <main class="wrap prose">
    <h1>طالب بالملف</h1>
    <p class="lede">لو انت طبيب أسنان أو صاحب مركز في واحدة من المحافظات المتاحة، اكتب بياناتك هنا وهنراجع الطلب ونحدّث الملف. مش محتاج تسجل ولا تدفع.</p>
    ${done ? `<div class="notice notice-ok">وصلنا طلبك. هنراجعه ونحدّث الملف، ولو محتاجين حاجة هنكلمك على الرقم اللي كتبته.</div>` : ''}
    ${error ? `<div class="notice notice-err">${esc(error)}</div>` : ''}
    <form class="form-card" method="post" action="/claim">
      <div class="field"><label for="name">الاسم زي ما هو مكتوب في الملف *</label><input class="input" id="name" name="name" required value="${esc(prefill)}"></div>
      <div class="field"><label for="role">انت إيه؟ *</label>
        <select class="select" id="role" name="role" required>
          <option value="doctor">طبيب أسنان</option>
          <option value="owner">صاحب المركز / العيادة</option>
          <option value="manager">مسؤول عن العيادة</option>
        </select></div>
      <div class="field"><label for="phone">رقم الموبايل *</label><input class="input num" id="phone" name="phone" required inputmode="tel" placeholder="01xxxxxxxxx"></div>
      <div class="field"><label for="email">إيميل (اختياري)</label><input class="input" id="email" name="email" type="email" dir="ltr"></div>
      <div class="field"><label for="note">اللي عايز تصحّحه أو تضيفه أو تطلبه</label><textarea class="input" id="note" name="note" placeholder="مثال: العنوان الصح هو…، المواعيد من 4 لـ 10، الرقم اللي يتنشر هو…، أو «عايز الملف يتشال من الدليل»"></textarea></div>
      <input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
      <button class="btn btn-primary" type="submit">ابعت الطلب</button>
    </form>
    <p class="small muted" style="margin-top:14px">اللي بيظهر للناس بعد المراجعة: الاسم، المدينة، العنوان، المواعيد، رقم العيادة. اللي مش بيظهر: رقم موبايلك الشخصي لو مختلف، والإيميل.</p>
    <p class="small muted">لو عايز ملفك يتشال من الدليل نهائيًا، اكتب في خانة الملاحظات «عايز الملف يتشال»، وهنحذف الملف وكل بياناته من الدليل.</p>
  </main>`;
  return layout({ title: 'طالب بالملف', desc: 'صحّح بيانات ملفك في دليل أسنان مصر.', body, active: 'claim' });
}

function reportPage({ done = false, error = '', slug = '' } = {}) {
  const body = `
  <main class="wrap prose">
    <h1>بلّغ عن معلومة غلط</h1>
    <p class="lede">لو لقيت عنوان أو رقم أو مواعيد غلط، قول لنا وهنراجعها من المصدر. البلاغ مش محتاج تسجيل.</p>
    ${done ? `<div class="notice notice-ok">وصلنا البلاغ، شكرًا. هنراجع المعلومة ونصحّحها أو نشيلها.</div>` : ''}
    ${error ? `<div class="notice notice-err">${esc(error)}</div>` : ''}
    <form class="form-card" method="post" action="/report">
      <div class="field"><label for="record">اسم الطبيب أو المركز *</label><input class="input" id="record" name="record" required value="${esc(slug)}"></div>
      <div class="field"><label for="issue">المشكلة *</label>
        <select class="select" id="issue" name="issue" required>
          <option value="address">العنوان غلط</option>
          <option value="phone">الرقم غلط أو مش بتاعه</option>
          <option value="hours">المواعيد غلط</option>
          <option value="closed">العيادة قافلة أو اتنقلت</option>
          <option value="duplicate">الملف مكرر</option>
          <option value="other">حاجة تانية</option>
        </select></div>
      <div class="field"><label for="note">تفاصيل (اختياري)</label><textarea class="input" id="note" name="note"></textarea></div>
      <div class="field"><label for="contact">وسيلة تواصل (اختياري)</label><input class="input" id="contact" name="contact" placeholder="رقم أو إيميل"></div>
      <input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
      <button class="btn btn-primary" type="submit">ابعت البلاغ</button>
    </form>
  </main>`;
  return layout({ title: 'بلّغ عن معلومة غلط', desc: 'بلاغ عن بيانات غلط في دليل أسنان مصر.', body, noindex: true });
}

function compareBar(mode) {
  return `<section class="compare-bar compare-bar-${mode}" data-compare-bar="${mode}" ${mode==='fixed' ? 'hidden' : ''} aria-label="اختيارات المقارنة">
    <div class="compare-bar-copy"><strong>قارن بين الأطباء</strong><span data-compare-count>اختار ٢ أو ٣ أطباء</span></div>
    <div class="compare-items" data-compare-items></div><a class="btn btn-primary" href="/compare" data-compare-open hidden>شوف المقارنة</a>
  </section>`;
}

async function compare(env, url) {
  const slugs = [...new Set(url.searchParams.getAll('p'))].filter(x => /^[\p{L}\p{N}_-]{1,160}$/u.test(x)).slice(0,3);
  const selected = new Map(staticRows.filter(r => slugs.includes(r.slug)).map(r => [r.slug,r]));
  const dbSlugs = slugs.filter(x => !selected.has(x));
  if (dbSlugs.length) {
    const {results=[]} = await env.DB.prepare(`SELECT * FROM records WHERE status='published' AND kind='dentist' AND slug IN (${dbSlugs.map(()=>'?').join(',')})`).bind(...dbSlugs).all();
    for (const r of results) selected.set(r.slug,r);
  }
  const rows = slugs.map(x=>selected.get(x)).filter(r=>r?.kind==='dentist');
  const rhtml = (label,render) => `<tr><th scope="row">${label}</th>${rows.map(r=>`<td>${render(r)}</td>`).join('')}</tr>`;
  const cellText = s => s ? esc(s) : '<span class="muted">غير منشور</span>';
  const hoursCell = r => {
    const h = parseHours(r.hours);
    const days = DAYS.filter(d => h[d]);
    return days.length ? `<dl class="compare-hours">${days.map(d => `<div><dt>${d}</dt><dd dir="ltr">${esc(h[d])}</dd></div>`).join('')}</dl>` : cellText('');
  };
  const body = `<main class="wrap compare-page"><div class="compare-heading"><a href="/search">الرجوع للبحث</a><h1>مقارنة الأطباء</h1><p>شوف التخصص والعنوان ومواعيد العيادة قبل ما تختار. المواعيد المنشورة مش حجز مؤكد.</p></div>
  ${rows.length < 2 ? '<div class="empty"><p>اختار طبيبين أو ثلاثة من نتائج البحث. لو ملف اختفى، اختار طبيب تاني.</p><a class="btn btn-primary" href="/search?kind=dentist">تصفح الأطباء</a></div>' : `
   <p class="small muted compare-scroll-tip">لو مش شايف كل الأطباء، مرّر الجدول يمين أو شمال.</p>
   <div class="compare-scroll" tabindex="0" role="region" aria-label="جدول مقارنة الأطباء. مرّر أفقيًا لو الأعمدة مش كلها ظاهرة.">
   <table class="compare-table"><caption class="sr">بيانات الأطباء المختارين</caption>
   <thead><tr><th scope="col">البيانات</th>${rows.map(r=>`<th scope="col"><a href="/p/${encodeURIComponent(r.slug)}">${esc(r.name)}</a></th>`).join('')}</tr></thead>
   <tbody>${rhtml('التخصص',r=>cellText(r.specialty))}${rhtml('المنطقة',r=>cellText([r.area,r.governorate || GH].filter(Boolean).join('، ')))}${rhtml('العنوان',r=>cellText(r.address))}${rhtml('المواعيد',hoursCell)}${rhtml('الهاتف',r=>parsePhones(r.phones).length ? 'رقم منشور' : cellText(''))}${rhtml('المصدر',r=>r.source_url ? `<a href="${esc(r.source_url)}" rel="noopener noreferrer">${esc(r.source_name || 'صفحة المصدر')}</a>` : cellText(''))}</tbody></table></div>
`}
  </main>`;
  return layout({title:'مقارنة الأطباء',body, noindex:true});
}

/* ---------- المسارات ---------- */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (p.startsWith('/assets/') || p.startsWith('/fonts/') || p === '/favicon.svg') return env.ASSETS.fetch(request);

    try {
      if (request.method === 'POST' && p === '/claim') {
        const f = await request.formData();
        if (f.get('website')) return new Response('ok'); // honeypot
        const name = (f.get('name') || '').toString().trim();
        const phone = (f.get('phone') || '').toString().trim();
        if (!name || !phone) return html(claimPage({ error: 'الاسم ورقم الموبايل مطلوبين.' }), 400);
        await env.DB.prepare(`INSERT INTO claims (record_name, role, phone, email, note, status, created_at) VALUES (?,?,?,?,?, 'new', ?)`)
          .bind(name, (f.get('role') || '').toString(), phone, (f.get('email') || '').toString(), (f.get('note') || '').toString(), new Date().toISOString()).run();
        return html(claimPage({ done: true }));
      }
      if (request.method === 'POST' && p === '/report') {
        const f = await request.formData();
        if (f.get('website')) return new Response('ok');
        const rec = (f.get('record') || '').toString().trim();
        if (!rec) return html(reportPage({ error: 'اسم الطبيب أو المركز مطلوب.' }), 400);
        await env.DB.prepare(`INSERT INTO reports (record_name, issue, note, contact, status, created_at) VALUES (?,?,?,?, 'new', ?)`)
          .bind(rec, (f.get('issue') || '').toString(), (f.get('note') || '').toString(), (f.get('contact') || '').toString(), new Date().toISOString()).run();
        return html(reportPage({ done: true }));
      }

      if (p === '/' || p === '') return html(await home(env));
      if (p === '/search') return html(await search(env, url));
      if (p === '/compare') return html(await compare(env, url));
      if (p === '/about') return html(about(env));
      if (p === '/claim') return html(claimPage());
      if (p === '/report') return html(reportPage({ slug: url.searchParams.get('slug') || '' }));

      if (p.startsWith('/p/')) {
        const slug = decodeURIComponent(p.slice(3));
        const page = await profile(env, slug);
        if (page) return html(page);
        return html(layout({ title: 'الملف مش موجود', body: `<main class="wrap prose"><h1>الملف مش موجود</h1><p>يمكن الرابط قديم أو الملف اتشال. جرّب البحث من <a href="/">الصفحة الرئيسية</a>.</p></main>` }), 404);
      }

      if (p === '/sitemap.xml') {
        const rows = (await env.DB.prepare(`SELECT slug FROM records WHERE status='published'`).all()).results || [];
        const urls = ['/', '/search', '/about'].map((u) => `<url><loc>${SITE.origin}${u}</loc></url>`)
          .concat([...rows, ...staticRows].map((r) => `<url><loc>${SITE.origin}/p/${encodeURIComponent(r.slug)}</loc></url>`));
        return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`, { headers: { 'content-type': 'application/xml; charset=utf-8' } });
      }

      if (p === '/api/stats') {
        const s = await env.DB.prepare(`SELECT COUNT(*) total, SUM(CASE WHEN phones IS NOT NULL AND phones != '[]' THEN 1 ELSE 0 END) phones FROM records WHERE status='published'`).first();
        return new Response(JSON.stringify({total: s.total + staticRows.length, phones: s.phones + staticRows.filter(r=>parsePhones(r.phones).length).length, gharbia: s.total, damietta: damietta.length, governorates: {[GH]: s.total, ...Object.fromEntries(staticCounts.map(r=>[r.governorate,r.n]))}}), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      }
    } catch (e) {
      console.error('ERR', e && e.stack ? e.stack : String(e));
      return html(layout({ title: 'خطأ', body: `<main class="wrap prose"><h1>حصلت مشكلة</h1><p>جرّب تحديث الصفحة بعد شوية.</p></main>` }), 500);
    }

    return html(layout({ title: 'الصفحة مش موجودة', body: `<main class="wrap prose"><h1>الصفحة مش موجودة</h1><p><a href="/">ارجع للصفحة الرئيسية</a></p></main>` }), 404);
  },
};

const html = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' } });

// نشر تجريبي للتحقق من ثبات البيانات: 2026-12-15T08:04:57Z
