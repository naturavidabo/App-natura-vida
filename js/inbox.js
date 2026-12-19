/* inbox.js — Buzón conectado directamente a Supabase. */

let inboxAudioV131 = null;
let inboxAudioUserV131 = '';
const inboxPlayedIdsV131 = new Set();
function inboxUserV131(){return String(AppState.session?.onlineUserId||AppState.session?.userId||'');}
function inboxSoundEnabledV131(){return !!inboxAudioV131&&inboxAudioV131.state==='running'&&inboxAudioUserV131===inboxUserV131();}
function inboxSoundRequestedV131(who=inboxUserV131()){
  if(!who)return false;
  try{return window.localStorage?.getItem('nv_inbox_sound:'+who)==='on'||inboxAudioUserV131===who;}
  catch(_){return inboxAudioUserV131===who;}
}
function rememberInboxSoundV131(who,on){
  try{window.localStorage?.setItem('nv_inbox_sound:'+who,on?'on':'off');}catch(_){}
}
async function resumeInboxSoundV131(who){
  const Ctx=window.AudioContext||window.webkitAudioContext;
  if(!Ctx)throw Error('Este navegador no admite sonido en la aplicación.');
  if(!inboxAudioV131||inboxAudioV131.state==='closed')inboxAudioV131=new Ctx();
  await inboxAudioV131.resume();
  if(inboxAudioV131.state!=='running')throw Error('El navegador bloqueó el sonido. Prueba tocar Activar sonido de nuevo.');
  if(who===inboxUserV131())inboxAudioUserV131=who;
}
window.addEventListener?.('pointerdown',event=>{
  if(event.target?.closest?.('#nv131InboxSound'))return;
  const who=inboxUserV131();
  if(inboxSoundRequestedV131(who)&&!inboxSoundEnabledV131())void resumeInboxSoundV131(who).catch(()=>{});
},{passive:true});

const inboxTonesV131={
  soft:{label:'Discreto',notes:[580,700],interval:.13,duration:.11,volume:.12},
  clear:{label:'Claro',notes:[620,840],interval:.15,duration:.13,volume:.22},
  strong:{label:'Más audible',notes:[660,900,1100],interval:.16,duration:.14,volume:.38}
};
function inboxToneV131(){
  try{const value=window.localStorage?.getItem('nv_inbox_tone:'+inboxUserV131());if(Object.hasOwn(inboxTonesV131,value))return value;}catch(_){}
  return 'soft';
}
function setInboxToneV131(tone){
  if(!Object.hasOwn(inboxTonesV131,tone))return false;
  try{window.localStorage?.setItem('nv_inbox_tone:'+inboxUserV131(),tone);}catch(_){}
  return true;
}
function playNotificationBeatV725(tone = inboxToneV131(), preview = false) {
  if(!inboxSoundEnabledV131()&&!(preview&&inboxAudioV131?.state==='running'))return;
  const ctx=inboxAudioV131, start=ctx.currentTime, style=inboxTonesV131[tone]||inboxTonesV131.soft;
  style.notes.forEach((note,index)=>{
    const osc=ctx.createOscillator(), gain=ctx.createGain(), at=start+index*style.interval;
    osc.type='sine';
    osc.frequency.value=note;
    gain.gain.setValueAtTime(.0001,at);
    gain.gain.exponentialRampToValueAtTime(style.volume,at+.02);
    gain.gain.exponentialRampToValueAtTime(.0001,at+style.duration);
    osc.connect(gain);gain.connect(ctx.destination);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
    osc.start(at);osc.stop(at+style.duration+.01);
  });
}
async function previewInboxToneV131(tone){
  const who=inboxUserV131();
  if(!who||!setInboxToneV131(tone))return;
  if(inboxSoundRequestedV131(who)){
    await resumeInboxSoundV131(who);
    playNotificationBeatV725(tone);
    return;
  }
  const Ctx=window.AudioContext||window.webkitAudioContext;
  if(!Ctx)throw Error('Este navegador no admite sonido en la aplicación.');
  if(!inboxAudioV131||inboxAudioV131.state==='closed')inboxAudioV131=new Ctx();
  await inboxAudioV131.resume();
  playNotificationBeatV725(tone,true);
  // Una prueba manual nunca cambia la preferencia de silencio.
}
async function toggleInboxSoundV131() {
  const who=inboxUserV131();
  if(!who)return false;
  if(inboxSoundRequestedV131(who)){
    inboxAudioUserV131='';
    rememberInboxSoundV131(who,false);
    if(inboxAudioV131?.state==='running')await inboxAudioV131.suspend();
    return false;
  }
  await resumeInboxSoundV131(who);
  rememberInboxSoundV131(who,true);
  playNotificationBeatV725();
  return true;
}
function notifyIncomingInboxV131(payload) {
  if(payload?.eventType!=='INSERT'||!payload.new?.id||!requireAuth())return false;
  const msg=normalizeMessage(payload.new), who=inboxUserV131();
  if(!who||msg.status==='read'||String(msg.senderUserId||'')===who||!messageVisibleForCurrentUser(msg))return false;
  if(msg.recipientUserId&&String(msg.recipientUserId)!==who)return false;
  const key=who+':'+msg.id;
  if(inboxPlayedIdsV131.has(key))return false;
  inboxPlayedIdsV131.add(key);
  if(inboxPlayedIdsV131.size>300)inboxPlayedIdsV131.delete(inboxPlayedIdsV131.values().next().value);
  try{playNotificationBeatV725();}catch(_){}
  window.dispatchEvent(new CustomEvent('nv:inbox-new',{detail:msg}));
  return true;
}

function normalizeMessage(m = {}) {
  const now = Date.now();
  return {
    id: m.id || uid('msg'),
    type: m.type || 'general',
    title: m.title || 'Mensaje',
    body: m.body || '',
    senderUserId: m.senderUserId || m.sender_user_id || null,
    senderName: m.senderName || m.sender_name || '',
    senderRole: m.senderRole || m.sender_role || '',
    recipientRole: m.recipientRole || m.recipient_role || 'Administrador',
    recipientUserId: m.recipientUserId || m.recipient_user_id || null,
    status: m.status || 'unread',
    payload: m.payload || {},
    createdAt: Number(m.createdAt || (m.created_at ? new Date(m.created_at).getTime() : now)),
    updatedAt: Number(m.updatedAt || (m.updated_at ? new Date(m.updated_at).getTime() : now))
  };
}

function messageVisibleForCurrentUser(message) {
  if (!requireAuth()) return false;
  const m = normalizeMessage(message);
  if (isAdmin && isAdmin()) return m.recipientRole === 'Administrador' || !m.recipientRole || m.recipientUserId === AppState.session.userId || m.recipientUserId === AppState.session.onlineUserId;
  const uid = AppState.session.userId;
  const onlineId = AppState.session.onlineUserId;
  return m.recipientUserId === uid || m.recipientUserId === onlineId || m.senderUserId === uid || m.senderUserId === onlineId || m.recipientRole === AppState.session.roleName;
}

async function saveLocalMessage(message) {
  const msg = normalizeMessage(message);
  await DB.put('messages', msg);
  AppState.messages = await DB.getAll('messages');
  return msg;
}

async function sendAdminMessage(type, title, body, payload = {}) {
  const msg = normalizeMessage({
    type,
    title,
    body,
    senderUserId: AppState.session ? (AppState.session.onlineUserId || AppState.session.userId) : null,
    senderName: AppState.session ? (AppState.session.fullName || AppState.session.username) : '',
    senderRole: AppState.session ? AppState.session.roleName : '',
    recipientRole: 'Administrador',
    status: 'unread',
    payload
  });
  // El envío inmediato hacia Supabase ahora ocurre dentro de saveLocalMessage
  // conexión en este momento.
  await saveLocalMessage(msg);
  await refreshInboxBadge({ silent: true }).catch(() => {});
  return msg;
}

async function syncInboxFromCloud() {
  if (!isOnlineConfigured() || !window.fetchCloudInboxMessages) return { ok: true, count: 0, localOnly: true };
  const res = await fetchCloudInboxMessages().catch(err => ({ ok: false, message: err.message }));
  if (!res.ok) return res;
  const rows = (res.messages || []).map(normalizeMessage);
  await DB.clear('messages').catch(() => {});
  if (rows.length) await DB.bulkPut('messages', rows, { silent: true }).catch(() => {});
  AppState.messages = await DB.getAll('messages').catch(() => []);
  return { ok: true, count: rows.length };
}

let inboxUnreadSummaryV131=null,inboxUnreadRevisionV131=0;
window.getInboxUnreadForAssistantV131=()=>{
  const who=inboxUserV131();
  return who&&inboxUnreadSummaryV131?.who===who&&requireAuth()?inboxUnreadSummaryV131.count:null;
};
async function refreshInboxBadge(options = {}) {
  const who=inboxUserV131(), revision=++inboxUnreadRevisionV131;
  // Para evitar congelamientos, el buzón no consulta Supabase en cada render.
  // Sólo actualiza online si se solicita explícitamente con forceCloud.
  if (options.forceCloud && requireAuth()) await syncInboxFromCloud().catch(() => {});
  const records = await DB.getAll('messages').catch(() => null);
  if(revision!==inboxUnreadRevisionV131||who!==inboxUserV131())return null;
  const messages=(records||[]).map(normalizeMessage);
  if(records)AppState.messages = messages;
  const unread = records&&who?messages.filter(m => messageVisibleForCurrentUser(m) && m.status !== 'read'
    && (!m.recipientUserId||[who,AppState.session?.userId,AppState.session?.onlineUserId].some(id=>id&&String(id)===String(m.recipientUserId)))
    && ![who,AppState.session?.userId,AppState.session?.onlineUserId].some(id=>id&&String(id)===String(m.senderUserId))).length:null;
  inboxUnreadSummaryV131={who,count:unread};
  window.dispatchEvent(new Event('nv:inbox-unread'));
  const btn = document.getElementById('inboxFloatBtn');
  const dot = document.getElementById('inboxDot');
  const count = document.getElementById('inboxCount');
  if (btn) btn.classList.toggle('hidden', !requireAuth());
  if (dot) dot.classList.toggle('hidden', unread === 0);
  if (count) count.textContent = unread ? String(unread) : '';
  return unread;
}

function installInboxButton() {
  const stamp = document.getElementById('dateStamp');
  if (!stamp || document.getElementById('inboxFloatBtn')) return;
  const btn = document.createElement('button');
  btn.id = 'inboxFloatBtn';
  btn.className = 'inboxFloatBtn hidden';
  btn.type = 'button';
  btn.innerHTML = `<span class="mailIcon">✉</span><span id="inboxDot" class="inboxDot hidden"></span><span id="inboxCount" class="inboxCount"></span>`;
  btn.title = 'Buzón de mensajes y pedidos';
  stamp.insertAdjacentElement('afterend', btn);
  btn.addEventListener('click', () => openInboxPanel(true));
}

async function markLocalMessageRead(id) {
  const msg = await DB.get('messages', id).catch(() => null);
  if (!msg) return;
  msg.status = 'read';
  msg.updatedAt = Date.now();
  await DB.put('messages', msg, { silent: true });
  if (window.markCloudMessageRead && isOnlineConfigured()) await markCloudMessageRead(id).catch(() => {});
}

async function openMessageComposer(options = {}) {
  if (!requireAuth()) return;
  const adminMode = isAdmin && isAdmin();
  const replyTo = options.replyTo || null;
  const recipientUserId = options.recipientUserId || (replyTo ? replyTo.senderUserId : null);
  const recipientName = options.recipientName || (replyTo ? replyTo.senderName : 'Administrador');
  if (adminMode && !recipientUserId) {
    showToast('Abre un mensaje de un representante para responderle.', 'error');
    return;
  }
  const suggestedTitle = replyTo ? `Respuesta: ${String(replyTo.title || 'Mensaje').replace(/^Respuesta:\s*/i, '')}` : 'Consulta al administrador';
  openSheet(`
    <h2>${replyTo ? 'Responder mensaje' : 'Escribir al administrador'} <span class="x" id="closeSheet">✕</span></h2>
    <div class="v7CashNotice">Destino: <strong>${escapeHtml(recipientName || (adminMode ? 'Representante' : 'Administrador'))}</strong>. Este buzón es para pedidos, consultas breves y coordinación comercial.</div>
    <div class="field"><label>Tipo de mensaje</label><select id="messageType"><option value="general">Consulta general</option><option value="pedido">Pedido o producto</option><option value="soporte">Problema con la aplicación</option><option value="pago">Pago o comprobante</option></select></div>
    <div class="field"><label>Asunto</label><input id="messageTitle" maxlength="100" value="${escapeHtml(suggestedTitle)}" placeholder="Resume el motivo"></div>
    <div class="field"><label>Mensaje</label><textarea id="messageBody" rows="6" maxlength="1200" placeholder="Escribe aquí el detalle necesario…"></textarea></div>
    <div class="nvSheetActions"><button class="btn block" id="sendDirectMessage">Enviar mensaje</button></div>
  `, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', close);
    const body = $('#messageBody', overlay);
    setTimeout(() => body && body.focus(), 120);
    $('#sendDirectMessage', overlay).addEventListener('click', async () => {
      if (!navigator.onLine) return showToast('Necesitas internet para enviar el mensaje.', 'error');
      const title = $('#messageTitle', overlay).value.trim();
      const text = body.value.trim();
      if (title.length < 3) return showToast('Escribe un asunto breve.', 'error');
      if (text.length < 3) return showToast('Escribe el mensaje.', 'error');
      const btn = $('#sendDirectMessage', overlay);
      btn.disabled = true;
      btn.textContent = 'Enviando…';
      try {
        await saveLocalMessage({
          id: uid('msg'),
          type: $('#messageType', overlay).value,
          title,
          body: text,
          senderUserId: AppState.session.onlineUserId || AppState.session.userId,
          senderName: AppState.session.fullName || AppState.session.email || '',
          senderRole: AppState.session.roleName || '',
          recipientRole: adminMode ? 'Representante' : 'Administrador',
          recipientUserId: adminMode ? recipientUserId : null,
          status: 'unread',
          payload: replyTo ? { replyToMessageId: replyTo.id } : {}
        });
        await syncInboxFromCloud().catch(() => {});
        await refreshInboxBadge({ silent: true }).catch(() => {});
        close();
        showToast('Mensaje enviado correctamente.');
        setTimeout(() => openInboxPanel(), 80);
      } catch (error) {
        btn.disabled = false;
        btn.textContent = 'Reintentar envío';
        showToast((window.messageFromError ? messageFromError(error) : error.message) || 'No se pudo enviar el mensaje.', 'error');
      }
    });
  });
}

function inboxMessageCardV131(m) { return `<div data-inbox-id="${escapeHtml(m.id)}" class="messageCard ${m.status !== 'read' ? 'unread' : ''}">
        <div class="messageTop">
          <strong>${escapeHtml(m.title)}</strong>
          <span>${fmtDate(m.createdAt)}</span>
        </div>
        <p>${escapeHtml(m.body)}</p>
        <div class="messageMeta">${escapeHtml(m.senderName || 'Sistema')} · ${escapeHtml(m.senderRole || '')} · ${escapeHtml(m.type)}</div>
        <div class="messageActions">
          ${m.status !== 'read' ? `<button class="btn sm outline markReadBtn" data-id="${escapeHtml(m.id)}">Marcar leído</button>` : `<span class="tinytag">Leído</span>`}
          ${m.type === 'purchase_order' && isAdmin() ? `<button class="btn sm openOrdersBtn">Ver pedidos</button>` : ''}
          ${isAdmin() && m.senderUserId && m.senderUserId !== (AppState.session.onlineUserId || AppState.session.userId) ? `<button class="btn sm replyMessageBtn" data-id="${escapeHtml(m.id)}">Responder</button>` : ''}
        </div>
      </div>`; }

async function openInboxPanel() {
  if (navigator.onLine && requireAuth() && window.syncInboxFromCloud) {
    await syncInboxFromCloud().catch(() => {});
  }
  const messages = (await DB.getAll('messages').catch(() => [])).map(normalizeMessage)
    .filter(messageVisibleForCurrentUser)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 80);
  const unread = messages.filter(m => m.status !== 'read').length;
  const previousDeliveries=isAdmin()&&window.backordersStatsV11?backordersStatsV11().units:0;
  openSheet(`
    <h2>Buzón <span class="x" id="closeSheet">✕</span></h2>
    <p class="nv131InboxCaption" role="status" id="nv131InboxCount">Mensajes y avisos · ${unread} sin leer</p>
    <div class="nv131InboxToolbar" role="group" aria-label="Filtrar mensajes">
      <button type="button" class="btn outline" data-inbox-filter="all" aria-pressed="true">Todos</button>
      <button type="button" class="btn outline" data-inbox-filter="unread" aria-pressed="false">No leídos</button>
      <button type="button" class="btn outline" id="nv131InboxSound" aria-pressed="${inboxSoundRequestedV131()}"><span aria-hidden="true">🔔</span> <span id="nv131InboxSoundText">${inboxSoundRequestedV131()?'Silenciar':'Activar sonido'}</span></button>
    </div>
    <div class="nv131InboxTone"><label for="nv131InboxToneSelect">Tono de aviso</label>
      <select id="nv131InboxToneSelect">${Object.entries(inboxTonesV131).map(([key,t])=>`<option value="${key}" ${inboxToneV131()===key?'selected':''}>${t.label}</option>`).join('')}</select>
      <button class="btn outline" type="button" id="nv131InboxToneTry">Probar</button>
    </div>
    <p id="nv131InboxSoundStatus" class="muted" role="status"></p>
    <section class="nv131InboxPush">
      <button type="button" class="btn outline block" id="nvInboxPushToggle" aria-pressed="false">Activar avisos del teléfono</button>
      <button type="button" class="btn ghost block hidden" id="nvInboxPushTest">Probar aviso del teléfono</button>
      <p class="muted" id="nvInboxPushStatus" role="status">Recibe avisos aunque la app no esté abierta. Solo se activa en este dispositivo.</p>
    </section>
    ${previousDeliveries?`<button type="button" class="btn outline block" id="nv131PreviousDeliveries">Entregas anteriores · ${previousDeliveries} ${previousDeliveries===1?'unidad':'unidades'}</button>`:''}
    <div id="nv131InboxNoUnread" class="empty compact hidden"><h3>No tienes avisos sin leer</h3></div>
    ${!isAdmin() ? '<button class="btn block inboxComposeBtn" id="composeAdminMessage">Escribir al administrador</button>' : ''}
    <div id="nv131InboxMessages">${messages.map(inboxMessageCardV131).join('')}</div>
    <div class="empty compact ${messages.length?'hidden':''}" id="nv131InboxEmpty"><span class="ic">📭</span><h3>Sin mensajes</h3><p>Cuando llegue un pedido o aviso aparecerá aquí.</p></div>
  `, (overlay, close) => {
    $('#closeSheet', overlay).addEventListener('click', close);
    $('#nv131PreviousDeliveries',overlay)?.addEventListener('click',()=>{close();window.openBackordersSheetV11?.();});
    $all('[data-inbox-filter]',overlay).forEach(btn=>btn.addEventListener('click',()=>{
      const unreadOnly=btn.dataset.inboxFilter==='unread';
      $all('[data-inbox-filter]',overlay).forEach(other=>other.setAttribute('aria-pressed',String(other===btn)));
      $all('.messageCard',overlay).forEach(card=>card.classList.toggle('hidden',unreadOnly&&!card.classList.contains('unread')));
      $('#nv131InboxNoUnread',overlay).classList.toggle('hidden',!unreadOnly||messages.some(m=>m.status!=='read'));
      $('#nv131InboxEmpty',overlay)?.classList.toggle('hidden',unreadOnly);
    }));
    const sound=$('#nv131InboxSound',overlay);
    const toneSelect=$('#nv131InboxToneSelect',overlay);
    toneSelect.onchange=()=>setInboxToneV131(toneSelect.value);
    $('#nv131InboxToneTry',overlay).onclick=async()=>{
      const status=$('#nv131InboxSoundStatus',overlay);
      try{await previewInboxToneV131(toneSelect.value);status.textContent='Tono de prueba.';}
      catch(e){status.textContent=e?.message||'No se pudo reproducir el tono.';}
    };
    sound.onclick=async()=>{
      sound.disabled=true;
      const status=$('#nv131InboxSoundStatus',overlay);
      try{
        const active=await toggleInboxSoundV131();
        $('#nv131InboxSoundText',overlay).textContent=active?'Silenciar':'Activar sonido';
        sound.setAttribute('aria-pressed',String(active));
        status.textContent=active?'Sonido activo mientras usas la app.':'Sonido desactivado.';
      }catch(e){status.textContent=e?.message||'No se pudo activar el sonido.';}
      finally{sound.disabled=false;}
    };
    window.NVInboxPush?.mount(overlay);
    const composeBtn = $('#composeAdminMessage', overlay);
    if (composeBtn) composeBtn.addEventListener('click', () => { close(); setTimeout(() => openMessageComposer(), 80); });
    overlay.addEventListener('click',async event=>{
      const reply=event.target.closest('.replyMessageBtn');
      if(reply){
        const message=messages.find(m=>m.id===reply.dataset.id);
        if(message){close();setTimeout(()=>openMessageComposer({replyTo:message,recipientUserId:message.senderUserId,recipientName:message.senderName}),80);}
        return;
      }
      const read=event.target.closest('.markReadBtn');
      if(read){
        read.disabled=true;
        await markLocalMessageRead(read.dataset.id);
        await refreshInboxBadge({silent:true});
        if(overlay.isConnected){close();await openInboxPanel();}
        return;
      }
      if(event.target.closest('.openOrdersBtn')){close();navigateTo(isAdmin()?'pedidos':'compra');}
    });
    const arrivals=event=>{
      if(!overlay.isConnected){window.removeEventListener('nv:inbox-new',arrivals);return;}
      const message=event.detail;
      if(!message || messages.some(item=>item.id===message.id))return;
      messages.unshift(message);
      $('#nv131InboxMessages',overlay).insertAdjacentHTML('afterbegin',inboxMessageCardV131(message));
      $('#nv131InboxEmpty',overlay).classList.add('hidden');
      $('#nv131InboxNoUnread',overlay).classList.add('hidden');
      $('#nv131InboxCount',overlay).textContent=`Mensajes y avisos · ${messages.filter(m=>m.status!=='read').length} sin leer`;
    };
    window.addEventListener('nv:inbox-new',arrivals);
    new MutationObserver((_,observer)=>{
      if(!overlay.isConnected){window.removeEventListener('nv:inbox-new',arrivals);observer.disconnect();}
    }).observe(overlay.parentNode,{childList:true});

  });
  await refreshInboxBadge({ silent: true }).catch(() => {});
}

window.normalizeMessage = normalizeMessage;
window.messageVisibleForCurrentUser = messageVisibleForCurrentUser;
window.saveLocalMessage = saveLocalMessage;
window.sendAdminMessage = sendAdminMessage;
window.syncInboxFromCloud = syncInboxFromCloud;
window.refreshInboxBadge = refreshInboxBadge;
window.installInboxButton = installInboxButton;
window.openInboxPanel = openInboxPanel;
window.markLocalMessageRead = markLocalMessageRead;
window.openMessageComposer = openMessageComposer;

window.fetchAndCacheInboxMessages = syncInboxFromCloud;

window.notifyIncomingInboxV131 = notifyIncomingInboxV131;
