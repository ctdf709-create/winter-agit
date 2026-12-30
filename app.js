// 웹앱에서만 쓰는 부분: 사진을 휴대폰 안(IndexedDB)에 저장하고, 설치 안내와 오프라인을 맡는다.
{
const open = new Promise((ok, no) => {
  const q = indexedDB.open('winter-agit', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('photos');
  q.onsuccess = () => ok(q.result);
  q.onerror = () => no(q.error);
});
open.catch(() => {});
const run = async (mode, f) => {
  const db = await open;
  return new Promise((ok, no) => {
    const t = db.transaction('photos', mode), r = f(t.objectStore('photos'));
    t.oncomplete = () => ok(r.result);
    t.onerror = t.onabort = () => no({ code: t.error?.name === 'QuotaExceededError' ? 'quota_or_state' : 'store_unavailable' });
  });
};
const urls = new Map, BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
// 사파리에서 안전하도록 Blob 대신 바이트로 저장한다.
const photos = {
  async upload(b) {
    const id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    const buf = await b.arrayBuffer();
    await run('readwrite', s => s.put({ buf, type: b.type }, id));
    urls.set(id, URL.createObjectURL(b));
    return { id };
  },
  async delete(id) {
    await run('readwrite', s => s.delete(id));
    if (urls.get(id)) URL.revokeObjectURL(urls.get(id));
    urls.delete(id);
    return { deleted: true };
  },
};
window.agit = {
  photo(id) {
    if (urls.has(id)) return urls.get(id) || BLANK;
    urls.set(id, '');
    run('readonly', s => s.get(id)).then(o => {
      if (!o) return;
      const u = URL.createObjectURL(new Blob([o.buf], { type: o.type }));
      urls.set(id, u);
      document.querySelectorAll('[data-big]').forEach(b => { const i = b.querySelector('img'); if (b.dataset.photo === id) i.src = u; });
    }).catch(() => urls.delete(id));
    return BLANK;
  },
};
// 진짜 AI 연결. 키를 넣기 전에는 아무것도 보내지 않는다.
const AK = 'winter-agit-ai';
const conf = () => { try { const o = JSON.parse(localStorage.getItem(AK)); return o?.key && o?.model ? o : null; } catch { return null; } };
let lib;
const load = () => lib ??= new Promise((ok, no) => {
  const s = document.createElement('script');
  s.src = 'ai.js'; s.onload = () => ok(window.agitAI); s.onerror = () => { lib = null; no({ code: 'offline' }); };
  document.head.append(s);
});
// 무료 솔이: 구글 Gemini API. 결제를 연결하지 않은 키는 한도를 넘으면 멈출 뿐 요금이 없다.
const G = 'https://generativelanguage.googleapis.com/v1beta/';
const gem = async (key, path, body) => {
  let r;
  try { r = await fetch(G + path, { method: body ? 'POST' : 'GET', headers: { 'x-goog-api-key': key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(45000) }); }
  catch (e) { throw { code: e?.name === 'TimeoutError' ? 'busy' : 'offline' }; }
  if (r.ok) return r.json();
  const t = await r.text();
  throw { code: /API_KEY|PERMISSION_DENIED|UNAUTHENTICATED/.test(t) ? 'bad_key' : r.status === 429 ? 'free_limit' : r.status === 404 || r.status >= 500 ? 'busy' : /location is not supported/i.test(t) ? 'region' : 'failed' };
};
const str = { type: 'string' };
const gemini = {
  // 똑똑한 것 둘을 먼저, 한도가 차면 가벼운 것 둘을 쓴다. 목록 읽기는 답변 한도를 쓰지 않는다.
  async check(key) {
    const o = await gem(key, 'models?pageSize=1000');
    const a = (o.models || []).filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name.replace('models/', '').match(/^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$/)).filter(Boolean);
    a.sort((x, y) => y[1] - x[1]);
    const top = lite => a.filter(m => !!m[2] === lite).slice(0, 2).map(m => m[0]), all = [...top(false), ...top(true)];
    return all.length ? all : ['gemini-flash-latest', 'gemini-flash-lite-latest'];
  },
  async json(c, prompt, { images = [] } = {}) {
    const parts = [];
    for (const b of images) parts.push({ inlineData: { mimeType: b.type, data: await new Promise((ok, no) => { const r = new FileReader; r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(b); }) } });
    parts.push({ text: prompt });
    const log = { day: { type: 'integer' }, kind: { type: 'string', enum: ['아침', '점심', '저녁', '간식'] }, text: str, kcal: { type: 'number' }, protein: { type: 'number' }, replace: { type: 'integer' } };
    const bd = { day: { type: 'integer' }, type: { type: 'string', enum: ['체중', '운동', '약', '식욕', '스트레스', '생리', '약속'] }, value: { type: 'number' }, text: str }, arr = p => ({ type: 'array', items: { type: 'object', properties: p, required: Object.keys(p) } });
    const properties = { say: str, logs: arr(log), body: arr(bd) };
    const body = { contents: [{ role: 'user', parts }], generationConfig: { maxOutputTokens: 8192, responseMimeType: 'application/json', responseJsonSchema: { type: 'object', properties, required: Object.keys(properties) } } };
    // 예전에 연결한 휴대폰은 모델 목록을 한 번 새로 고른다.
    if (c.v !== 2) try { c = { ...c, models: await gemini.check(c.key), v: 2 }; if (conf()?.key === c.key) localStorage.setItem(AK, JSON.stringify(c)); } catch (e) { if (e?.code === 'bad_key') throw e; }
    let err;
    for (const m of c.models) try {
      const r = await gem(c.key, 'models/' + m + ':generateContent', body), d = r.candidates?.[0];
      if (d?.finishReason !== 'STOP') throw { code: !d || d.finishReason === 'SAFETY' || d.finishReason === 'PROHIBITED_CONTENT' ? 'blocked' : 'failed' };
      const out = JSON.parse(d.content.parts.filter(p => p.text && !p.thought).map(p => p.text).join(''));
      window.agit.ai.last = m;
      return out;
    } catch (e) { err = e?.code ? e : { code: 'failed' }; if (['bad_key', 'blocked', 'offline', 'region'].includes(err.code)) break; }
    throw err;
  },
};
const sample = {
  limits: async () => ({ images: { maxCount: 1 } }),
  async json(prompt, opt) { const c = conf(); if (!c) throw { code: 'bad_key' }; return c.model === 'gemini' ? gemini.json(c, prompt, opt) : (await load()).json(c.key, c.model, prompt, opt).then(r => { window.agit.ai.last = c.model; return r; }); },
};
window.agit.ai = {
  model: () => conf()?.model || '',
  async connect(key, model) {
    const models = model === 'gemini' ? await gemini.check(key) : await (await load()).check(key, model);
    localStorage.setItem(AK, JSON.stringify({ key, model, models, v: 2 }));
  },
  off() { localStorage.removeItem(AK); },
};
window.claude = { use: async n => n === 'assets' ? await open.then(() => photos, () => null) : n === 'sample' && conf() ? sample : null };

const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
if (installed) navigator.storage?.persist?.().catch(() => {});
if (ios && !installed) {
  const el = document.createElement('section');
  el.id = 'install';
  el.innerHTML = `<div><img src="icons/192.png" alt=""><h1>홈 화면에 추가해요</h1><ol><li>사파리에서 <b>공유</b> 버튼을 눌러요. 안 보이면 점 세 개 메뉴 안에 있어요.</li><li><b>홈 화면에 추가</b>를 눌러요.</li><li>홈 화면에 생긴 아이콘으로 열어요.</li></ol><p class="dim">여기 사파리에서 남긴 기록은 홈 화면 앱으로 넘어가지 않아요. 꼭 아이콘으로 열어서 시작하세요.</p></div>`;
  document.querySelector('main').hidden = true;
  document.body.append(el);
  window.agit.wait = true;
}
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
