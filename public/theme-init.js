try {
  var s = JSON.parse(localStorage.getItem('pecule-theme') || '{}');
  var t = s.theme || 'dark';
  var dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  if (s.accent) document.documentElement.dataset.accent = s.accent;
  if (s.style) document.documentElement.dataset.style = s.style;
  if (s.style === 'emeraude') document.documentElement.classList.add('dark');
  if (s.style === 'minimal' || s.style === 'brutal' || s.style === 'pastel') document.documentElement.classList.remove('dark');
} catch (e) {}
