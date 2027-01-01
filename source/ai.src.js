// 웹앱의 솔이를 Claude API에 연결한다. 키는 이 휴대폰에만 있고 api.anthropic.com으로만 간다.
import Anthropic from '@anthropic-ai/sdk';
const S = { type: 'string' }, obj = p => ({ type: 'object', properties: p, required: Object.keys(p), additionalProperties: false });
const SCHEMA = {
  chat: obj({ say: S, logs: { type: 'array', items: obj({ day: { type: 'integer' }, kind: { type: 'string', enum: ['아침', '점심', '저녁', '간식'] }, text: S, kcal: { type: 'number' }, protein: { type: 'number' }, replace: { type: 'integer' } }) }, body: { type: 'array', items: obj({ day: { type: 'integer' }, type: { type: 'string', enum: ['체중', '운동', '약', '잠', '화장실', '식욕', '스트레스', '생리', '약속'] }, value: { type: 'number' }, text: S }) } }),
};
const client = key => new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 45000 });
const code = e => {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'bad_key';
  if (e instanceof Anthropic.RateLimitError) return 'rate_limited';
  if (e instanceof Anthropic.APIConnectionTimeoutError) return 'slow';
  if (e instanceof Anthropic.APIConnectionError) return navigator.onLine === false ? 'offline' : 'cut';
  if (e instanceof Anthropic.APIError && /credit balance|billing/i.test(e.message)) return 'no_credit';
  return 'failed';
};
const b64 = b => new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(b); });
window.agitAI = {
  // 모델 정보만 읽어 키를 확인한다. 토큰을 쓰지 않아 요금이 없다.
  async check(key, model) { try { await client(key).models.retrieve(model); } catch (e) { throw { code: code(e) }; } },
  async json(key, model, prompt, { images = [], kind = 'chat' } = {}) {
    try {
      const content = [];
      for (const b of images) content.push({ type: 'image', source: { type: 'base64', media_type: b.type, data: await b64(b) } });
      content.push({ type: 'text', text: prompt });
      const req = { model, max_tokens: 4000, messages: [{ role: 'user', content }], output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA[kind] } } };
      const c = client(key);
      const r = model.includes('opus') ? await c.beta.messages.create({ ...req, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }) : await c.messages.create(req);
      if (r.stop_reason !== 'end_turn') throw { code: 'failed' };
      return JSON.parse(r.content.filter(x => x.type === 'text').map(x => x.text).join(''));
    } catch (e) { throw { code: e?.code && !(e instanceof Error) ? e.code : code(e) }; }
  },
};
