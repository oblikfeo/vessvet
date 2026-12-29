/* Весь свет — логика страницы: формы, шапка, диалоги, письма, отзывы. Без зависимостей. */
(function () {
  'use strict';

  var CONFIG = {
    endpoint: 'send.php',        // обработчик заявок; если он на другом домене — полный https-адрес
    // Отправка через EmailJS (для хостинга без PHP). Если заполнено, send.php не используется,
    // а поле загрузки файлов скрывается: EmailJS файлы не пересылает. Ключ публичный, это нормально.
    emailjs: { serviceId: 'service_dq5xm29', templateId: 'template_3venlpe', publicKey: 'v-7auv5vOY-kY5tiN' },
    metrikaId: 0,                // номер счётчика Метрики; 0 — цели не отправляются
    goals: { list: 'list_sent', callback: 'callback_sent' },
    maxTotalBytes: 20 * 1024 * 1024,
    extensions: ['xls', 'xlsx', 'pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'],
    phoneDisplay: '+7 (3812) 38-75-35',
    phoneHref: 'tel:+73812387535',
    email: 'vs@lampastar.ru'
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  /* ---------- шапка ---------- */
  var head = $('.site-head');
  var sentinel = $('#head-sentinel');
  if (head && sentinel && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (entries) {
      head.classList.toggle('is-stuck', !entries[0].isIntersecting);
    }, { threshold: 0 }).observe(sentinel);
  }

  /* Точка на линии меню следует за текущим разделом */
  var nav = $('.nav');
  var navDot = $('.nav-dot');
  if (nav && navDot && 'IntersectionObserver' in window) {
    var links = $$('a', nav);
    var setActive = function (link) {
      links.forEach(function (a) { a.classList.toggle('is-active', a === link); });
      if (!link) { navDot.style.opacity = 0; return; }
      navDot.style.opacity = 1;
      navDot.style.transform = 'translateX(' + (link.offsetLeft + link.offsetWidth / 2) + 'px)';
    };
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          setActive(links.filter(function (a) { return a.getAttribute('href') === '#' + e.target.id; })[0] || null);
        }
      });
    }, { rootMargin: '-35% 0px -60% 0px' });
    links.forEach(function (a) {
      var target = $(a.getAttribute('href'));
      if (target) spy.observe(target);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { setActive($('a.is-active', nav)); });
    }
  }

  /* ---------- телефон ---------- */
  function phoneDigits(v) {
    var d = String(v).replace(/\D/g, '');
    if (d.length === 11 && (d[0] === '8' || d[0] === '7')) d = d.slice(1);
    return d;
  }
  function formatPhone(value) {
    var d = String(value).replace(/\D/g, '');
    if (!d) return '';
    if (d[0] === '8' || d[0] === '7') d = d.slice(1);
    d = d.slice(0, 10);
    var out = '+7';
    if (d.length) out += ' (' + d.slice(0, 3);
    if (d.length >= 3) out += ')';
    if (d.length > 3) out += ' ' + d.slice(3, 6);
    if (d.length > 6) out += '-' + d.slice(6, 8);
    if (d.length > 8) out += '-' + d.slice(8, 10);
    return out;
  }
  $$('input[type=tel]').forEach(function (input) {
    input.addEventListener('input', function (e) {
      if (e.inputType && e.inputType.indexOf('delete') === 0) return; // не мешаем стирать
      input.value = formatPhone(input.value);
    });
    input.addEventListener('blur', function () { input.value = formatPhone(input.value); });
  });

  /* ---------- формы ---------- */
  function fmtSize(b) {
    return b < 1024 * 1024 ? Math.max(1, Math.round(b / 1024)) + ' КБ' : (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' МБ';
  }
  function reachGoal(name) {
    if (CONFIG.metrikaId && window.ym) window.ym(CONFIG.metrikaId, 'reachGoal', name);
  }

  $$('form[data-lead]').forEach(function (form) {
    var kind = form.getAttribute('data-lead');
    var input = $('input[type=file]', form);
    var drop = $('.drop', form);
    var list = $('.files', form);
    var fileErr = $('[data-file-err]', form);
    var phone = $('input[type=tel]', form);
    var phoneErr = $('[data-phone-err]', form);
    var email = $('input[type=email]', form);
    var emailErr = $('[data-email-err]', form);
    var formErr = $('p.form-err', form);
    var submit = $('button[type=submit]', form);
    var files = [];

    function renderFiles() {
      if (!list) return;
      list.textContent = '';
      files.forEach(function (f, i) {
        var li = document.createElement('li');
        var name = document.createElement('span'); name.className = 'f-name'; name.textContent = f.name;
        var size = document.createElement('span'); size.className = 'f-size'; size.textContent = fmtSize(f.size);
        var rm = document.createElement('button');
        rm.type = 'button'; rm.textContent = '×'; rm.setAttribute('aria-label', 'Убрать файл ' + f.name);
        rm.addEventListener('click', function () { files.splice(i, 1); renderFiles(); });
        li.appendChild(name); li.appendChild(size); li.appendChild(rm);
        list.appendChild(li);
      });
    }

    function addFiles(incoming) {
      var problems = [];
      var total = files.reduce(function (s, f) { return s + f.size; }, 0);
      Array.prototype.forEach.call(incoming, function (f) {
        var ext = (f.name.split('.').pop() || '').toLowerCase();
        if (CONFIG.extensions.indexOf(ext) < 0) { problems.push(f.name + ': этот формат не принимаем'); return; }
        if (total + f.size > CONFIG.maxTotalBytes) { problems.push(f.name + ': вместе с другими файлами больше 20 МБ'); return; }
        if (files.some(function (x) { return x.name === f.name && x.size === f.size; })) return;
        files.push(f); total += f.size;
      });
      if (fileErr) fileErr.textContent = problems.join('. ');
      renderFiles();
    }

    if (input) {
      input.addEventListener('change', function () { addFiles(input.files); input.value = ''; });
      ['dragenter', 'dragover'].forEach(function (t) {
        drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('is-over'); });
      });
      ['dragleave', 'dragend', 'drop'].forEach(function (t) {
        drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('is-over'); });
      });
      drop.addEventListener('drop', function (e) { addFiles(e.dataTransfer.files); });
    }

    function showPhoneError(msg) {
      phone.closest('.field').classList.toggle('has-error', !!msg);
      phone.setAttribute('aria-invalid', msg ? 'true' : 'false');
      phoneErr.textContent = msg || '';
    }
    phone.addEventListener('input', function () { if (phoneErr.textContent) showPhoneError(''); });

    function showEmailError(msg) {
      if (!email) return;
      email.closest('.field').classList.toggle('has-error', !!msg);
      email.setAttribute('aria-invalid', msg ? 'true' : 'false');
      emailErr.textContent = msg || '';
    }
    if (email) email.addEventListener('input', function () { if (emailErr.textContent) showEmailError(''); });

    function showThanks() {
      var tpl = $('#thanks-' + kind);
      var box = tpl.content.firstElementChild.cloneNode(true);
      var scope = form.closest('[data-form-scope]') || form;
      var keep = Array.prototype.slice.call(scope.children);
      keep.forEach(function (el) { el.hidden = true; });
      scope.appendChild(box);
      var title = $('h3', box);
      title.setAttribute('tabindex', '-1');
      title.focus({ preventScroll: true });
      box.scrollIntoView({ block: 'center' });
      var again = $('[data-again]', box);
      if (again) {
        again.addEventListener('click', function () {
          form.reset(); files = []; renderFiles();
          box.remove();
          keep.forEach(function (el) { el.hidden = false; });
        });
      }
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      formErr.textContent = '';
      var digits = phoneDigits(phone.value);
      if (digits.length !== 10) {
        showPhoneError('Укажите телефон, 10 цифр после +7');
        phone.focus();
        return;
      }
      showPhoneError('');
      var mail = email ? email.value.trim() : '';
      if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) {
        showEmailError('Проверьте email: например, name@company.ru');
        email.focus();
        return;
      }
      showEmailError('');

      var data = new FormData(form);
      data.delete('files[]');
      files.forEach(function (f) { data.append('files[]', f, f.name); });
      data.set('form', kind);
      data.set('page', location.href);

      var label = submit.textContent;
      submit.disabled = true;
      submit.textContent = 'Отправляем…';

      sendLead(data)
        .then(function () {
          reachGoal(CONFIG.goals[kind]);
          showThanks();
        })
        .catch(function () {
          formErr.textContent = '';
          formErr.append('Заявка не ушла. Позвоните ');
          var tel = document.createElement('a'); tel.href = CONFIG.phoneHref; tel.textContent = CONFIG.phoneDisplay;
          formErr.append(tel, ' или напишите на ');
          var mail = document.createElement('a'); mail.href = 'mailto:' + CONFIG.email; mail.textContent = CONFIG.email;
          formErr.append(mail, '.');
        })
        .finally(function () {
          submit.disabled = false;
          submit.textContent = label;
        });
    });
  });

  /* Отправка заявки: через EmailJS, если он настроен, иначе в send.php */
  function sendLead(data) {
    var ej = CONFIG.emailjs;
    if (!ej || !ej.serviceId) {
      return fetch(CONFIG.endpoint, { method: 'POST', body: data, headers: { Accept: 'application/json' } })
        .then(function (r) {
          return r.json().catch(function () { return { ok: false }; }).then(function (j) {
            if (!r.ok || !j.ok) throw new Error(j.error || 'send');
            return j;
          });
        });
    }
    if (data.get('company_site')) return Promise.resolve({ ok: true }); // ловушка для ботов
    var get = function (k) { return String(data.get(k) || '').trim(); };
    var kindName = get('form') === 'callback' ? 'Обратный звонок' : 'Заявка на расчёт';
    var details = [
      'Форма: ' + kindName,
      get('email') && 'Email: ' + get('email'),
      get('text') && 'Что требуется: ' + get('text'),
      get('comment') && 'Комментарий: ' + get('comment'),
      'Страница: ' + get('page')
    ].filter(Boolean).join('\n');
    // Шаблон EmailJS со старого сайта выводит только {{name}} и {{phone}}, поэтому подробности
    // дописаны и в name. Остальные поля передаются отдельно, их можно вывести в шаблоне.
    var params = {
      name: (get('name') || 'Без имени') + '\n' + details,
      phone: get('phone'),
      client_name: get('name'),
      email: get('email'),
      text: get('text'),
      comment: get('comment'),
      form: kindName,
      page: get('page'),
      reply_to: get('email')
    };
    return fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ service_id: ej.serviceId, template_id: ej.templateId, user_id: ej.publicKey, template_params: params })
    }).then(function (r) {
      if (!r.ok) throw new Error('emailjs');
      return { ok: true };
    });
  }
  if (CONFIG.emailjs && CONFIG.emailjs.serviceId) {
    $$('.drop').forEach(function (el) { el.style.display = 'none'; });
    $$('.form-note').forEach(function (el) {
      el.textContent = el.textContent.replace('Прикрепите спецификацию, фото списка или напишите, что требуется.', 'Напишите, что требуется: список или артикулы.');
    });
  }

  /* Комментарий раскрываем только по запросу, поле не занимает место в первом экране */
  $$('.more').forEach(function (d) {
    d.addEventListener('toggle', function () {
      if (d.open) { var t = $('textarea', d); if (t) t.focus(); }
    });
  });

  /* ---------- диалоги ---------- */
  var callback = $('#callback');
  $$('[data-callback]').forEach(function (btn) {
    btn.addEventListener('click', function () { if (callback.showModal) callback.showModal(); });
  });

  /* Заявка на расчёт в модальном окне. Без поддержки dialog ссылка ведёт к форме в подвале. */
  var listModal = $('#list-modal');
  $$('[data-open-list]').forEach(function (btn) {
    btn.addEventListener('click', function (e) {
      if (!listModal || !listModal.showModal) return;
      e.preventDefault();
      listModal.showModal();
    });
  });
  $$('dialog').forEach(function (dlg) {
    dlg.addEventListener('click', function (e) {
      if (e.target === dlg || e.target.closest('.dlg-close')) dlg.close();
    });
  });

  /* ---------- просмотр писем ---------- */
  var lb = $('#lightbox');
  if (lb) {
    var thumbs = $$('.letters button');
    var img = $('img', lb);
    var cur = $('[data-cur]', lb);
    var idx = 0;
    var show = function (i) {
      idx = (i + thumbs.length) % thumbs.length;
      img.src = thumbs[idx].getAttribute('data-full');
      img.alt = $('img', thumbs[idx]).alt;
      cur.textContent = idx + 1;
    };
    thumbs.forEach(function (t, i) {
      t.addEventListener('click', function () { show(i); lb.showModal(); });
    });
    $('[data-prev]', lb).addEventListener('click', function () { show(idx - 1); });
    $('[data-next]', lb).addEventListener('click', function () { show(idx + 1); });
    lb.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') show(idx - 1);
      if (e.key === 'ArrowRight') show(idx + 1);
    });
  }

  /* Отзывы. Сохранённая копия работает и без доступа к GitHub. */
  var rvSec = $('#reviews');
  var rvData = null;
  try { rvData = JSON.parse(($('#reviews-data') || {}).textContent || 'null'); } catch (e) {}
  function drawReviews(rvData) {
    if (rvSec && rvData && rvData.items && rvData.items.length) {
      var track = $('.rv-track', rvSec);
      var plural = function (n, one, few, many) {
        var a = n % 10, b = n % 100;
        return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
      };
      var fmtDate = function (iso) {
        var d = new Date(iso + 'T12:00:00');
        if (isNaN(d)) return '';
        return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.?$/, '');
      };
      var el = function (tag, cls, text) {
        var n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
      };

      if (rvData.rating) $('[data-rv-rating]', rvSec).textContent = String(rvData.rating).replace('.', ',');
      if (rvData.count) $('[data-rv-count]', rvSec).textContent = rvData.count + ' ' + plural(rvData.count, 'отзыв', 'отзыва', 'отзывов') + ' в 2ГИС';
      if (rvData.source) $('[data-rv-link]', rvSec).href = rvData.source;

      rvData.items.forEach(function (r) {
        var li = el('li', 'rv-card');
        var top = el('div', 'rv-top');
        if (r.rating) {
          var stars = Math.max(1, Math.min(5, Math.round(r.rating)));
          var st = el('span', 'rv-stars');
          st.setAttribute('role', 'img');
          st.setAttribute('aria-label', 'Оценка ' + stars + ' из 5');
          st.appendChild(document.createTextNode('★★★★★'.slice(0, stars)));
          if (stars < 5) st.appendChild(el('i', null, '★★★★★'.slice(stars)));
          top.appendChild(st);
        }
        if (r.date) {
          var t = el('time', null, fmtDate(r.date));
          t.dateTime = r.date;
          top.appendChild(t);
        }
        li.appendChild(top);
        li.appendChild(el('p', 'rv-text', r.text || ''));
        if (r.reply) {
          var rep = el('div', 'rv-reply');
          rep.appendChild(el('b', null, 'Ответ компании'));
          rep.appendChild(document.createTextNode(r.reply));
          li.appendChild(rep);
        }
        li.appendChild(el('p', 'rv-author', r.author || 'Клиент'));
        track.appendChild(li);
      });
      rvSec.hidden = false;

      /* «Читать целиком» — у обрезанных текстов; «Ответ компании» — если текст влез, а ответ есть */
      var addMore = function () {
        $$('.rv-card', track).forEach(function (card) {
          if ($('.rv-more', card)) return;
          var text = $('.rv-text', card);
          var clipped = text.scrollHeight - text.clientHeight > 1;
          var reply = $('.rv-reply', card);
          if (!clipped && !reply) return;
          var label = clipped ? 'Читать целиком' : 'Ответ компании';
          var btn = el('button', 'rv-more', label);
          btn.type = 'button';
          btn.setAttribute('aria-expanded', 'false');
          btn.addEventListener('click', function () {
            var open = card.classList.toggle('is-open');
            btn.setAttribute('aria-expanded', open ? 'true' : 'false');
            btn.textContent = open ? 'Свернуть' : label;
          });
          text.insertAdjacentElement('afterend', btn);
        });
      };
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(addMore); else addMore();

      /* Стрелки листают на столько карточек, сколько видно, у краёв гаснут */
      var prev = $('[data-rv-prev]', rvSec);
      var next = $('[data-rv-next]', rvSec);
      var syncArrows = function () {
        var max = track.scrollWidth - track.clientWidth;
        prev.disabled = track.scrollLeft <= 2;
        next.disabled = track.scrollLeft >= max - 2;
      };
      var step = function (dir) {
        var card = $('.rv-card', track);
        if (!card) return;
        var gap = parseFloat(getComputedStyle(track).columnGap) || 0;
        var per = Math.max(1, Math.floor((track.clientWidth + gap) / (card.offsetWidth + gap)));
        track.scrollBy({ left: dir * per * (card.offsetWidth + gap) });
      };
      prev.addEventListener('click', function () { step(-1); });
      next.addEventListener('click', function () { step(1); });
      track.addEventListener('scroll', syncArrows, { passive: true });
      window.addEventListener('resize', syncArrows);
      syncArrows();
    }
  }

  if (rvSec && rvData) {
    var rendered = false;
    function showReviews(data) {
      if (rendered) return;
      drawReviews(data);
      rendered = true;
    }
    function mergeReviews(data) {
      if (data.source !== rvData.source || !Number.isInteger(data.count) || data.count < 1 ||
          !(typeof data.rating === 'number' && data.rating > 0 && data.rating <= 5) ||
          !Array.isArray(data.items) || !data.items.length || data.items.length > 50 ||
          !data.items.every(function (r) {
            return r && typeof r.author === 'string' && r.author.trim() && r.author.length < 150 &&
              typeof r.text === 'string' && r.text.trim() && r.text.length <= 12000;
          })) throw Error('Invalid review data');
      var seen = new Set();
      var items = data.items.map(function (r) {
        return {author:r.author, text:r.text};
      }).concat(rvData.items).filter(function (r) {
        var key = (r.author + ' ' + r.text).toLowerCase().replace(/\s+/g,'');
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return {source:rvData.source, count:data.count, rating:data.rating, items:items};
    }
    var fallback = rvData;
    try {
      var cached = JSON.parse(localStorage.getItem('lampastar-reviews-v1'));
      if (cached) fallback = mergeReviews(cached);
    } catch (e) {}
    var timer = setTimeout(function () { showReviews(fallback); }, 2000);
    fetch('https://raw.githubusercontent.com/oblikfeo/vessvet/reviews-data/site/reviews.json', {
      credentials:'omit', referrerPolicy:'no-referrer'
    }).then(function (res) {
      if (!res.ok) throw Error('Reviews unavailable');
      return res.json();
    }).then(function (data) {
      var fresh = mergeReviews(data);
      try { localStorage.setItem('lampastar-reviews-v1', JSON.stringify(data)); } catch (e) {}
      showReviews(fresh);
    }).catch(function () { showReviews(fallback); }).finally(function () { clearTimeout(timer); });
  }

  /* ---------- файлы на скачивание ----------
     Пока файла нет в папке /files, ссылка превращается в запрос через обратный звонок,
     чтобы посетитель не получил ошибку 404. */
  $$('a[data-dl]').forEach(function (a) {
    fetch(a.href, { method: 'HEAD' }).then(function (r) {
      if (!r.ok) throw new Error('missing');
    }).catch(function () {
      var note = $('em', a);
      if (note) note.textContent = 'по запросу';
      a.removeAttribute('download');
      a.addEventListener('click', function (e) {
        e.preventDefault();
        if (callback.showModal) callback.showModal();
      });
    });
  });
})();
