/**
 * StoneFlex · Puente de avisos de showroom (Google Apps Script)
 * ----------------------------------------------------------------
 * Recibe el aviso desde la página web y lo reenvía a Telegram
 * (y opcionalmente por correo). El token del bot NUNCA llega al navegador:
 * vive en las "Propiedades del script" de este proyecto.
 *
 * Propiedades del script (Configuración del proyecto ⚙️ > Propiedades del script):
 *   TELEGRAM_TOKEN   Token que te dio @BotFather          (obligatorio para Telegram)
 *   CHAT_IDS         ID(s) de chat, separados por coma    (ej. 123456789,-1001234567890)
 *   APP_KEY          La misma clave que pusiste en CONFIG.APP_KEY del index.html
 *   EMAIL            (opcional) correo(s) para recibir también el aviso, separados por coma
 */

const MAX_POR_MINUTO = 20; // freno anti-abuso: máximo de avisos por minuto

function doPost(e) {
  try {
    const props = PropertiesService.getScriptProperties();
    const datos = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    // 1) Validar clave compartida
    if (!datos.key || datos.key !== props.getProperty('APP_KEY')) {
      return responder({ ok: false, error: 'clave inválida' });
    }

    // 2) Evitar duplicados (reintentos de la cola) y abuso
    const cache = CacheService.getScriptCache();
    const id = String(datos.id || '').slice(0, 64);
    if (id && cache.get('id_' + id)) return responder({ ok: true, duplicado: true });
    const minuto = 'rate_' + Math.floor(Date.now() / 60000);
    const usados = Number(cache.get(minuto) || 0);
    if (usados >= MAX_POR_MINUTO) return responder({ ok: false, error: 'demasiados avisos' });
    cache.put(minuto, String(usados + 1), 120);

    // 3) Armar el mensaje
    const producto = limpiar(datos.producto, 500) || 'Sin producto';
    const categoria = limpiar(datos.categoria, 40);
    const cliente = limpiar(datos.cliente, 40);
    const showroom = limpiar(datos.showroom, 60) || 'Showroom';
    const fecha = datos.hora ? new Date(datos.hora) : new Date();
    const hora = Utilities.formatDate(fecha, Session.getScriptTimeZone(), 'HH:mm');

    const texto =
      '🔔 <b>Pedido en ' + html(showroom) + '</b>\n' +
      (producto.indexOf(', ') > -1
        ? html(categoria || 'Pedido') + ':\n' + producto.split(', ').map(p => '• <b>' + html(p) + '</b>').join('\n') + '\n'
        : (categoria ? html(categoria) + ': ' : 'Pedido: ') + '<b>' + html(producto) + '</b>\n') +
      (cliente ? 'Cliente: ' + html(cliente) + '\n' : '') +
      'Hora: ' + hora + (datos.reintento ? ' (enviado con retraso)' : '');

    // 4) Enviar
    let enviados = 0;
    const token = props.getProperty('TELEGRAM_TOKEN');
    const chats = (props.getProperty('CHAT_IDS') || '').split(',').map(s => s.trim()).filter(String);
    if (token && chats.length) enviados += enviarTelegram(token, chats, texto);

    const email = props.getProperty('EMAIL');
    if (email) {
      MailApp.sendEmail({
        to: email,
        subject: 'Pedido en showroom: ' + producto + (cliente ? ' · ' + cliente : ''),
        htmlBody: texto.replace(/\n/g, '<br>')
      });
      enviados++;
    }

    if (!enviados) return responder({ ok: false, error: 'sin destino configurado o Telegram rechazó el envío' });
    if (id) cache.put('id_' + id, '1', 21600);
    return responder({ ok: true });
  } catch (err) {
    console.error(err);
    return responder({ ok: false, error: String(err) });
  }
}

/** Permite abrir la URL /exec en el navegador para comprobar que está viva. */
function doGet() {
  return responder({ ok: true, servicio: 'Avisos StoneFlex activo' });
}

function enviarTelegram(token, chats, texto) {
  const peticiones = chats.map(chat => ({
    url: 'https://api.telegram.org/bot' + token + '/sendMessage',
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({ chat_id: chat, text: texto, parse_mode: 'HTML' }),
    muteHttpExceptions: true
  }));
  const respuestas = UrlFetchApp.fetchAll(peticiones); // en paralelo
  let ok = 0;
  respuestas.forEach((r, i) => {
    if (r.getResponseCode() === 200) ok++;
    else console.error('Telegram ' + chats[i] + ': ' + r.getContentText());
  });
  return ok;
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function limpiar(v, max) { return String(v || '').replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, max); }
function html(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

/* ================================================================
   UTILIDADES DE CONFIGURACIÓN · ejecútalas desde el editor (▶ Ejecutar)
   ================================================================ */

/**
 * PASO A: después de que la persona de servicio le escriba "hola" al bot
 * (o lo agregues a un grupo y alguien escriba), ejecuta esta función y mira
 * el "Registro de ejecución": verás los chat_id disponibles.
 */
function obtenerChatId() {
  const token = PropertiesService.getScriptProperties().getProperty('TELEGRAM_TOKEN');
  if (!token) throw new Error('Primero guarda TELEGRAM_TOKEN en las Propiedades del script.');
  const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/getUpdates', { muteHttpExceptions: true });
  const data = JSON.parse(r.getContentText());
  if (!data.ok) throw new Error('Telegram respondió: ' + r.getContentText());
  const vistos = {};
  (data.result || []).forEach(u => {
    const m = u.message || u.my_chat_member || u.channel_post;
    if (m && m.chat) vistos[m.chat.id] = (m.chat.title || [m.chat.first_name, m.chat.last_name].filter(String).join(' ')) + ' (' + m.chat.type + ')';
  });
  if (!Object.keys(vistos).length) console.log('No hay mensajes. Escríbele "hola" al bot desde el celular de servicio y vuelve a ejecutar.');
  Object.keys(vistos).forEach(id => console.log('chat_id: ' + id + '  →  ' + vistos[id]));
}

/** PASO B: envía un aviso de prueba sin pasar por la página web. */
function probarEnvio() {
  const key = PropertiesService.getScriptProperties().getProperty('APP_KEY');
  const r = doPost({ postData: { contents: JSON.stringify({
    key: key, categoria: 'Café', producto: 'Café de Colombia', cliente: 'Cliente de prueba', showroom: 'Prueba desde Apps Script',
    hora: new Date().toISOString(), id: 'prueba-' + Date.now()
  }) } });
  console.log(r.getContent());
}
