import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { MAX_MEDIA, validateMedia } from './media.js';

// Official contracts: Meta Graph v27.0, WhatsApp messages/media, debug_token,
// WABA subscribed_apps and Graph webhooks. No registration/migration endpoint is used.
export const META_GRAPH_VERSION = 'v27.0';
export const META_REQUIRED_SCOPES = ['whatsapp_business_management', 'whatsapp_business_messaging'];
const idPattern = /^\d{1,40}$/;
const versionPattern = /^v[1-9]\d?\.0$/;
// Meta business-scoped-user-ids: ISO alpha-2 + optional ENT + up to 128 alphanumeric characters.
// https://developers.facebook.com/documentation/business-messaging/whatsapp/business-scoped-user-ids#parent-business-scoped-user-ids
const bsuidPattern = /^[A-Z]{2}\.(?:ENT\.)?[A-Za-z0-9]{1,128}$/;
const mimeTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
const messages = {
  META_CONFIG_INVALID: 'Configuração Meta inválida ou incompleta.',
  META_REQUEST_FAILED: 'A Meta recusou a solicitação. Verifique a configuração e tente novamente.',
  META_UNAVAILABLE: 'A Meta está indisponível. Nenhuma nova tentativa foi feita automaticamente.',
  META_SEND_UNCERTAIN: 'O resultado do envio à Meta é incerto. Verifique o histórico antes de reenviar.',
  META_RESPONSE_INVALID: 'A Meta devolveu uma resposta inválida.',
  META_WEBHOOK_HTTPS_REQUIRED: 'Configure uma URL HTTPS pública para o webhook Meta.',
  META_SUBSCRIPTION_CONFIRMATION_REQUIRED: 'Confirme explicitamente a assinatura do webhook Meta.',
  META_IDENTITY_NOT_READY: 'Valide a identidade e as permissões Meta antes de assinar o webhook.',
  META_CUSTOMER_WINDOW_CLOSED: 'A janela de atendimento de 24 horas terminou. Use um modelo aprovado pela Meta.',
  META_RECIPIENT_INVALID: 'Destinatário Meta inválido.',
  META_TEXT_INVALID: 'A mensagem Meta deve ter de 1 a 4.096 caracteres.',
  META_MEDIA_INVALID: 'Mídia Meta inválida ou indisponível.',
  META_MEDIA_TOO_LARGE: 'A mídia Meta excede o limite de 5 MB do Zigue.',
  META_MEDIA_URL_BLOCKED: 'A URL de mídia Meta não está na lista de origens permitidas.',
  META_MEDIA_HASH_MISMATCH: 'A mídia recebida não corresponde ao hash informado pela Meta.',
  META_TEMPLATE_INVALID: 'Selecione um modelo Meta aprovado no idioma e na conta configurados.',
  META_TEMPLATE_OPT_IN_REQUIRED: 'Confirme a autorização do contato antes de enviar um modelo Meta.',
  META_CAPTION_INVALID: 'A legenda Meta deve ter até 1.024 caracteres.'
};
export const META_ERROR_MESSAGES = Object.freeze(messages);
export class MetaProviderError extends Error {
  constructor(code, { uncertain = false, status, providerCode } = {}) {
    super(messages[code] || messages.META_REQUEST_FAILED);
    this.name = 'MetaProviderError'; this.code = code; this.uncertain = uncertain;
    if (Number.isInteger(status)) this.status = status;
    if (Number.isInteger(providerCode)) this.providerCode = providerCode;
  }
}
const error = (code, details) => new MetaProviderError(code, details);
const equalSecret = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length > 0 &&
  Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const header = (headers, key) => typeof headers?.get === 'function' ? headers.get(key) : headers?.[key];
const cleanName = name => String(name || 'attachment').toWellFormed().replace(/[\x00-\x1f\x7f/\\"]/g, '_').slice(0, 120);
const plainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function webhookURL(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search ||
      !url.hostname.includes('.') || /^(localhost|127\.|0\.|\[|.*\.local$)/i.test(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}
function timestampMillis(value) {
  if (typeof value === 'number' || (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value))) {
    const n = Number(value); return Number.isFinite(n) ? (n < 1e12 ? n * 1000 : n) : NaN;
  }
  return typeof value === 'string' ? Date.parse(value) : NaN;
}
function recipient(contactId) {
  if (typeof contactId !== 'string') throw error('META_RECIPIENT_INVALID');
  if (/^\+?\d{7,15}$/.test(contactId)) return { to: '+' + contactId.replace(/^\+/, '') };
  const bsuid = contactId.startsWith('bsuid:') ? contactId.slice(6) : contactId;
  if (bsuidPattern.test(bsuid)) return { recipient: bsuid };
  throw error('META_RECIPIENT_INVALID');
}
function hasMessageField(subscription) {
  return Array.isArray(subscription?.fields) && subscription.fields.some(field =>
    (typeof field === 'string' ? field : field?.name) === 'messages');
}

export function createMetaProvider({ token = '', phoneNumberId = '', appId = '', appSecret = '',
  verifyToken = '', wabaId = '', webhookUrl = '', graphVersion = META_GRAPH_VERSION,
  fetchImpl = fetch, now = () => Date.now() } = {}) {
  const configValid = () => [phoneNumberId, appId, wabaId].every(id => typeof id === 'string' && idPattern.test(id)) &&
    [token, appSecret, verifyToken].every(value => typeof value === 'string' && value.length > 0 && !/[\x00-\x1f\x7f]/.test(value)) &&
    versionPattern.test(graphVersion);
  const requireConfig = () => { if (!configValid()) throw error('META_CONFIG_INVALID'); };
  const appToken = () => appId + '|' + appSecret;
  function graphURL(path, query = {}) {
    const url = new URL('https://graph.facebook.com/' + graphVersion + '/' + path);
    for (const [key, value] of Object.entries(query)) if (value !== undefined) url.searchParams.set(key, String(value));
    return url;
  }
  async function jsonRequest(path, { method = 'GET', query, body, accessToken = token, uncertainOnFailure = false } = {}) {
    requireConfig();
    let response;
    try {
      const proof = createHmac('sha256', appSecret).update(accessToken).digest('hex');
      response = await fetchImpl(graphURL(path, { ...query, appsecret_proof: proof }), { method, headers: {
        Authorization: 'Bearer ' + accessToken, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {})
      }, ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}),
      redirect: 'error', signal: AbortSignal.timeout(10000) });
    } catch {
      throw error(uncertainOnFailure ? 'META_SEND_UNCERTAIN' : 'META_UNAVAILABLE', { uncertain: uncertainOnFailure });
    }
    let parsed;
    try {
      const length = Number(response.headers.get('content-length'));
      if (Number.isFinite(length) && length > 1024 * 1024) throw 0;
      const chunks = []; let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length; if (size > 1024 * 1024) throw 0; chunks.push(chunk);
      }
      parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      throw error(uncertainOnFailure ? 'META_SEND_UNCERTAIN' : 'META_RESPONSE_INVALID', { uncertain: uncertainOnFailure });
    }
    if (!response.ok || parsed?.error) {
      // An upstream message can echo credentials/content. Return only a fixed message and numeric code.
      const uncertain = uncertainOnFailure && (response.status >= 500 || response.status === 408 || response.status === 429);
      throw error(uncertain ? 'META_SEND_UNCERTAIN' : 'META_REQUEST_FAILED', {
        uncertain, status: response.status, providerCode: parsed?.error?.code
      });
    }
    if (!plainObject(parsed)) throw error('META_RESPONSE_INVALID', { uncertain: uncertainOnFailure });
    return parsed;
  }
  async function pages(path, query, accessToken = token) {
    // Follow only opaque cursors on the original endpoint; never follow upstream paging URLs with credentials.
    const result = []; let after; const seen = new Set();
    for (let page = 0; page < 100; page++) {
      const value = await jsonRequest(path, { query: { ...query, ...(after ? { after } : {}) }, accessToken });
      if (!Array.isArray(value.data)) throw error('META_RESPONSE_INVALID');
      result.push(...value.data);
      if (!value.paging?.next) return result;
      const next = value.paging?.cursors?.after;
      if (typeof next !== 'string' || !next.length || next.length > 4096 || seen.has(next)) throw error('META_RESPONSE_INVALID');
      seen.add(next); after = next;
    }
    throw error('META_RESPONSE_INVALID');
  }
  function requireCustomerWindow(lastInboundAt) {
    const received = timestampMillis(lastInboundAt), clock = Number(now());
    if (!Number.isFinite(clock) || !Number.isFinite(received) || received > clock || clock - received >= 24 * 3600000)
      throw error('META_CUSTOMER_WINDOW_CLOSED');
  }
  function dispatchContext({ contactId, idempotencyKey }) {
    if (typeof idempotencyKey !== 'string' || !idempotencyKey.length || idempotencyKey.length > 512) throw error('META_CONFIG_INVALID');
    // Correlation only. Meta does not document this as a provider-side deduplication key.
    return { messaging_product: 'whatsapp', recipient_type: 'individual', ...recipient(contactId),
      messaging_account_id: wabaId, biz_opaque_callback_data: idempotencyKey };
  }
  async function send(payload) {
    const value = await jsonRequest(phoneNumberId + '/messages', { method: 'POST', body: payload, uncertainOnFailure: true });
    const id = value.messages?.[0]?.id;
    if (value.messaging_product !== 'whatsapp' || typeof id !== 'string' || !id.length || id.length > 512)
      throw error('META_SEND_UNCERTAIN', { uncertain: true });
    return { confirmed: true, accepted: true, id, delivery: 'accepted' };
  }
  async function validateConfiguration({ webhookUrl: candidateWebhook = webhookUrl } = {}) {
    const result = { ready: false, identityVerified: false, scopesVerified: false, subscribed: false,
      webhookVerified: false, phoneReady: false, phoneNumberId, appId, wabaId, graphVersion, issues: [] };
    if (!configValid()) { result.issues.push('META_CONFIG_INVALID'); return result; }
    const expectedWebhook = webhookURL(candidateWebhook);
    if (!expectedWebhook) { result.issues.push('META_WEBHOOK_HTTPS_REQUIRED'); return result; }
    try {
      const debug = (await jsonRequest('debug_token', { query: { input_token: token }, accessToken: appToken() })).data;
      const clock = Number(now()) / 1000;
      const unexpired = expiry => expiry === undefined || (Number.isFinite(Number(expiry)) && (Number(expiry) === 0 || Number(expiry) > clock));
      if (!debug || debug.is_valid !== true || String(debug.app_id) !== appId || debug.error ||
        !unexpired(debug.expires_at) || !unexpired(debug.data_access_expires_at)) {
        result.issues.push('META_TOKEN_IDENTITY_INVALID'); return result;
      }
      result.scopesVerified = META_REQUIRED_SCOPES.every(scope => Array.isArray(debug.scopes) && debug.scopes.includes(scope) &&
        (!Array.isArray(debug.granular_scopes) || debug.granular_scopes.filter(g => g.scope === scope).every(g =>
          !Array.isArray(g.target_ids) || g.target_ids.some(id => String(id) === wabaId))));
      if (!result.scopesVerified) { result.issues.push('META_SCOPES_MISSING'); return result; }
      const phones = await pages(wabaId + '/phone_numbers', { fields: 'id', limit: 100 });
      const phone = await jsonRequest(phoneNumberId, { query: { fields: 'id,status,display_phone_number,verified_name,webhook_configuration' } });
      result.identityVerified = String(phone.id) === phoneNumberId && phones.some(number => String(number.id) === phoneNumberId);
      result.phoneReady = phone.status === 'CONNECTED';
      if (!result.identityVerified) result.issues.push('META_PHONE_WABA_MISMATCH');
      if (!result.phoneReady) result.issues.push('META_PHONE_NOT_CONNECTED');
      const apps = await pages(wabaId + '/subscribed_apps');
      const ownApp = apps.find(app => String(app?.whatsapp_business_api_data?.id ?? app?.id ?? '') === appId);
      result.subscribed = !!ownApp;
      if (!result.subscribed) result.issues.push('META_WABA_NOT_SUBSCRIBED');
      const subscriptions = await pages(appId + '/subscriptions', undefined, appToken());
      const appSubscription = subscriptions.find(sub => sub.object === 'whatsapp_business_account' && sub.active === true && hasMessageField(sub));
      // Phone override wins over WABA override, which wins over app callback.
      const configuration = phone.webhook_configuration || {};
      const effectiveCallback = configuration.phone_number || configuration.whatsapp_business_account ||
        ownApp?.override_callback_uri || configuration.application || appSubscription?.callback_url;
      result.webhookVerified = !!appSubscription && webhookURL(effectiveCallback) === expectedWebhook;
      if (!result.webhookVerified) result.issues.push('META_WEBHOOK_NOT_CONFIGURED');
      result.ready = result.identityVerified && result.scopesVerified && result.phoneReady && result.subscribed && result.webhookVerified;
    } catch (failure) {
      result.issues.push(failure instanceof MetaProviderError ? failure.code : 'META_UNAVAILABLE');
    }
    return result;
  }
  return {
    name: 'meta', graphVersion,
    validateConfiguration,
    verifyChallenge(params) {
      if (!params || typeof params.get !== 'function' || params.get('hub.mode') !== 'subscribe' ||
        (typeof params.getAll === 'function' && ['hub.mode', 'hub.verify_token', 'hub.challenge'].some(k => params.getAll(k).length !== 1)) ||
        !equalSecret(params.get('hub.verify_token'), verifyToken)) return null;
      const challenge = params.get('hub.challenge');
      return typeof challenge === 'string' && /^\d{1,200}$/.test(challenge) ? challenge : null;
    },
    verifyWebhook(raw, headers) {
      const signature = header(headers, 'x-hub-signature-256');
      if (!Buffer.isBuffer(raw) || typeof appSecret !== 'string' || !appSecret ||
        typeof signature !== 'string' || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
      return timingSafeEqual(createHmac('sha256', appSecret).update(raw).digest(), Buffer.from(signature.slice(7), 'hex'));
    },
    normalizeInbound(envelope) {
      const events = [];
      if (envelope?.object !== 'whatsapp_business_account' || !Array.isArray(envelope.entry)) return events;
      for (const entry of envelope.entry) {
        if (String(entry?.id) !== wabaId || !Array.isArray(entry.changes)) continue;
        for (const change of entry.changes) {
          const value = change?.value;
          if (change?.field !== 'messages' || value?.messaging_product !== 'whatsapp' ||
            String(value?.metadata?.phone_number_id) !== phoneNumberId || !Array.isArray(value.messages)) continue;
          for (const message of value.messages) {
            if (typeof message?.id !== 'string' || !message.id.length || message.id.length > 512) continue;
            if (!/^\d{1,11}$/.test(String(message.timestamp)) || Number(message.timestamp) > 253402300799) continue;
            if (!['text', 'image', 'document', 'button', 'interactive'].includes(message.type)) continue;
            const userId = typeof message.from_user_id === 'string' && bsuidPattern.test(message.from_user_id) ? message.from_user_id : null;
            const phone = typeof message.from === 'string' && /^\d{7,15}$/.test(message.from) ? message.from : null;
            if (!userId && !phone) continue;
            const contact = Array.isArray(value.contacts) && value.contacts.find(c => userId ? c.user_id === userId : c.wa_id === phone);
            const isMedia = ['image', 'document', 'video', 'audio', 'sticker'].includes(message.type);
            const item = isMedia && plainObject(message[message.type]) ? message[message.type] : null;
            const supportedMedia = ['image', 'document'].includes(message.type) && item && typeof item.id === 'string' && idPattern.test(item.id) && mimeTypes.has(item.mime_type);
            const text = message.type === 'text' ? message.text?.body : isMedia ? item?.caption :
              message.type === 'button' ? message.button?.text : message.type === 'interactive' ?
                (message.interactive?.button_reply?.id ?? message.interactive?.list_reply?.id) : '';
            if (!isMedia && (typeof text !== 'string' || !text.trim())) continue;
            events.push({ provider: 'meta', eventId: phoneNumberId + ':' + message.id,
              contactId: userId ? 'bsuid:' + userId : phone, name: String(contact?.profile?.name || phone || userId).slice(0, 200),
              text: typeof text === 'string' ? text.slice(0, 20000) : '',
              timestamp: new Date(Number(message.timestamp) * 1000).toISOString(),
              mediaUnavailable: isMedia && !supportedMedia,
              mediaLocator: supportedMedia ? { id: item.id, mime: item.mime_type, name: cleanName(item.filename || (message.type === 'document' ? 'document.pdf' : 'photo')),
                ...(typeof item.sha256 === 'string' ? { sha256: item.sha256 } : {}) } : null });
          }
        }
      }
      return events;
    },
    async downloadMedia(locator) {
      requireConfig();
      if (!locator || !idPattern.test(locator.id) || !mimeTypes.has(locator.mime)) throw error('META_MEDIA_INVALID');
      const metadata = await jsonRequest(locator.id, { query: { phone_number_id: phoneNumberId } });
      if (String(metadata.id) !== locator.id || metadata.messaging_product !== 'whatsapp' ||
        !mimeTypes.has(metadata.mime_type) || metadata.mime_type !== locator.mime) throw error('META_MEDIA_INVALID');
      if (Number(metadata.file_size) > MAX_MEDIA) throw error('META_MEDIA_TOO_LARGE');
      let url;
      try { url = new URL(metadata.url); } catch { throw error('META_MEDIA_URL_BLOCKED'); }
      if (url.protocol !== 'https:' || url.hostname !== 'lookaside.fbsbx.com' || url.port ||
        !url.pathname.startsWith('/whatsapp_business/attachments/') || url.username || url.password || url.hash)
        throw error('META_MEDIA_URL_BLOCKED');
      let response;
      try { response = await fetchImpl(url, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(10000) }); }
      catch { throw error('META_UNAVAILABLE'); }
      if (!response.ok) throw error('META_MEDIA_INVALID');
      if (Number(response.headers.get('content-length')) > MAX_MEDIA) throw error('META_MEDIA_TOO_LARGE');
      const mime = String(response.headers.get('content-type') || '').split(';')[0].toLowerCase();
      if (mime !== metadata.mime_type) throw error('META_MEDIA_INVALID');
      const chunks = []; let size = 0;
      try {
        for await (const chunk of response.body) { size += chunk.length; if (size > MAX_MEDIA) throw error('META_MEDIA_TOO_LARGE'); chunks.push(chunk); }
      } catch (failure) { if (failure instanceof MetaProviderError) throw failure; throw error('META_UNAVAILABLE'); }
      const buffer = Buffer.concat(chunks); validateMedia(buffer, mime);
      for (const expected of [metadata.sha256, locator.sha256].filter(Boolean)) {
        if (typeof expected !== 'string') throw error('META_MEDIA_HASH_MISMATCH');
        const digest = createHash('sha256').update(buffer).digest();
        const hash = /^[a-f0-9]{64}$/i.test(expected) ? Buffer.from(expected, 'hex') : /^[A-Za-z0-9+/]{43}=$/.test(expected) ? Buffer.from(expected, 'base64') : Buffer.alloc(0);
        if (hash.length !== digest.length || !timingSafeEqual(hash, digest)) throw error('META_MEDIA_HASH_MISMATCH');
      }
      return { buffer, mime, name: cleanName(locator.name || (mime === 'application/pdf' ? 'document.pdf' : 'photo')) };
    },
    async sendText(reply = {}) {
      requireConfig(); requireCustomerWindow(reply.lastInboundAt);
      if (typeof reply.text !== 'string' || !reply.text.trim() || [...reply.text].length > 4096) throw error('META_TEXT_INVALID');
      return send({ ...dispatchContext(reply), type: 'text', text: { body: reply.text, preview_url: false } });
    },
    async sendMedia(reply = {}) {
      requireConfig(); requireCustomerWindow(reply.lastInboundAt); const context = dispatchContext(reply);
      if (!mimeTypes.has(reply.mime)) throw error('META_MEDIA_INVALID');
      validateMedia(reply.buffer, reply.mime);
      if (reply.caption !== undefined && (typeof reply.caption !== 'string' || [...reply.caption].length > 1024)) throw error('META_CAPTION_INVALID');
      const form = new FormData(); form.set('messaging_product', 'whatsapp'); form.set('type', reply.mime);
      form.set('file', new Blob([reply.buffer], { type: reply.mime }), cleanName(reply.name));
      const uploaded = await jsonRequest(phoneNumberId + '/media', { method: 'POST', body: form });
      if (typeof uploaded.id !== 'string' || !idPattern.test(uploaded.id)) throw error('META_RESPONSE_INVALID');
      const type = reply.mime === 'application/pdf' ? 'document' : 'image';
      return send({ ...context, type, [type]: { id: uploaded.id, ...(reply.caption ? { caption: reply.caption } : {}),
        ...(type === 'document' ? { filename: cleanName(reply.name || 'document.pdf') } : {}) } });
    },
    async sendTemplate(reply = {}) {
      requireConfig();
      if (reply.optInConfirmed !== true) throw error('META_TEMPLATE_OPT_IN_REQUIRED');
      const { name, language, components } = reply.template || {};
      if (typeof name !== 'string' || !/^[a-z0-9_]{1,512}$/.test(name) ||
        typeof language !== 'string' || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language) ||
        (components !== undefined && !Array.isArray(components))) throw error('META_TEMPLATE_INVALID');
      const templates = await pages(wabaId + '/message_templates', { fields: 'id,name,language,status', name, limit: 100 });
      if (!templates.some(t => t.name === name && t.language === language && t.status === 'APPROVED')) throw error('META_TEMPLATE_INVALID');
      // Deliberately explicit: the dispatcher never upgrades free text into a template.
      return send({ ...dispatchContext(reply), type: 'template', template: { name, language: { code: language },
        ...(components ? { components } : {}) } });
    },
    async subscribeWebhook({ confirm, webhookUrl: candidateWebhook = webhookUrl } = {}) {
      if (confirm !== true) throw error('META_SUBSCRIPTION_CONFIRMATION_REQUIRED');
      const callback = webhookURL(candidateWebhook); if (!callback) throw error('META_WEBHOOK_HTTPS_REQUIRED');
      const readiness = await validateConfiguration({ webhookUrl: callback });
      if (!readiness.identityVerified || !readiness.scopesVerified || !readiness.phoneReady) throw error('META_IDENTITY_NOT_READY');
      // Subscribe only this WABA. Global WhatsApp app webhook fields must be configured in Meta's App Dashboard.
      const result = await jsonRequest(wabaId + '/subscribed_apps', { method: 'POST', body: { override_callback_uri: callback, verify_token: verifyToken } });
      if (result.success !== true) throw error('META_RESPONSE_INVALID');
      return validateConfiguration({ webhookUrl: callback });
    }
  };
}
