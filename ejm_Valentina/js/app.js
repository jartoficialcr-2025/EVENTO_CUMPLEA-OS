/* ==========================================================================
   Valentina · 30 — Invitación y RSVP
   Índice: 1 Utilidades · 2 Datos · 3 Render · 4 Cuenta regresiva · 5 Reveal
           6 RSVP · 7 Calendario (.ics) · 8 Álbum · 9 Panel del organizador
   ========================================================================== */
(() => {
  'use strict';

  /* 1 · Utilidades ------------------------------------------------------- */
  const $  = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const pad2 = (n) => String(n).padStart(2, '0');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const STORE_KEY = 'valentina30:rsvps';
  const MINE_KEY  = 'valentina30:mine';

  const store = {
    read(key, fallback) {
      try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
      catch { return fallback; }
    },
    write(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch { return false; }
    },
    remove(key) { try { localStorage.removeItem(key); } catch { /* sin acceso */ } }
  };

  let DATA;               // contenido de data/event.json
  let eventDate;          // Date del evento
  let deadlineDate;       // Date límite para confirmar
  let fmt;                // formateadores de fecha

  /* 2 · Datos ------------------------------------------------------------ */
  // Copia de respaldo: solo se usa si el navegador bloquea fetch() (p. ej. al
  // abrir index.html con doble clic, sin servidor). La fuente real es data/event.json.
  const FALLBACK = {
    event: {
      honoree: 'Valentina', age: 30,
      datetime: '2026-12-31T18:00:00-06:00', timezone: 'America/Costa_Rica',
      rsvpDeadline: '2026-12-24T23:59:59-06:00',
      intro: 'Una noche para celebrar 30 años entre familia y amigos. Sin protocolo ni discursos largos: solo la gente que importa, buena mesa y música hasta tarde.',
      motive: 'Hay noches que se recuerdan por la gente que las habita. Esta es una de ellas: una mesa larga, luz cálida y las personas que han hecho estos treinta años memorables.',
      venue: { name: 'Casa Orquídea', address: 'Barrio Escalante, San José, Costa Rica', mapsUrl: 'https://www.google.com/maps/search/?api=1&query=Casa+Orqu%C3%ADdea+Barrio+Escalante+San+Jos%C3%A9+Costa+Rica' },
      dressCode: { title: 'Formal nocturno', detail: 'un detalle en lima' },
      hosts: 'Familia Rojas',
      ticker: ['2026', '18:00 h', 'Casa Heredia', 'Barva', 'Heredia', '30 años']
    },
    rsvp: { endpoint: '', maxCompanions: 4, options: [
      { id: 'yes', label: 'Opción A', title: 'Definitivamente sí', attending: true },
      { id: 'no',  label: 'Opción B', title: 'Lamentablemente no', attending: false }
    ] },
    organizer: { pin: '3030' },
    album: []
  };

  async function loadData() {
    try {
      const res = await fetch('data/event.json', { cache: 'no-cache' });
      if (!res.ok) throw new Error(res.status);
      return await res.json();
    } catch (err) {
      console.warn('No se pudo leer data/event.json (¿abriste el archivo sin servidor?). Usando datos de respaldo.', err);
      return FALLBACK;
    }
  }

  /* 3 · Render ----------------------------------------------------------- */
  function buildFormatters(tz) {
    const f = (opts) => new Intl.DateTimeFormat('es', { timeZone: tz, ...opts });
    const long = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const time = f({ hour: '2-digit', minute: '2-digit', hour12: false });
    return {
      date: (d) => long.format(d).replace(',', ''),
      time: (d) => `${time.format(d)} h`,
      year: (d) => f({ year: 'numeric' }).format(d)
    };
  }

  function renderStatic() {
    const { event: ev } = DATA;
    const dateStr = fmt.date(eventDate);
    const timeStr = fmt.time(eventDate);
    const deadlineStr = fmt.date(deadlineDate);

    document.title = `${ev.honoree} · ${ev.age} — Confirmar asistencia`;

    $('#hero-eyebrow').textContent = `${ev.age} años · ${dateStr}`;
    renderHeroName(ev.honoree);
    $('#hero-lead').textContent = ev.intro;

    $('#motivo-title').textContent = ev.motive;
    $('#motivo-info').textContent =
      `Te esperamos el ${dateStr} a las ${timeStr} en ${ev.venue.name}. Confirma antes del ${deadlineStr} para reservar tu lugar en la mesa.`;

    $('#info-date').textContent = dateStr;
    $('#info-time').textContent = timeStr;
    $('#info-venue').textContent = ev.venue.name;
    $('#info-address').textContent = ev.venue.address;
    $('#info-map').href = ev.venue.mapsUrl;
    $('#info-dress').textContent = `${ev.dressCode.title} · ${ev.dressCode.detail}`;
    $('#info-deadline').textContent = `Confirmar antes del ${deadlineStr}`;

    $('#rsvp-sub').textContent = `${dateStr} · ${timeStr} · ${ev.venue.name}. Confirma antes del ${deadlineStr}.`;
    $('#honoree-inline').textContent = ev.honoree;

    $('#footer-brand').textContent = `${ev.honoree} · ${ev.age}`;
    $('#footer-hosts').textContent = `Con cariño, ${ev.hosts}`;

    // Cinta animada (se duplica para que el bucle sea continuo)
    const items = (ev.ticker || []).map((t) => `<span class="ticker__item">${escapeHTML(t)}</span>`).join('');
    $('#ticker').innerHTML = items + items + items + items;
  }

  function renderHeroName(name) {
    const h1 = $('#hero-name');
    h1.setAttribute('aria-label', name);
    h1.innerHTML = [...name]
      .map((ch, i) => `<span class="ch" style="--i:${i}" aria-hidden="true">${escapeHTML(ch)}</span>`)
      .join('');
  }

  function escapeHTML(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /* 4 · Cuenta regresiva ------------------------------------------------- */
  function initCountdown() {
    const cells = Object.fromEntries($$('.countdown__num').map((el) => [el.dataset.unit, el]));
    const last = {};

    function set(unit, value) {
      const text = pad2(value);
      if (last[unit] === text) return;
      last[unit] = text;
      const el = cells[unit];
      el.textContent = text;
      if (!reduceMotion && el.animate) {
        el.animate(
          [{ transform: 'translateY(35%)', opacity: 0.2 }, { transform: 'none', opacity: 1 }],
          { duration: 380, easing: 'cubic-bezier(.22,.8,.2,1)' }
        );
      }
    }

    function tick() {
      let diff = Math.max(0, eventDate - Date.now());
      const days = Math.floor(diff / 864e5);  diff -= days * 864e5;
      const hours = Math.floor(diff / 36e5);  diff -= hours * 36e5;
      const minutes = Math.floor(diff / 6e4); diff -= minutes * 6e4;
      const seconds = Math.floor(diff / 1e3);
      set('days', days); set('hours', hours); set('minutes', minutes); set('seconds', seconds);

      if (eventDate - Date.now() <= 0) {
        $('#cuenta-title').textContent = '¡Llegó la noche!';
        clearInterval(timer);
      }
    }
    const timer = setInterval(tick, 1000);
    tick();
  }

  /* 5 · Reveal al hacer scroll ------------------------------------------ */
  function initReveal() {
    const els = $$('.reveal');
    if (!('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('is-in')); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
    }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
    els.forEach((el) => io.observe(el));
  }

  /* 6 · RSVP ------------------------------------------------------------- */
  const rsvp = { step: 1, option: null, companions: 0, editingId: null };

  function initRSVP() {
    const { rsvp: cfg } = DATA;
    const optionsEl = $('#options');
    const steps = $('.steps');
    const panes = { 1: $('#pane-1'), 2: $('#pane-2'), done: $('#pane-done') };
    const closed = Date.now() > deadlineDate;

    // Opciones A / B
    optionsEl.innerHTML = cfg.options.map((o) => `
      <button type="button" class="option" data-id="${escapeHTML(o.id)}" ${closed ? 'disabled' : ''}>
        <span class="label">${escapeHTML(o.label)}</span>
        <span class="option__title">${escapeHTML(o.title)}</span>
      </button>`).join('');
    if (closed) $('#closed-notice').hidden = false;

    function show(name, direction = 'forward') {
      Object.entries(panes).forEach(([key, el]) => {
        const active = String(key) === String(name);
        el.hidden = !active;
        if (active) {
          el.classList.toggle('from-left', direction === 'back');
          // reinicia la animación de entrada
          el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
        }
      });
      steps.classList.toggle('is-step-2', name === 2);
      steps.classList.toggle('is-done', name === 'done');
      $$('.steps__dot').forEach((d) => d.classList.toggle('is-active', name === 'done' || Number(d.dataset.step) <= Number(name)));
    }

    // Elegir opción
    optionsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.option');
      if (!btn) return;
      $$('.option', optionsEl).forEach((b) => b.classList.toggle('is-selected', b === btn));
      rsvp.option = cfg.options.find((o) => o.id === btn.dataset.id);
      prepareForm();
      setTimeout(() => { show(2); $('#f-name').focus({ preventScroll: true }); }, reduceMotion ? 0 : 380);
    });

    // Acompañantes
    const out = $('#f-companions');
    const minus = $('#comp-minus');
    const plus = $('#comp-plus');
    function setCompanions(n) {
      rsvp.companions = Math.min(cfg.maxCompanions, Math.max(0, n));
      out.textContent = rsvp.companions;
      minus.disabled = rsvp.companions === 0;
      plus.disabled = rsvp.companions === cfg.maxCompanions;
      out.classList.remove('bump'); void out.offsetWidth; out.classList.add('bump');
    }
    minus.addEventListener('click', () => setCompanions(rsvp.companions - 1));
    plus.addEventListener('click', () => setCompanions(rsvp.companions + 1));
    setCompanions(0);

    function prepareForm() {
      const attending = rsvp.option.attending;
      $('#field-companions').hidden = !attending;
      $('#field-diet').hidden = !attending;
      $('#submit-btn span').textContent = attending ? 'Confirmar asistencia' : 'Enviar respuesta';
      $('#f-message').placeholder = attending ? 'Escribe algo bonito' : 'Cuéntale por qué no podrás venir (opcional)';
    }

    // Volver
    $('#back-btn').addEventListener('click', () => show(1, 'back'));

    // Enviar
    $('#pane-2').addEventListener('submit', async (e) => {
      e.preventDefault();
      const nameInput = $('#f-name');
      const name = nameInput.value.trim();
      const group = nameInput.closest('.field');
      const error = $('#err-name');

      if (name.length < 2) {
        group.classList.remove('has-error'); void group.offsetWidth; group.classList.add('has-error');
        error.hidden = false; nameInput.focus();
        return;
      }
      group.classList.remove('has-error'); error.hidden = true;

      const attending = rsvp.option.attending;
      const record = {
        id: rsvp.editingId || `r_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        name,
        attending,
        companions: attending ? rsvp.companions : 0,
        diet: attending ? $('#f-diet').value.trim() : '',
        message: $('#f-message').value.trim(),
        createdAt: new Date().toISOString()
      };

      const btn = $('#submit-btn');
      btn.classList.add('is-loading');
      const synced = await saveRecord(record);
      btn.classList.remove('is-loading');

      showDone(record, synced);
      show('done');
      if (attending) burstConfetti();
    });

    // Cambiar respuesta
    $('#edit-btn').addEventListener('click', () => {
      const mine = store.read(MINE_KEY, null);
      rsvp.editingId = mine ? mine.id : null;
      if (mine) {
        $('#f-name').value = mine.name;
        $('#f-diet').value = mine.diet || '';
        $('#f-message').value = mine.message || '';
        setCompanions(mine.companions || 0);
      }
      $$('.option', optionsEl).forEach((b) => b.classList.remove('is-selected'));
      show(1, 'back');
    });

    // Calendario
    $('#ics-btn').addEventListener('click', downloadICS);

    // Si ya respondió desde este dispositivo, muestra su respuesta
    const mine = store.read(MINE_KEY, null);
    if (mine) { rsvp.editingId = mine.id; showDone(mine, store.read(PENDING_KEY, []).some((r) => r.id === mine.id) ? false : null); show('done'); }
    else show(1);
  }

  const PENDING_KEY = 'valentina30:pending';

  // Guarda en este dispositivo (copia de seguridad) y envía a la hoja central.
  // Devuelve true (enviada), false (falló, quedó en cola) o null (modo local, sin endpoint).
  async function saveRecord(record) {
    const all = store.read(STORE_KEY, []);
    const i = all.findIndex((r) => r.id === record.id);
    if (i >= 0) all[i] = record; else all.push(record);
    store.write(STORE_KEY, all);
    store.write(MINE_KEY, record);

    if (!DATA.rsvp.endpoint) {
      if (!reduceMotion) await new Promise((r) => setTimeout(r, 450)); // deja ver "Enviando…"
      return null;
    }
    const ok = await sendToEndpoint(record);
    if (!ok) queuePending(record);
    else dropPending(record.id);
    return ok;
  }

  async function sendToEndpoint(record) {
    try {
      // text/plain evita el preflight CORS (requisito de Google Apps Script)
      const res = await fetch(DATA.rsvp.endpoint, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(record)
      });
      const out = await res.json();
      return out && out.ok === true;
    } catch (err) {
      console.warn('No se pudo enviar la respuesta al servidor:', err);
      return false;
    }
  }

  function queuePending(record) {
    const q = store.read(PENDING_KEY, []).filter((r) => r.id !== record.id);
    q.push(record); store.write(PENDING_KEY, q);
  }
  function dropPending(id) {
    store.write(PENDING_KEY, store.read(PENDING_KEY, []).filter((r) => r.id !== id));
  }
  // Reintenta lo que no se pudo enviar (al abrir la página o al volver la conexión)
  async function flushPending() {
    if (!DATA.rsvp.endpoint) return;
    for (const rec of store.read(PENDING_KEY, [])) {
      if (await sendToEndpoint(rec)) dropPending(rec.id);
    }
  }

  function showDone(record, synced = null) {
    const first = record.name.split(' ')[0];
    const check = $('.done__check');
    check.classList.toggle('is-no', !record.attending);
    $('#done-title').textContent = record.attending ? `¡Gracias, ${first}!` : `Gracias por avisar, ${first}`;
    const people = record.companions ? ` Reservamos ${record.companions + 1} lugares a tu nombre.` : ' Ya tienes tu lugar en la mesa.';
    $('#done-text').textContent = record.attending
      ? `Quedó registrada tu asistencia.${people}`
      : `Lamentamos que no puedas venir. Le haremos llegar tu mensaje a ${DATA.event.honoree}.`;
    $('#ics-btn').hidden = !record.attending;
    const note = $('#done-sync');
    note.hidden = synced !== false;
    note.textContent = 'No pudimos enviarla al servidor en este momento. Quedó guardada y se reenviará sola cuando abras esta página con conexión.';
    // reinicia el trazo del check
    $$('circle, path', check).forEach((el) => { el.style.animation = 'none'; void el.getBoundingClientRect(); el.style.animation = ''; });
  }

  // Confeti sutil en lima (se crea y se elimina solo)
  function burstConfetti() {
    if (reduceMotion || !document.body.animate) return;
    const anchor = $('#pane-done').getBoundingClientRect();
    const originX = anchor.left + 32, originY = anchor.top + 32;
    for (let i = 0; i < 26; i++) {
      const dot = document.createElement('i');
      Object.assign(dot.style, {
        position: 'fixed', left: `${originX}px`, top: `${originY}px`, width: '7px', height: '7px',
        background: i % 3 ? '#ccff00' : '#f5f3ee', borderRadius: i % 2 ? '50%' : '1px', pointerEvents: 'none', zIndex: 60
      });
      document.body.appendChild(dot);
      const angle = Math.random() * Math.PI * 2, dist = 70 + Math.random() * 120;
      dot.animate(
        [{ transform: 'translate(0,0) scale(1)', opacity: 1 },
         { transform: `translate(${Math.cos(angle) * dist}px, ${Math.sin(angle) * dist + 60}px) rotate(${Math.random() * 540}deg) scale(0.4)`, opacity: 0 }],
        { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)' }
      ).onfinish = () => dot.remove();
    }
  }

  /* 7 · Calendario (.ics) ------------------------------------------------ */
  function downloadICS() {
    const { event: ev } = DATA;
    const end = new Date(eventDate.getTime() + 5 * 36e5);
    const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const esc = (s) => String(s).replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Valentina30//RSVP//ES', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      `UID:valentina30-${eventDate.getTime()}@invitacion`,
      `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(eventDate)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${esc(`${ev.honoree} · ${ev.age} años`)}`,
      `LOCATION:${esc(`${ev.venue.name}, ${ev.venue.address}`)}`,
      `DESCRIPTION:${esc(`Vestimenta: ${ev.dressCode.title} · ${ev.dressCode.detail}`)}`,
      'END:VEVENT', 'END:VCALENDAR'
    ].join('\r\n');
    downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'valentina-30.ics');
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* 8 · Álbum ------------------------------------------------------------ */
  function initAlbum() {
    const photos = DATA.album || [];
    const section = $('#album');
    const gallery = $('#gallery');
    if (!photos.length) return;

    gallery.innerHTML = photos.map((p, i) => `
      <button type="button" class="gallery__item" data-i="${i}" aria-label="Abrir foto ${i + 1}">
        <img src="${escapeHTML(p.src)}" alt="${escapeHTML(p.alt || '')}" loading="lazy">
      </button>`).join('');

    // Si una imagen no existe, se oculta; si ninguna carga, se oculta la sección
    let ok = photos.length;
    $$('.gallery__item img', gallery).forEach((img) => img.addEventListener('error', () => {
      img.closest('.gallery__item').hidden = true;
      if (--ok === 0) section.hidden = true;
    }));
    section.hidden = false;
    $$('#album .reveal').forEach((el) => el.classList.add('is-in'));

    // Visor
    const lb = $('#lightbox'), img = $('#lb-img'), cap = $('#lb-caption');
    let idx = 0, opener = null;
    const visible = () => $$('.gallery__item', gallery).filter((b) => !b.hidden).map((b) => Number(b.dataset.i));

    function open(i) {
      idx = i; const p = photos[i];
      img.src = p.src; img.alt = p.alt || ''; cap.textContent = p.caption || '';
      lb.hidden = false; document.body.style.overflow = 'hidden';
      $('#lb-close').focus();
    }
    function close() { lb.hidden = true; document.body.style.overflow = ''; if (opener) opener.focus(); }
    function move(dir) {
      const list = visible(); const pos = list.indexOf(idx);
      open(list[(pos + dir + list.length) % list.length]);
    }

    gallery.addEventListener('click', (e) => {
      const b = e.target.closest('.gallery__item'); if (!b) return;
      opener = b; open(Number(b.dataset.i));
    });
    $('#lb-close').addEventListener('click', close);
    $('#lb-prev').addEventListener('click', () => move(-1));
    $('#lb-next').addEventListener('click', () => move(1));
    lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
    document.addEventListener('keydown', (e) => {
      if (lb.hidden) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') move(-1);
      if (e.key === 'ArrowRight') move(1);
    });
  }

  /* 9 · Panel del organizador ------------------------------------------- */
  function initPanel() {
    const panel = $('#panel');
    const lock = $('#panel-lock');
    const content = $('#panel-content');
    const clearBtn = $('#clear-btn');
    const refreshBtn = $('#refresh-btn');
    const pinError = $('#pin-error');
    const endpoint = DATA.rsvp.endpoint;
    const remote = Boolean(endpoint);
    let armTimer, rows = [], pin = '';

    $('#panel-note').innerHTML = remote
      ? 'Respuestas de todos los invitados, leídas desde la hoja de Google. Para corregir o borrar una respuesta, edita la hoja.'
      : 'Modo local: solo se ven las respuestas hechas en este dispositivo. Para reunirlas en un solo lugar, conecta el backend (ver LEEME).';
    clearBtn.hidden = remote;
    refreshBtn.hidden = !remote;

    function resetLock() {
      lock.hidden = false; content.hidden = true; $('#pin').value = ''; pinError.hidden = true; pin = '';
      clearBtn.textContent = 'Borrar respuestas'; clearBtn.classList.remove('is-armed');
    }
    function fail(message) {
      pinError.textContent = message; pinError.hidden = false;
      if (lock.animate) lock.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 260 });
    }
    function unlock(list) { rows = list; lock.hidden = true; content.hidden = false; renderGuests(); }

    async function fetchRemote() {
      const url = `${endpoint}${endpoint.includes('?') ? '&' : '?'}action=list&pin=${encodeURIComponent(pin)}`;
      const res = await fetch(url);
      return res.json();
    }

    $('#open-panel').addEventListener('click', () => { resetLock(); panel.showModal(); $('#pin').focus(); });
    $('#panel-close').addEventListener('click', () => panel.close());
    panel.addEventListener('click', (e) => { if (e.target === panel) panel.close(); });

    lock.addEventListener('submit', async (e) => {
      e.preventDefault();
      pin = $('#pin').value.trim();
      pinError.hidden = true;
      if (!remote) {
        return pin === String(DATA.organizer.pin) ? unlock(store.read(STORE_KEY, [])) : fail('PIN incorrecto. Inténtalo de nuevo.');
      }
      const btn = $('button[type="submit"]', lock);
      btn.classList.add('is-loading');
      try {
        const out = await fetchRemote();
        if (out.ok) unlock(out.rows);
        else if (out.error === 'bad_pin') fail('PIN incorrecto. Inténtalo de nuevo.');
        else if (out.error === 'too_many_attempts') fail('Demasiados intentos. Espera unos minutos.');
        else fail('El backend no tiene un PIN configurado (ORGANIZER_PIN).');
      } catch (err) {
        fail('No se pudo conectar con la hoja. Revisa tu conexión y la URL del endpoint.');
      }
      btn.classList.remove('is-loading');
    });

    refreshBtn.addEventListener('click', async () => {
      refreshBtn.classList.add('is-loading');
      try { const out = await fetchRemote(); if (out.ok) { rows = out.rows; renderGuests(); } } catch { /* se mantiene la lista actual */ }
      refreshBtn.classList.remove('is-loading');
    });

    function renderGuests() {
      const yes = rows.filter((r) => r.attending);
      $('#stat-yes').textContent = yes.reduce((n, r) => n + 1 + (Number(r.companions) || 0), 0);
      $('#stat-no').textContent = rows.length - yes.length;
      $('#stat-total').textContent = rows.length;
      $('#guest-list').innerHTML = rows.length
        ? rows.slice().reverse().map((r, i) => `
          <li style="animation-delay:${Math.min(i, 12) * 40}ms">
            <span class="guests__name">${escapeHTML(r.name)}</span>
            <span class="guests__meta">${r.attending ? `<b>Asiste</b> · ${1 + (Number(r.companions) || 0)} persona(s)` : 'No asiste'}${r.diet ? ` · ${escapeHTML(r.diet)}` : ''}</span>
            ${r.message ? `<span class="guests__msg">“${escapeHTML(r.message)}”</span>` : ''}
          </li>`).join('')
        : '<li class="guests__empty">Todavía no hay respuestas.</li>';
    }

    $('#export-btn').addEventListener('click', () => {
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const table = [['Nombre', 'Asiste', 'Personas', 'Restricciones', 'Mensaje', 'Fecha'],
        ...rows.map((r) => [r.name, r.attending ? 'Sí' : 'No', r.attending ? 1 + (Number(r.companions) || 0) : 0, r.diet, r.message, r.createdAt])];
      const csv = '\ufeff' + table.map((row) => row.map(q).join(',')).join('\n');
      downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), 'confirmaciones-valentina-30.csv');
    });

    // Borrado local con doble toque (solo en modo local)
    clearBtn.addEventListener('click', () => {
      if (!clearBtn.classList.contains('is-armed')) {
        clearBtn.classList.add('is-armed'); clearBtn.textContent = 'Toca otra vez para confirmar';
        armTimer = setTimeout(() => { clearBtn.classList.remove('is-armed'); clearBtn.textContent = 'Borrar respuestas'; }, 3500);
        return;
      }
      clearTimeout(armTimer);
      store.remove(STORE_KEY); store.remove(MINE_KEY);
      clearBtn.classList.remove('is-armed'); clearBtn.textContent = 'Borrar respuestas';
      rows = []; renderGuests();
    });
  }

  /* Arranque ------------------------------------------------------------- */
  async function init() {
    DATA = await loadData();
    eventDate = new Date(DATA.event.datetime);
    deadlineDate = new Date(DATA.event.rsvpDeadline);
    fmt = buildFormatters(DATA.event.timezone);

    renderStatic();
    initCountdown();
    initRSVP();
    initAlbum();
    initPanel();
    initReveal();
    flushPending();
    window.addEventListener('online', flushPending);
  }

  init();
})();
