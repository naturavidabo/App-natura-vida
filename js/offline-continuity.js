/* NATURA VIDA V8.0.7 — continuidad segura sin conexión.
   No existe cola offline ni envío automático. Se conserva la pantalla, se
   muestran datos ya cargados y los formularios se guardan únicamente como
   borradores locales para revisión humana al recuperar internet. */
(() => {
  const VERSION = '8.0.7';
  const LAST_SYNC_KEY = 'nv805:last-successful-sync';
  const DRAFT_KEY = 'nv805:safe-draft';
  const SNAPSHOT_KEY = 'nv805:readonly-snapshot';
  const MAX_DRAFT_AGE = 7 * 24 * 60 * 60 * 1000;
  let banner = null;
  let lastOnlineState = navigator.onLine;
  let inputTimer = null;
  let reconnectTimer = null;
  let capsuleBound = false;

  const esc = value => String(value ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const nowIso = () => new Date().toISOString();
  const formatDate = value => {
    if (!value) return 'sin actualización registrada';
    try { return new Date(value).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' }); }
    catch (_) { return value; }
  };

  function safeParse(value, fallback = null) {
    try { return JSON.parse(value); } catch (_) { return fallback; }
  }

  function getLastSync() { return localStorage.getItem(LAST_SYNC_KEY) || ''; }
  function setLastSync(value = nowIso()) {
    try { localStorage.setItem(LAST_SYNC_KEY, value); } catch (_) {}
    updateBanner();
  }

  function makeReadonlySnapshot() {
    const uid = activeUserIdV101();
    if (!uid || !window.AppState) return;
    // No persistir clientes, ventas, pedidos, precios o configuracion en localStorage.
    // Los datos mostrados en pantalla permanecen en memoria; Supabase es la fuente oficial.
    const snapshot = {
      savedAt: nowIso(),
      userId: uid,
      currentTab: AppState.currentTab || 'home'
    };
    try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot)); } catch (_) {}
  }

  function activeUserIdV101() {
    const session = window.AppState?.session;
    if (!session || session.isAuthenticated !== true) return '';
    return String(session.onlineUserId || session.userId || '');
  }

  function compactLegacySnapshotV101() {
    // Migracion segura: reemplaza antiguas copias con informacion comercial
    // por solo metadatos, aun antes de iniciar sesion.
    let raw = null;
    try { raw = localStorage.getItem(SNAPSHOT_KEY); } catch (_) { return null; }
    const old = safeParse(raw, null);
    if (!old || typeof old !== 'object' || Array.isArray(old)) {
      if (raw) { try { localStorage.removeItem(SNAPSHOT_KEY); } catch (_) {} }
      return null;
    }
    const safe = {
      savedAt: String(old.savedAt || ''),
      userId: String(old.userId || ''),
      currentTab: String(old.currentTab || 'home')
    };
    const serialized = JSON.stringify(safe);
    if (serialized !== raw) {
      try { localStorage.setItem(SNAPSHOT_KEY, serialized); }
      catch (_) { try { localStorage.removeItem(SNAPSHOT_KEY); } catch (_) {} }
    }
    return safe;
  }

  function readSnapshot() {
    const snapshot = compactLegacySnapshotV101();
    const uid = activeUserIdV101();
    if (!snapshot || !uid || !snapshot.userId || String(snapshot.userId) !== uid) return null;
    return snapshot;
  }

  function clearSensitiveLocalContinuityV101() {
    for (const key of [SNAPSHOT_KEY, DRAFT_KEY, LAST_SYNC_KEY]) {
      try { localStorage.removeItem(key); } catch (_) {}
    }
  }

  function ensureBanner() {
    const badge = document.getElementById('cloudStatusBadge');
    if (!badge) return null;
    banner = badge;
    badge.classList.add('v7Cloud', 'nv807ConnectionCapsule');
    badge.setAttribute('role', 'status');
    badge.setAttribute('aria-live', 'polite');
    if (!capsuleBound) {
      capsuleBound = true;
      badge.setAttribute('tabindex', '0');
      badge.setAttribute('aria-label', 'Estado de conexión. Abrir detalles');
      const open = () => openContinuityCenter();
      badge.addEventListener('click', open);
      badge.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); }
      });
    }
    return badge;
  }

  function readDraft() {
    const draft = safeParse(localStorage.getItem(DRAFT_KEY), null);
    if (!draft) return null;
    const uid = activeUserIdV101();
    if (!uid) return null;
    if (String(draft.userId || '') !== uid) {
      // No dejar borradores de una cuenta anterior al entrar con otra.
      try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
      return null;
    }
    if (!draft.savedAt || Date.now() - new Date(draft.savedAt).getTime() > MAX_DRAFT_AGE) {
      try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
      return null;
    }
    return draft;
  }

  function updateBanner(customState = '') {
    const el = ensureBanner();
    if (!el) return;
    // El estado de la red del celular NO equivale a una conexión real con Supabase.
    const cloudState = window.CloudConnection?.state || 'connecting';
    const rawState = !navigator.onLine ? 'offline' : (customState || cloudState);
    const state = rawState === 'error' || (navigator.onLine && rawState === 'offline')
      ? 'reconnecting' : rawState;
    const labels = { online: 'En línea', reconnecting: 'Reconectando', connecting: 'Conectando', offline: 'Sin internet' };
    const label = labels[state] || 'Conectando';
    // Evitar repintar la cápsula durante sincronizaciones breves o repetidas.
    if(!el.classList.contains(state) || el.querySelector('b')?.textContent !== label){
      el.classList.remove('offline', 'reconnecting', 'connecting', 'online', 'hidden');
      el.classList.add(state);
      el.innerHTML = `<span aria-hidden="true"></span><b>${label}</b>`;
    }
    const draft = readDraft();
    const last = formatDate(getLastSync() || readSnapshot()?.savedAt);
    el.title = draft
      ? `${labels[state] || 'Conexión'} · existe un borrador local pendiente. Toca para revisar.`
      : `${labels[state] || 'Conexión'} · última actualización: ${last}. Toca para ver detalles.`;
  }

  function fieldIdentity(el, index) {
    return el.id || el.name || `${el.tagName.toLowerCase()}-${index}`;
  }

  function serializeEditableContext() {
    const root = document.querySelector('.overlay:last-of-type, .sheet:last-of-type, #mainArea') || document.body;
    const fields = [...root.querySelectorAll('input, textarea, select')].filter(el => {
      if (el.disabled || el.readOnly || ['password','file','hidden'].includes(el.type)) return false;
      return true;
    });
    if (!fields.length) return null;
    const values = {};
    fields.forEach((el, index) => {
      values[fieldIdentity(el, index)] = {
        value: el.type === 'checkbox' || el.type === 'radio' ? Boolean(el.checked) : el.value,
        type: el.type || el.tagName.toLowerCase(),
        label: el.closest('.field')?.querySelector('label')?.textContent?.trim() || el.getAttribute('aria-label') || el.placeholder || ''
      };
    });
    return {
      version: VERSION,
      savedAt: nowIso(),
      userId: AppState?.session?.onlineUserId || AppState?.session?.userId || '',
      tab: AppState?.currentTab || '',
      title: root.querySelector('h2,h1,.sectiontitle')?.textContent?.replace('✕','').trim() || 'Formulario pendiente',
      values
    };
  }

  function saveCurrentDraft(reason = 'Edición conservada') {
    const draft = serializeEditableContext();
    if (!draft || !activeUserIdV101()) return null;
    draft.reason = reason;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (_) {}
    updateBanner();
    return draft;
  }

  function clearDraft() {
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
    updateBanner();
  }

  function applyDraftToVisibleForm(draft = readDraft()) {
    if (!draft || !activeUserIdV101() || String(draft.userId || '') !== activeUserIdV101()) {
      return { ok: false, message: 'No existe un borrador autorizado para esta cuenta.' };
    }
    const root = document.querySelector('.overlay:last-of-type, .sheet:last-of-type, #mainArea') || document.body;
    const fields = [...root.querySelectorAll('input, textarea, select')].filter(el => !el.disabled && !el.readOnly);
    let restored = 0;
    fields.forEach((el, index) => {
      const item = draft.values[fieldIdentity(el, index)];
      if (!item) return;
      if (el.type === 'checkbox' || el.type === 'radio') el.checked = Boolean(item.value);
      else el.value = item.value ?? '';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      restored += 1;
    });
    return { ok: restored > 0, restored };
  }

  function openDraftReview() {
    const draft = readDraft();
    if (!draft) return window.showToast?.('No existe un borrador pendiente.');
    const fields = Object.values(draft.values || {}).filter(x => String(x.value ?? '').trim() || x.value === true);
    const summary = fields.slice(0, 8).map(x => `<div class="nv805DraftLine"><span>${esc(x.label || 'Dato')}</span><strong>${esc(typeof x.value === 'boolean' ? (x.value ? 'Sí' : 'No') : x.value)}</strong></div>`).join('');
    const html = `
      <h2>Borrador local seguro <span class="x" id="closeSheet">✕</span></h2>
      <div class="nv805SafeNotice"><strong>No es una cola offline.</strong><p>Este contenido no se envía automáticamente. Debes volver al formulario, revisarlo y confirmar con internet.</p></div>
      <div class="nv805DraftMeta"><span>${esc(draft.title)}</span><small>Guardado ${esc(formatDate(draft.savedAt))}</small></div>
      <div class="nv805DraftSummary">${summary || '<p>No hay datos visibles para mostrar.</p>'}</div>
      <div class="actions"><button class="btn outline block" id="discardNv805Draft">Descartar</button><button class="btn block" id="restoreNv805Draft">Restaurar en pantalla</button></div>`;
    if (window.openSheet) {
      openSheet(html, (overlay, close) => {
        overlay.querySelector('#closeSheet').addEventListener('click', close);
        overlay.querySelector('#discardNv805Draft').addEventListener('click', () => { clearDraft(); close(); window.showToast?.('Borrador descartado.'); });
        overlay.querySelector('#restoreNv805Draft').addEventListener('click', () => {
          close();
          setTimeout(() => {
            const result = applyDraftToVisibleForm(draft);
            window.showToast?.(result.ok ? `Se restauraron ${result.restored} campos. Revisa antes de guardar.` : 'Abre primero el formulario correspondiente y vuelve a pulsar Revisar borrador.', result.ok ? undefined : 'error');
          }, 120);
        });
      });
    }
  }

  function looksLikeSensitiveAction(target) {
    const el = target.closest('button, [role="button"], input[type="submit"]');
    if (!el) return false;
    if (el.closest('#cloudStatusBadge')) return false;
    const text = `${el.textContent || ''} ${el.value || ''} ${el.id || ''} ${el.className || ''}`.toLowerCase();
    const harmless = /cancelar|cerrar|volver|revisar|buscar|filtrar|ver |detalle|descargar|compartir|ubicación|mapa|capas|continuar/.test(text);
    if (harmless) return false;
    return /guardar|crear|registrar|confirmar|enviar|eliminar|borrar|aprobar|actualizar|modificar|fusionar|anular|pagar|descontar|ajustar|finalizar/.test(text);
  }

  function blockOfflineMutation(event) {
    if (navigator.onLine || !looksLikeSensitiveAction(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const draft = saveCurrentDraft('Operación pendiente por falta de conexión');
    window.showToast?.(draft
      ? 'Sin internet. Conservamos el formulario como borrador. Se debe revisar y confirmar al reconectar.'
      : 'Esta operación requiere internet. No se realizó ningún cambio.', 'error');
  }

  function isIgnoredDirtyFieldV840(el) {
    if (!el?.matches?.('input, textarea, select')) return true;
    if (['password','file','hidden','search'].includes(String(el.type || '').toLowerCase())) return true;
    if (el.closest?.('[data-nv-no-dirty="true"], .nvAiPage, .nvAiOverlay, .loginShell, .v7UpdateHero, .nv833SessionCard')) return true;
    const identity = `${el.id || ''} ${el.name || ''} ${el.placeholder || ''} ${el.getAttribute?.('aria-label') || ''}`.toLowerCase();
    return /buscar|busqueda|búsqueda|filtro|filtrar|consulta|mensaje|chat|quick|search|nvai|version|actualiz/.test(identity);
  }

  function dirtyScopeHasCommitActionV840(el) {
    const scope = el.closest?.('form, .overlay, .sheet, #mainArea');
    if (!scope) return false;
    const formId = String(scope.id || '').toLowerCase();
    if (/login|register|recover|sessionrecovery/.test(formId)) return false;
    if (scope.matches?.('form') && !scope.closest?.('.loginShell')) return true;
    const actionText = [...scope.querySelectorAll?.('button, input[type="submit"]') || []]
      .map(button => `${button.textContent || ''} ${button.value || ''} ${button.id || ''}`.toLowerCase()).join(' ');
    return /guardar|registrar|confirmar|crear|aprobar|finalizar|actualizar datos|rendir|generar venta|continuar venta/.test(actionText);
  }

  function shouldTrackDirtyFieldV840(el) {
    if (isIgnoredDirtyFieldV840(el)) return false;
    if (el.closest?.('[data-nv-dirty-scope="true"], form[data-nv-transactional="true"], .nvTransactionalForm')) return true;
    return dirtyScopeHasCommitActionV840(el);
  }

  function clearMeaningfulDirtyV840(reason = '') {
    document.querySelectorAll?.('[data-nv-dirty-changed="true"]').forEach(el => el.removeAttribute('data-nv-dirty-changed'));
    window.V7_FORM_DIRTY = false;
    window.dispatchEvent(new CustomEvent('nv:dirty-cleared', { detail: { reason } }));
  }

  function hasMeaningfulDirtyFormV840() {
    const fields = [...document.querySelectorAll?.('[data-nv-dirty-changed="true"]') || []]
      .filter(el => el.isConnected && shouldTrackDirtyFieldV840(el));
    if (!fields.length) {
      window.V7_FORM_DIRTY = false;
      return false;
    }
    return true;
  }

  function trackEditing(event) {
    const el = event.target;
    if (!shouldTrackDirtyFieldV840(el)) return;
    el.setAttribute('data-nv-dirty-changed', 'true');
    window.V7_FORM_DIRTY = true;
    clearTimeout(inputTimer);
    inputTimer = setTimeout(() => {
      if (!navigator.onLine) saveCurrentDraft('Edición conservada sin conexión');
    }, 450);
  }

  function handleOnline() {
    lastOnlineState = true;
    updateBanner('reconnecting');
    clearTimeout(reconnectTimer);
    // La capa Supabase ya coordina el reinicio Realtime y una única sincronización.
    // No repetir esos procesos desde la interfaz ni proclamar "En línea" por tiempo.
    reconnectTimer = setTimeout(() => updateBanner(), 1200);
  }

  function handleOffline() {
    lastOnlineState = false;
    saveCurrentDraft('Conexión interrumpida');
    makeReadonlySnapshot();
    updateBanner('offline');
  }

  function updateFromCloud(event) {
    const state = event.detail?.state;
    if(state === 'online') makeReadonlySnapshot();
    // Escuchar las cuatro posibilidades; no confundir una suscripción Realtime
    // con una carga exitosa de datos comerciales.
    updateBanner(state || '');
  }

  function updateFromConfirmedSync() {
    if(!navigator.onLine || window.CloudConnection?.state !== 'online') return;
    setLastSync();
    makeReadonlySnapshot();
  }

  function openContinuityCenter() {
    const draft = readDraft();
    const snapshot = readSnapshot();
    const html = `
      <h2>Conexión y continuidad <span class="x" id="closeSheet">✕</span></h2>
      <div class="nv805ContinuityStatus ${navigator.onLine && window.CloudConnection?.state === 'online' ? 'online' : 'offline'}"><strong>${!navigator.onLine ? 'Sin internet' : window.CloudConnection?.state === 'online' ? 'Supabase conectado' : 'Verificando Supabase'}</strong><span>${!navigator.onLine ? 'Solo lectura y conservación local temporal.' : window.CloudConnection?.state === 'online' ? 'La conexión está disponible. Revisa la última sincronización confirmada.' : 'Hay internet, pero la conexión con Supabase aún no está confirmada.'}</span></div>
      <div class="cloudRule"><span>Última actualización confirmada</span><strong>${esc(formatDate(getLastSync() || snapshot?.savedAt))}</strong></div>
      <div class="cloudRule"><span>Borrador pendiente</span><strong>${draft ? 'Sí · requiere revisión' : 'No'}</strong></div>
      <div class="cloudRule"><span>Envío automático</span><strong>No existe</strong></div>
      <div class="cloudRule"><span>Fuente oficial</span><strong>Supabase</strong></div>
      <div class="nv805SafeNotice"><strong>Protección activa</strong><p>Sin internet se conserva la pantalla y el formulario. Ventas, pagos, inventario, precios y demás cambios permanecen bloqueados hasta recuperar conexión.</p></div>
      ${draft ? '<button class="btn block" id="reviewDraftCenter">Revisar borrador</button>' : ''}
      <button class="btn outline block" id="closeContinuityCenter">Cerrar</button>`;
    openSheet(html, (overlay, close) => {
      overlay.querySelector('#closeSheet').addEventListener('click', close);
      overlay.querySelector('#closeContinuityCenter').addEventListener('click', close);
      overlay.querySelector('#reviewDraftCenter')?.addEventListener('click', () => { close(); openDraftReview(); });
    });
  }

  function init() {
    compactLegacySnapshotV101();
    ensureBanner();
    updateBanner();
    document.addEventListener('click', blockOfflineMutation, true);
    document.addEventListener('submit', blockOfflineMutation, true);
    document.addEventListener('input', trackEditing, true);
    document.addEventListener('change', trackEditing, true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('nv:connection', updateFromCloud);
    window.addEventListener('nv:data-synced', updateFromConfirmedSync);
    window.addEventListener('nv:form-saved', () => { clearDraft(); clearMeaningfulDirtyV840('form-saved'); });
    setInterval(() => {
      if (navigator.onLine && window.CloudConnection?.state === 'online') makeReadonlySnapshot();
    }, 90000);
  }

  Object.assign(window, {
    NV805OfflineContinuity: {
      init, updateConnectionBadge: updateBanner, readDraft, saveCurrentDraft, clearDraft, clearSensitiveLocalContinuityV101, applyDraftToVisibleForm,
      openDraftReview, openContinuityCenter, readSnapshot, makeReadonlySnapshot,
      getLastSync, setLastSync, shouldTrackDirtyFieldV840, hasMeaningfulDirtyFormV840, clearMeaningfulDirtyV840
    },
    openOfflineContinuityCenterV805: openContinuityCenter,
    hasMeaningfulDirtyFormV840,
    clearMeaningfulDirtyV840
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
