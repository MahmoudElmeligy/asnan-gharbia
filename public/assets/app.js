/* Search controls and a private compare selection on this device. */
document.addEventListener('change', (e) => {
  const t = e.target;
  if (!(t instanceof HTMLSelectElement)) return;
  const form = t.closest('form[action="/search"]');
  if (!form) return;
  if (t.name === 'gov' && form.elements.area) form.elements.area.value = '';
  if (!form.elements.q?.value.trim()) form.requestSubmit();
});

(() => {
  const key = 'asnan.compare.v1';
  let selected = [];
  try {
    const stored = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(stored)) selected = stored.filter(r => typeof r?.slug === 'string' && typeof r.name === 'string').slice(0,3);
  } catch {}
  const buttons = Array.from(document.querySelectorAll('[data-compare-slug]'));
  const bars = Array.from(document.querySelectorAll('[data-compare-bar]'));
  const sync = () => {
    const query = new URLSearchParams();
    selected.forEach(r => query.append('p',r.slug));
    buttons.forEach(b => {
      const checked = selected.some(r => r.slug === b.dataset.compareSlug);
      b.setAttribute('aria-pressed', String(checked));
      b.textContent = checked ? 'مُضاف للمقارنة' : 'أضف للمقارنة';
      b.hidden = false;
    });
    bars.forEach(bar => {
      bar.hidden = bar.dataset.compareBar === 'fixed' && !selected.length;
      const count = bar.querySelector('[data-compare-count]');
      count.textContent = selected.length ? `اخترت ${selected.length} من ٣` : 'اختار ٢ أو ٣ أطباء';
      const links = bar.querySelector('[data-compare-items]');
      links.replaceChildren(...selected.map(r => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'compare-item'; b.textContent = r.name + ' ×';
        b.setAttribute('aria-label', 'احذف من المقارنة: ' + r.name);
        b.addEventListener('click', () => { selected = selected.filter(x => x.slug !== r.slug); save(); });
        return b;
      }));
      const action = bar.querySelector('[data-compare-open]');
      action.hidden = selected.length < 2;
      action.href = '/compare?' + query.toString();
    });
    document.body.classList.toggle('has-compare', bars.some(b => b.dataset.compareBar==='fixed' && !b.hidden));
  };
  const save = () => {
    try { localStorage.setItem(key, JSON.stringify(selected)); } catch {}
    const live = document.querySelector('[data-compare-live]');
    if (live) live.textContent = `عدد الملفات المختارة للمقارنة: ${selected.length}`;
    sync();
  };
  buttons.forEach(b => b.addEventListener('click', () => {
    const slug = b.dataset.compareSlug;
    if (selected.some(r => r.slug === slug)) selected = selected.filter(r => r.slug !== slug);
    else if (selected.length < 3) selected.push({slug,name:b.dataset.compareName});
    else {
      const note = document.querySelector('[data-compare-live]');
      if (note) note.textContent = 'الحد ٣ أطباء. شيل ملف الأول لو عايز تضيف غيره.';
      const visible = bars.find(x => !x.hidden)?.querySelector('[data-compare-count]');
      if (visible) visible.textContent = 'اختارت ٣ بالفعل. شيل اسم عشان تضيف غيره.';
      return;
    }
    save();
  }));
  sync();
})();
