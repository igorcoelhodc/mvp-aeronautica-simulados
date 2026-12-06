(function () {
  var THEME_COLORS = {
    padrao: '#1E88E5',
    radar: '#06100C',
    noturna: '#0B1120',
    fumaca: '#0F5132',
    patrouille: '#0B1F4B',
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
