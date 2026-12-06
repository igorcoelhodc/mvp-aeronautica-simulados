(function () {
  var THEME_COLORS = {
    padrao: '#1E88E5',
    noturna: '#0F172A',
    radar: '#059669',
    patrouille: '#1D4ED8',
    fumaca: '#15803D',
  };

  var slug = 'padrao';
  try {
    var stored = localStorage.getItem('aa_theme');
    if (stored && Object.prototype.hasOwnProperty.call(THEME_COLORS, stored)) {
      slug = stored;
    }
  } catch (e) {
    slug = 'padrao';
  }

  document.documentElement.dataset.theme = slug;

  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', THEME_COLORS[slug]);
  }
})();
