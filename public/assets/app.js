/* تفاعلات بسيطة: الفلتر بيتطبق لوحده لما تغيّر الاختيار */
document.addEventListener('change', function (e) {
  var t = e.target;
  if (!t || !t.matches || !t.matches('select')) return;
  var form = t.closest('form');
  if (!form || !form.matches('form[action="/search"]')) return;
  if (form.querySelector('input[name="q"]') && form.querySelector('input[name="q"]').value.trim()) return;
  form.submit();
});
