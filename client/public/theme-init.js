// Pasang tema yang tersimpan di perangkat ini SEBELUM halaman digambar (supaya tidak ada kedipan putih).
// Isinya dihitung & disimpan oleh src/lib/theme.js. Harus berupa file sendiri: server menolak skrip di dalam HTML.
(function () {
  try {
    var d = JSON.parse(localStorage.getItem('ssmerp_theme') || 'null');
    if (!d || !d.theme || !d.view) return;
    var dark = d.theme.mode === 'dark'
      || (d.theme.mode === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var v = d.view[dark ? 'dark' : 'light'];
    if (!v) return;
    var root = document.documentElement;
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (v.side) root.setAttribute('data-side', v.side);
    if (v.css) {
      var st = document.createElement('style');
      st.id = 'ssm-theme';
      st.textContent = v.css;
      document.head.appendChild(st);
    }
    if (v.bar) {
      var m = document.createElement('meta');
      m.name = 'theme-color';
      m.content = v.bar;
      document.head.appendChild(m);
    }
  } catch (e) { /* tanpa tema tersimpan: tampilan bawaan */ }
})();
