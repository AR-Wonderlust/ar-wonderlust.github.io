'use strict';
(() => {
 const section = document.getElementById('landscape-gallery');
 const stage = document.getElementById('media-stage');
 const status = document.getElementById('media-status');
 const toggle = document.getElementById('media-toggle');
 const next = document.getElementById('media-next');
 const retry = document.getElementById('media-retry');
 const api = (window.ROMA_CONFIG?.api_url || '').replace(/\/$/, '');
 if (!section || !stage || !status || !toggle || !next || !api) return;

 const small = matchMedia('(max-width: 700px)');
 const reduced = matchMedia('(prefers-reduced-motion: reduce)');
 const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
 const labels = {general: 'Jujuy', quebrada: 'Quebrada', puna: 'Puna', yungas: 'Yungas', valles: 'Valles'};
 // These are conservative product thresholds, not a measurement of line speed.
 const LOW_DOWNLINK = 0.35, STALL_MS = 12000, START_MS = 25000;
 const ROTATE_MS = 18000, RECOVER_MS = 15000, SLOW_WINDOW_MS = 60000;
 const failed = new Set(), slowClips = new Map();
 const mediaAspects = new Map();
 let items = [], cards = [], region = 'all', mode = 'video', modeReason = '';
 let paused = reduced.matches || !!connection?.saveData;
 let visible = !('IntersectionObserver' in window), loading = false, catalogFailed = false;
 let lastRotation = performance.now(), recoveryTimer;

 function verySlowConnection() {
  return !!connection && (['slow-2g', '2g'].includes(connection.effectiveType) ||
   (Number.isFinite(connection.downlink) && connection.downlink > 0 && connection.downlink <= LOW_DOWNLINK));
 }
 function healthyConnection() {
  return navigator.onLine !== false && !!connection && !verySlowConnection() &&
   (['3g', '4g'].includes(connection.effectiveType) || connection.downlink > LOW_DOWNLINK);
 }
 function wanted() { return mode === 'video' && visible && !paused && !document.hidden; }
 function pool() {
  return items.filter(i => i.kind === mode && (region === 'all' || i.region === region) && !failed.has(i.url));
 }
 function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
   const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
 }
 function fitMediaCards() {
  if (!cards.length) {
   stage.style.removeProperty('width'); stage.style.removeProperty('height');
   return;
  }
  // Size the row from its parent, never from the row we may have narrowed.
  const available = section.clientWidth, gaps = 8 * (cards.length - 1);
  const totalAspect = cards.reduce((sum, card) => sum + card.aspect, 0);
  if (available <= gaps || !Number.isFinite(totalAspect) || totalAspect <= 0) return;
  const naturalHeight = (available - gaps) / totalAspect;
  const height = small.matches ? naturalHeight : Math.min(naturalHeight, 720);
  stage.style.width = (height * totalAspect + gaps) + 'px';
  stage.style.height = height + 'px';
  cards.forEach(card => card.figure.style.setProperty('--media-aspect', String(card.aspect)));
 }
 function readMediaAspect(card) {
  if (!card.active) return;
  const width = card.media.videoWidth || card.media.naturalWidth;
  const height = card.media.videoHeight || card.media.naturalHeight;
  if (!(width > 0 && height > 0)) return;
  card.aspect = width / height;
  mediaAspects.set(card.item.url, card.aspect);
  fitMediaCards();
 }
 function emptyMessage() {
  if (loading) return mode === 'image' ? 'Cargando paisajes de Jujuy…' : 'Cargando videos de Jujuy…';
  if (catalogFailed) return 'No pudimos cargar los paisajes. Podés volver a intentarlo.';
  const kind = mode === 'video' ? 'videos' : 'fotos';
  return 'No hay ' + kind + ' disponibles ' + (region === 'all' ? 'en este momento.' : 'para esta región.');
 }
 function updateControls() {
  const blocked = cards.some(c => c.blocked);
  toggle.textContent = mode === 'image' ? (paused ? 'Reanudar fotos' : 'Pausar fotos') :
   (paused || blocked ? 'Reproducir' : 'Pausar');
  toggle.disabled = cards.length === 0;
  toggle.setAttribute('aria-pressed', String(paused));
  next.disabled = loading || pool().length <= cards.length;
  if (retry) {
   retry.hidden = loading || (mode === 'video' && cards.length > 0);
   retry.textContent = mode === 'image' ? 'Probar videos' : 'Reintentar';
  }
  if (!cards.length) status.textContent = emptyMessage();
  else if (mode === 'image') status.textContent = modeReason === 'connection' ?
   'Conexión muy lenta · Te mostramos fotos de Jujuy' : 'La reproducción se interrumpe · Te mostramos fotos de Jujuy';
  else status.textContent = blocked ? 'Tocá Reproducir para ver los videos · Sin sonido' : 'Videos de Agencia ROMA · Sin sonido';
 }
 function showEmpty() {
  if (cards.length) return;
  stage.replaceChildren();
  const message = document.createElement('p');
  message.className = 'media-empty'; message.textContent = emptyMessage();
  stage.append(message);
 }
 function pauseCard(card) {
  card.playToken++; card.requested = false; card.waitSince = 0; card.requestedAt = 0;
  card.media.autoplay = false; card.media.pause();
 }
 function release(card) {
  card.active = false;
  if (card.item.kind === 'video') {
   pauseCard(card);
   card.media.removeAttribute('src');
   card.media.querySelectorAll('source').forEach(source => source.remove());
   card.media.load();
  } else card.media.removeAttribute('src');
 }
 function clearCards() { cards.forEach(release); cards = []; stage.replaceChildren(); fitMediaCards(); }
 function playCard(card) {
  if (!card.active || card.item.kind !== 'video' || card.blocked || card.requested) return;
  card.requested = true; card.requestedAt = performance.now();
  const token = ++card.playToken;
  card.media.autoplay = true;
  const rejected = error => {
   if (!card.active || token !== card.playToken) return;
   card.requested = false; card.waitSince = 0;
   if (error?.name === 'NotAllowedError') { card.blocked = true; updateControls(); }
   else if (error?.name !== 'AbortError') unavailable(card);
  };
  try { const attempt = card.media.play(); if (attempt?.catch) attempt.catch(rejected); }
  catch (error) { rejected(error); }
 }
 function syncPlayback() {
  cards.filter(c => c.item.kind === 'video').forEach(card => {
   if (wanted()) playCard(card); else pauseCard(card);
  });
  updateControls();
 }
 function createCard(item) {
  const figure = document.createElement('figure');
  const media = document.createElement(item.kind === 'video' ? 'video' : 'img');
  const caption = document.createElement('figcaption');
  const label = labels[item.region]; caption.textContent = label;
  const card = {item, figure, media, aspect: mediaAspects.get(item.url) || 9 / 16, active: true, blocked: false, requested: false,
   playToken: 0, requestedAt: 0, waitSince: 0, hasData: false, hasPlayed: false, lastPosition: 0};
  if (item.kind === 'video') {
   media.muted = true; media.defaultMuted = true; media.loop = true; media.playsInline = true;
   media.setAttribute('muted', ''); media.setAttribute('playsinline', '');
   media.preload = 'none'; media.setAttribute('aria-label', 'Paisajes de ' + label);
   media.addEventListener('progress', () => {
    if (card.active && (media.readyState >= 1 || media.buffered.length)) card.hasData = true;
   });
   media.addEventListener('loadeddata', () => { if (card.active) card.hasData = true; });
   media.addEventListener('playing', () => {
    if (!card.active) return;
    card.hasData = true; card.hasPlayed = true; card.waitSince = 0;
    card.lastPosition = media.currentTime;
   });
   media.addEventListener('seeking', () => { card.waitSince = 0; });
   media.addEventListener('pause', () => { card.waitSince = 0; });
  } else { media.alt = 'Paisajes de ' + label; media.loading = 'lazy'; media.decoding = 'async'; }
  media.addEventListener(item.kind === 'video' ? 'loadedmetadata' : 'load', () => readMediaAspect(card));
  if (item.kind === 'video') media.addEventListener('resize', () => readMediaAspect(card));
  media.addEventListener('error', () => unavailable(card));
  figure.append(media, caption); stage.append(figure); cards.push(card);
  media.src = api + item.url;
  return card;
 }
 function unavailable(card) {
  if (!card.active) return;
  // File/codec/HTTP errors never count as evidence of a poor connection.
  failed.add(card.item.url); release(card);
  cards = cards.filter(c => c !== card); card.figure.remove();
  const replacement = shuffle(pool().filter(i => !cards.some(c => c.item.url === i.url)))[0];
  if (replacement) createCard(replacement);
  fitMediaCards();
  showEmpty(); syncPlayback();
 }
 function render() {
  clearCards(); lastRotation = performance.now();
  section.dataset.mode = mode;
  section.setAttribute('aria-label', mode === 'video' ? 'Videos de Jujuy' : 'Fotos de Jujuy');
  shuffle(pool()).slice(0, small.matches ? 1 : 3).forEach(createCard);
  fitMediaCards();
  showEmpty(); syncPlayback();
 }
 function setMode(value, reason = '') {
  if (mode === value) return;
  mode = value; modeReason = reason;
  clearTimeout(recoveryTimer);
  render();
 }
 function networkChanged() {
  clearTimeout(recoveryTimer);
  if (verySlowConnection()) setMode('image', 'connection');
  else if (mode === 'image' && healthyConnection()) {
   recoveryTimer = setTimeout(() => {
    if (mode !== 'image' || !healthyConnection()) return;
    slowClips.clear(); failed.clear(); setMode('video');
   }, RECOVER_MS);
  }
 }
 function monitor() {
  const now = performance.now();
  if (wanted()) {
   for (const card of [...cards]) {
    if (!card.active || card.item.kind !== 'video') continue;
    const video = card.media;
    if (!card.requested || card.blocked || video.error || video.paused || video.seeking || video.ended) {
     card.waitSince = 0; continue;
    }
    if (Math.abs(video.currentTime - card.lastPosition) > 0.02) {
     card.lastPosition = video.currentTime; card.hasData = true; card.hasPlayed = true; card.waitSince = 0;
    }
    if (video.readyState >= 3) { card.waitSince = 0; continue; }
    if (!card.hasData || video.readyState < 1) {
     // An unavailable server or invalid file is not a bandwidth diagnosis.
     if (now - card.requestedAt >= START_MS) unavailable(card);
     continue;
    }
    if (!card.waitSince) card.waitSince = now;
    if (now - card.waitSince < STALL_MS) continue;
    for (const [url, at] of slowClips) if (now - at > SLOW_WINDOW_MS) slowClips.delete(url);
    slowClips.set(card.item.url, now);
    if (slowClips.size >= 2) { setMode('image', 'buffering'); break; }
    if (pool().some(item => item.url !== card.item.url)) unavailable(card);
    else if (now - card.waitSince >= STALL_MS * 2) {
     // A region with only one playable clip cannot supply a second sample.
     // Require twice the continuous wait, still after valid data arrived.
     setMode('image', 'buffering'); break;
    }
   }
  }
  const canRotate = cards.length && visible && !paused && !document.hidden &&
   (mode === 'image' || cards.every(c => c.hasPlayed && !c.blocked && !c.media.paused && c.media.readyState >= 3));
  if (canRotate && now - lastRotation >= ROTATE_MS && pool().length > cards.length) render();
 }
 async function loadCatalog() {
  if (loading) return;
  loading = true; catalogFailed = false; render();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), START_MS);
  try {
   const response = await fetch(api + '/gallery', {signal: controller.signal});
   if (!response.ok) throw new Error('gallery');
   const data = await response.json(), seen = new Set();
   items = (Array.isArray(data?.items) ? data.items : []).filter(item => {
    if (!item || !['image', 'video'].includes(item.kind) || !Object.prototype.hasOwnProperty.call(labels, item.region) ||
        typeof item.url !== 'string' || !/^\/media\/[\w-]+$/.test(item.url) || seen.has(item.url)) return false;
    seen.add(item.url); return true;
   }).slice(0, 200);
  } catch { catalogFailed = true; items = []; }
  finally { clearTimeout(timer); loading = false; render(); }
 }

 toggle.addEventListener('click', () => {
  const blocked = cards.some(c => c.blocked);
  paused = blocked ? false : !paused;
  cards.forEach(c => { c.blocked = false; }); syncPlayback();
 });
 next.addEventListener('click', render);
 retry?.addEventListener('click', () => {
  clearTimeout(recoveryTimer); failed.clear(); slowClips.clear();
  mode = 'video'; modeReason = ''; paused = false;
  // A deliberate retry can override the current network estimate. A later
  // connection change or two genuinely stalled clips can select photos again.
  if (catalogFailed || !items.some(i => i.kind === 'video' && (region === 'all' || i.region === region))) loadCatalog();
  else render();
 });
 section.querySelectorAll('[data-gallery-region]').forEach(button => button.addEventListener('click', () => {
  region = button.dataset.galleryRegion;
  section.querySelectorAll('[data-gallery-region]').forEach(el => el.setAttribute('aria-pressed', String(el === button)));
  render();
 }));
 small.addEventListener('change', render);
 if ('ResizeObserver' in window) {
  let previousWidth = -1;
  new ResizeObserver(entries => {
   const width = entries[0].contentRect.width;
   if (Math.abs(width - previousWidth) < 0.5) return;
   previousWidth = width; fitMediaCards();
  }).observe(section);
 } else window.addEventListener('resize', fitMediaCards);
 reduced.addEventListener('change', () => { paused = reduced.matches; syncPlayback(); });
 document.addEventListener('visibilitychange', syncPlayback);
 connection?.addEventListener?.('change', networkChanged);
 window.addEventListener('online', networkChanged);
 window.addEventListener('offline', () => clearTimeout(recoveryTimer));
 if ('IntersectionObserver' in window) {
  new IntersectionObserver(entries => { visible = entries[0].isIntersecting; syncPlayback(); }, {threshold: 0.15}).observe(section);
 }
 window.addEventListener('pagehide', clearCards);
 window.addEventListener('pageshow', event => { if (event.persisted) render(); });
 for (const id of ['landscape', 'fallback-regions', 'photo-credit']) {
  const element = document.getElementById(id); if (element) element.hidden = true;
 }
 document.getElementById('landscape')?.removeAttribute('src');
 document.querySelector('.hero')?.classList.add('has-gallery');
 section.hidden = false;
 if (verySlowConnection()) { mode = 'image'; modeReason = 'connection'; }
 setInterval(monitor, 1000);
 loadCatalog();
})();
