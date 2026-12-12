/* BandTime web — language handling (EN / SR)
 *
 * Two kinds of pages:
 *  1. Mirrored pages (/, /support, /privacy, /terms and their /sr/ copies).
 *     Each page declares <link rel="alternate" hreflang="..."> tags; this script
 *     reads them to find the other language. English pages send visitors to the
 *     Serbian copy when they picked SR before, or when their browser prefers a
 *     BCS language and they have not picked anything yet. Serbian pages never
 *     redirect, so a shared /sr/ link always opens in Serbian.
 *  2. In-place pages (/confirmed, /join, /open). Their URLs come from emails and
 *     deep links and must not change, so the page translates itself:
 *     BT.localize(dict) swaps every [data-i18n] element for its Serbian text.
 *
 * Load this script in <head>, after the hreflang links.
 */
(function () {
  var STORAGE_KEY = 'bandtime_lang';
  var SUPPORTED = ['en', 'sr'];
  var BCS = /^(sr|hr|bs|sh|cnr|me)(-|$)/i;

  function getStored() {
    try {
      var v = localStorage.getItem(STORAGE_KEY);
      return SUPPORTED.indexOf(v) === -1 ? null : v;
    } catch (e) {
      return null;
    }
  }

  function setStored(lang) {
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (e) {
      /* private mode: choice just won't persist */
    }
  }

  function browserPrefersSr() {
    var langs = navigator.languages && navigator.languages.length
      ? navigator.languages
      : [navigator.language || ''];
    return BCS.test(langs[0] || '');
  }

  function preferredLang() {
    return getStored() || (browserPrefersSr() ? 'sr' : 'en');
  }

  function alternateHref(lang) {
    var link = document.querySelector('link[rel="alternate"][hreflang="' + lang + '"]');
    if (!link) return null;
    try {
      return new URL(link.getAttribute('href'), location.href).pathname;
    } catch (e) {
      return null;
    }
  }

  var html = document.documentElement;
  var pageLang = (html.getAttribute('lang') || 'en').slice(0, 2);
  var mirrored = !!document.querySelector('link[rel="alternate"][hreflang="sr"]');

  // 1. Mirrored English page: honour a saved / browser preference for Serbian.
  if (mirrored && pageLang === 'en' && preferredLang() === 'sr') {
    var srPath = alternateHref('sr');
    if (srPath && srPath !== location.pathname) {
      location.replace(srPath + location.search + location.hash);
      return;
    }
  }

  // 2. In-place page: decide the language now so <html lang> is right early.
  var inPlace = html.hasAttribute('data-i18n-inplace');
  if (inPlace) {
    pageLang = preferredLang();
    html.setAttribute('lang', pageLang);
  }

  var BT = {
    lang: pageLang,
    /* Pick the string for the current language. */
    t: function (en, sr) {
      return BT.lang === 'sr' ? sr : en;
    },
    /* Swap [data-i18n] elements to Serbian (in-place pages only). */
    localize: function (dict) {
      if (BT.lang !== 'sr' || !dict) return;
      if (dict._title) document.title = dict._title;
      var nodes = document.querySelectorAll('[data-i18n]');
      for (var i = 0; i < nodes.length; i++) {
        var key = nodes[i].getAttribute('data-i18n');
        if (Object.prototype.hasOwnProperty.call(dict, key)) nodes[i].innerHTML = dict[key];
      }
      var labels = document.querySelectorAll('[data-i18n-label]');
      for (var j = 0; j < labels.length; j++) {
        var lk = labels[j].getAttribute('data-i18n-label');
        if (Object.prototype.hasOwnProperty.call(dict, lk)) labels[j].setAttribute('aria-label', dict[lk]);
      }
    },
  };
  window.BT = BT;

  function markSwitcher() {
    var items = document.querySelectorAll('.lang-switch [data-lang]');
    for (var i = 0; i < items.length; i++) {
      var on = items[i].getAttribute('data-lang') === BT.lang;
      items[i].classList.toggle('active', on);
      if (on) items[i].setAttribute('aria-current', 'true');
      else items[i].removeAttribute('aria-current');
    }
  }

  // Remember the visitor's choice when they use the switcher.
  document.addEventListener('click', function (ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest('.lang-switch [data-lang]') : null;
    if (!el) return;
    var lang = el.getAttribute('data-lang');
    setStored(lang);
    if (el.tagName === 'A') {
      // Keep the section the visitor was looking at (e.g. /#pricing → /sr/#pricing).
      if (location.hash && el.getAttribute('href').indexOf('#') === -1) {
        ev.preventDefault();
        location.href = el.getAttribute('href') + location.hash;
      }
    } else {
      ev.preventDefault();
      if (lang !== BT.lang) location.reload();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', markSwitcher);
  } else {
    markSwitcher();
  }
})();
