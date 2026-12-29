/* =========================================================
   우리 집 책장 — 도서명 직접 검색 (화면)
   ---------------------------------------------------------
   책 기록 화면의 'ISBN으로 찾기' 아래에 붙는 검색 상자입니다.
   제목으로 찾은 목록에서 '한글책 등록' / '영어책 등록'을 누르면
   지금 고른 아이의 책장에 바로 담깁니다(읽은 날짜는 아래 입력값).

   검색·상세 조회는 shelf-data.js 가 처리합니다:
     GET /api/search?q=&limit=&child=   → 책 목록
     window.__shelf.detail(detailUrl)   → ISBN·쪽수 채우기
     POST /api/records?child=           → 책장에 저장(가족 동기화)
   ========================================================= */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var inputEl = null;
  var dateEl = null;
  var statusEl = null;
  var listEl = null;
  var formEl = null;
  var searchSeq = 0;

  function todayStr() {
    var d = new Date();
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
      .map(function (n) { return String(n).padStart(2, '0'); }).join('-');
  }

  /* 지금 보고 있는 아이 책장 (화면의 '이예현의 책장' 제목에서 읽습니다) */
  function currentChild() {
    var t = $('child-title');
    if (!t || t.hidden) return '';
    var s = t.textContent || '';
    if (s.indexOf('예현') !== -1) return 'yehyun';
    if (s.indexOf('예서') !== -1) return 'yeseo';
    return '';
  }

  function setStatus(msg) {
    if (!statusEl) return;
    statusEl.textContent = msg || '';
    statusEl.hidden = !msg;
  }

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    el.classList.remove('toast-in');
    /* 다시 붙여야 애니메이션이 매번 돕니다 */
    void el.offsetWidth;
    el.classList.add('toast-in');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3000);
  }
  window.__shelfToast = toast;

  function bylineText(b) {
    var parts = [];
    if (b.author) parts.push(b.author);
    if (b.publisher) parts.push(b.publisher);
    if (b.pages) parts.push(b.pages + '\uCABD');
    return parts.join(' \u00B7 ');
  }

  function makeCover(b) {
    var cover = document.createElement('div');
    cover.className = 'cover';
    if (b.cover) {
      var img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.src = b.cover;
      img.addEventListener('error', function () {
        cover.textContent = '\uD45C\uC9C0 \uC5C6\uC74C';
      });
      cover.appendChild(img);
    } else {
      cover.textContent = '\uD45C\uC9C0 \uC5C6\uC74C';
    }
    return cover;
  }

  function shelfLabel(lang) { return lang === 'ko' ? '\uD55C\uAE00\uCC45' : '\uC601\uC5B4\uCC45'; }

  function makeAddButton(b, lang) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'add-' + lang;
    if (b.language === lang) btn.classList.add('natural');
    if (b.inShelf && b.inShelf[lang]) {
      btn.textContent = shelfLabel(lang) + '\uC5D0 \uC788\uC74C';
      btn.disabled = true;
      btn.classList.add('done');
    } else {
      btn.textContent = shelfLabel(lang) + ' \uB4F1\uB85D';
      btn.addEventListener('click', function () { addToShelf(b, lang, btn); });
    }
    return btn;
  }

  function render(list) {
    if (!listEl) return;
    listEl.replaceChildren();
    list.forEach(function (b) {
      var li = document.createElement('li');
      li.className = 'hit';

      var body = document.createElement('div');
      body.className = 'hit-body';

      var title = document.createElement('span');
      title.className = 'hit-title';
      title.textContent = b.title;
      body.appendChild(title);

      var by = bylineText(b);
      if (by) {
        var byline = document.createElement('span');
        byline.className = 'hit-byline';
        byline.textContent = by;
        body.appendChild(byline);
      }

      if (b.isbn) {
        var isbn = document.createElement('span');
        isbn.className = 'hit-isbn';
        isbn.textContent = 'ISBN ' + b.isbn;
        body.appendChild(isbn);
      }

      var actions = document.createElement('div');
      actions.className = 'hit-actions';
      actions.appendChild(makeAddButton(b, 'ko'));
      actions.appendChild(makeAddButton(b, 'en'));
      body.appendChild(actions);

      li.appendChild(makeCover(b));
      li.appendChild(body);
      listEl.appendChild(li);
    });
  }

  function runSearch() {
    var q = inputEl ? String(inputEl.value || '').replace(/\s+/g, ' ').trim() : '';
    if (!q) {
      setStatus('\uB3C4\uC11C\uBA85\uC744 \uC785\uB825\uD574 \uC8FC\uC138\uC694.');
      if (inputEl) inputEl.focus();
      return;
    }
    var seq = ++searchSeq;
    setStatus('\uB3C4\uC11C\uBA85\uC73C\uB85C \uCC3E\uACE0 \uC788\uC5B4\uC694\u2026');
    if (listEl) listEl.replaceChildren();
    var child = currentChild();
    var url = '/api/search?' + new URLSearchParams({ q: q, limit: '10', child: child });

    fetch(url)
      .then(function (res) {
        return res.json().then(function (body) {
          if (!res.ok) throw new Error((body && body.error) || '\uAC80\uC0C9\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694.');
          return body;
        });
      })
      .then(function (body) {
        if (seq !== searchSeq) return;
        var results = (body && body.results) || [];
        if (!results.length) {
          setStatus('\uACB0\uACFC\uB97C \uCC3E\uC9C0 \uBABB\uD588\uC5B4\uC694. \uB2E4\uB978 \uB0B1\uB9D0\uB85C \uCC3E\uC544\uBCF4\uC138\uC694.');
          return;
        }
        render(results);
        setStatus(results.length + '\uAD8C\uC744 \uCC3E\uC558\uC5B4\uC694. \uB2F4\uC744 \uCC45\uC7A5\uC744 \uB204\uB974\uC138\uC694.');
      })
      .catch(function (e) {
        if (seq !== searchSeq) return;
        setStatus((e && e.message) || '\uAC80\uC0C9\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC7A0\uC2DC \uD6C4 \uB2E4\uC2DC \uD574 \uC8FC\uC138\uC694.');
      });
  }

  /* 검색 결과 + (필요하면) 알라딘 상세 페이지 정보를 합칩니다 */
  function fillFromDetail(b) {
    if (b.isbn) return Promise.resolve(b);
    if (!b.detailUrl || !window.__shelf || !window.__shelf.detail) return Promise.resolve(b);
    return window.__shelf.detail(b.detailUrl).then(function (d) {
      if (!d) return b;
      return {
        title: b.title || d.title,
        author: b.author || d.author,
        publisher: b.publisher || d.publisher,
        pages: b.pages || d.pages,
        isbn: b.isbn || d.isbn,
        cover: b.cover || d.cover,
        details: d
      };
    }, function () { return b; });
  }

  function addToShelf(b, lang, btn) {
    var child = currentChild();
    if (!child) {
      setStatus('\uCC45\uC7A5\uC744 \uBA3C\uC800 \uACE8\uB77C \uC8FC\uC138\uC694.');
      return;
    }
    if (btn.disabled) return;
    var siblings = btn.parentNode ? [].slice.call(btn.parentNode.querySelectorAll('button')) : [btn];
    var original = btn.textContent;
    siblings.forEach(function (x) { x.disabled = true; });
    btn.textContent = '\uC900\uBE44 \uC911\u2026';
    var date = (dateEl && dateEl.value) || todayStr();

    fillFromDetail(b)
      .then(function (book) {
        return fetch('/api/records?' + new URLSearchParams({ child: child }), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: book.title || b.title,
            author: book.author || '',
            publisher: book.publisher || '',
            isbn: book.isbn || '',
            pages: book.pages || '',
            cover: book.cover || '',
            date: date,
            language: lang,
            rating: ''
          })
        });
      })
      .then(function (res) {
        return res.json().then(function (body) {
          if (!res.ok) throw new Error((body && body.error) || '\uB4F1\uB85D\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694.');
          return body;
        });
      })
      .then(function () {
        var label = shelfLabel(lang);
        b.inShelf = b.inShelf || { ko: false, en: false };
        b.inShelf[lang] = true;
        btn.textContent = label + '\uC5D0 \uB2F4\uAE40';
        btn.classList.add('done');
        toast('\u300E' + b.title + '\u300F ' + label + ' \uCC45\uC7A5\uC5D0 \uB4F1\uB85D\uD588\uC5B4\uC694!');
        setStatus('');
        siblings.forEach(function (x) { if (x !== btn) x.disabled = false; });
      })
      .catch(function (e) {
        btn.textContent = original;
        siblings.forEach(function (x) { x.disabled = false; });
        setStatus((e && e.message) || '\uB4F1\uB85D\uD558\uC9C0 \uBABB\uD588\uC5B4\uC694. \uC7A0\uC2DC \uD6C4 \uB2E4\uC2DC \uB20C\uB7EC \uC8FC\uC138\uC694.');
      });
  }

  function init() {
    formEl = $('title-search');
    inputEl = $('search-q');
    dateEl = $('search-date');
    statusEl = $('search-status');
    listEl = $('search-results');
    if (!formEl || !inputEl) return;

    if (dateEl && !dateEl.value) dateEl.value = todayStr();

    formEl.addEventListener('submit', function (e) {
      e.preventDefault();
      inputEl.blur();
      runSearch();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
