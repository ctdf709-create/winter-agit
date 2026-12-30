"""겨울 아지트 아티팩트(index.html)를 아이폰 홈 화면용 웹앱 폴더로 만든다."""
import re, hashlib, pathlib, subprocess, os
here = pathlib.Path(__file__).parent
out = here.parent / 'winter-agit-app'
s = (here / 'index.html').read_text()

def once(a, b):
    global s
    assert s.count(a) == 1, (s.count(a), a)
    s = s.replace(a, b)

# SDK는 `npm i @anthropic-ai/sdk esbuild` 한 폴더를 AGIT_SDK로 알려준다.
sdk = os.environ['AGIT_SDK']
subprocess.run([sdk + '/node_modules/.bin/esbuild', str(here / 'ai.src.js'), '--bundle', '--minify', '--format=iife', '--platform=browser', '--target=safari16', '--legal-comments=eof', '--log-level=warning', '--outfile=' + str(out / 'ai.js')], check=True, env={**os.environ, 'NODE_PATH': sdk + '/node_modules'})

s = re.sub(r'<meta name="claude:search"[^>]*>\n', '', s)
once('<link href="https://cdn.jsdelivr.net/npm/galmuri@2.40.3/dist/galmuri.css" rel="stylesheet">', '''<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' data: blob: https://api.anthropic.com https://generativelanguage.googleapis.com; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="robots" content="noindex">
<meta name="description" content="솔이와 이야기하고 노는 겨울 습관 게임">
<meta name="theme-color" content="#2b4a6f">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="겨울 아지트"><meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icons/180.png"><link rel="icon" href="icons/192.png">''')
once('<style>\n', '''<style>
@font-face{font-family:Galmuri11;font-weight:400;font-display:swap;src:url(fonts/Galmuri11.woff2) format("woff2")}
@font-face{font-family:Galmuri11;font-weight:700;font-display:swap;src:url(fonts/Galmuri11-Bold.woff2) format("woff2")}
#install{position:fixed;inset:0;z-index:9;overflow:auto;background:var(--bg);padding:24px 20px;display:grid;place-items:center}
#install div{background:var(--paper);padding:26px 24px;max-width:420px;box-shadow:inset 0 0 0 4px var(--wood),inset 0 0 0 6px #a85a22,-4px 0 var(--edge),4px 0 var(--edge),0 -4px var(--edge),0 4px var(--edge)}
#install img{display:block;width:96px;height:96px;margin:0 auto 14px;image-rendering:pixelated}#install ol{padding-left:24px}#install li{margin:8px 0}
''')
once('<script>\n{\n', '<script src="app.js"></script>\n<script>\n{\n')
(out / 'index.html').write_text(s)

(out / 'app.js').write_text('''// 웹앱에서만 쓰는 부분: 사진을 휴대폰 안(IndexedDB)에 저장하고, 설치 안내와 오프라인을 맡는다.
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
// 사파리는 시간 초과를 다른 오류로 알려주므로 직접 시간을 재서 구분한다.
const gem = async (key, path, body, ms = 25000, ac = new AbortController) => {
  let r, t, late = false;
  const timer = setTimeout(() => { late = true; ac.abort(); }, ms);
  try {
    r = await fetch(G + path, { method: body ? 'POST' : 'GET', headers: { 'x-goog-api-key': key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: ac.signal });
    t = await r.text();
  } catch { throw { code: late ? 'slow' : navigator.onLine === false ? 'offline' : 'cut' }; }
  finally { clearTimeout(timer); }
  if (r.ok) try { return JSON.parse(t); } catch { throw { code: 'cut' }; }
  throw { status: r.status, code: /API_KEY|PERMISSION_DENIED|UNAUTHENTICATED/.test(t) ? 'bad_key' : r.status === 429 ? 'free_limit' : r.status === 404 || r.status >= 500 ? 'busy' : /location is not supported/i.test(t) ? 'region' : 'failed' };
};
const shown = () => document.hidden ? new Promise(ok => document.addEventListener('visibilitychange', function f() { if (!document.hidden) { document.removeEventListener('visibilitychange', f); ok(); } })) : null;
const str = { type: 'string' };
const gemini = {
  // 똑똑한 것 둘을 먼저, 한도가 차면 가벼운 것 둘을 쓴다. 목록 읽기는 답변 한도를 쓰지 않는다.
  async check(key) {
    const o = await gem(key, 'models?pageSize=1000');
    const a = (o.models || []).filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name.replace('models/', '').match(/^gemini-(\\d+(?:\\.\\d+)?)-flash(-lite)?$/)).filter(Boolean);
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
    // 오래 생각하지 않게 해서 답을 빨리 받는다. 이 설정을 모르는 모델이면 빼고 다시 묻는다.
    const ask = async (m, ac) => {
      const v = +m.match(/^gemini-(\\d+(?:\\.\\d+)?)/)?.[1] || 0, think = v >= 3 ? { thinkingLevel: 'low' } : v >= 2.5 ? { thinkingBudget: 512 } : null;
      const go = tc => gem(c.key, 'models/' + m + ':generateContent', tc ? { ...body, generationConfig: { ...body.generationConfig, thinkingConfig: tc } } : body, 40000, ac);
      const r = await go(think).catch(e => { if (think && e.status === 400 && e.code === 'failed') return go(null); throw e; }), d = r.candidates?.[0];
      if (d?.finishReason !== 'STOP') throw { code: !d || d.finishReason === 'SAFETY' || d.finishReason === 'PROHIBITED_CONTENT' ? 'blocked' : 'failed' };
      return JSON.parse(d.content.parts.filter(p => p.text && !p.thought).map(p => p.text).join(''));
    };
    // 12초 안에 답이 없으면 다음 모델에게도 묻고, 먼저 온 답을 쓴다.
    return new Promise((ok, no) => {
      const acs = [], end = f => { fin = true; clearTimeout(timer); acs.forEach(a => a.abort()); f(); };
      let i = 0, live = 0, fin = false, timer;
      const next = async () => {
        clearTimeout(timer);
        if (fin || i >= c.models.length) return;
        const m = c.models[i++], ac = new AbortController;
        acs.push(ac); live++;
        await shown();
        if (fin) return;
        if (i < c.models.length) timer = setTimeout(next, 12000);
        ask(m, ac).then(r => { if (!fin) end(() => { window.agit.ai.last = m; ok(r); }); }, e => {
          live--;
          if (fin) return;
          const err = e?.code ? e : { code: 'failed' };
          if (['bad_key', 'blocked', 'offline', 'region'].includes(err.code) || (!live && i >= c.models.length)) end(() => no(err));
          else if (i < c.models.length) { clearTimeout(timer); timer = setTimeout(next, err.code === 'cut' ? 800 : 0); }
        });
      };
      next();
    });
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
''')
(out / 'manifest.webmanifest').write_text('''{
  "name": "겨울 아지트", "short_name": "겨울 아지트", "lang": "ko", "description": "솔이와 이야기하고 노는 겨울 습관 게임",
  "id": "./", "start_url": "./", "scope": "./", "display": "standalone", "background_color": "#2b4a6f", "theme_color": "#2b4a6f",
  "icons": [
    {"src": "icons/192.png", "sizes": "192x192", "type": "image/png"},
    {"src": "icons/512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"},
    {"src": "icons/512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}
  ]
}
''')
files = ['index.html', 'app.js', 'ai.js', 'manifest.webmanifest', 'fonts/Galmuri11.woff2', 'fonts/Galmuri11-Bold.woff2', 'icons/180.png', 'icons/192.png', 'icons/512.png']
ver = hashlib.sha256(b''.join((out / f).read_bytes() for f in files if (out / f).exists())).hexdigest()[:12]
(out / 'sw.js').write_text(f'''// 앱 파일을 통째로 보관해 인터넷 없이도 연다. 새 버전은 다음에 열 때 적용된다.
const NAME = 'agit-{ver}', FILES = ['./', {', '.join(repr(f) for f in files[1:])}];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, {{ cache: 'reload' }})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('agit-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {{
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request.mode === 'navigate' ? './' : e.request, {{ ignoreSearch: true }})).then(r => r || fetch(e.request)));
}});
''')
print('built', ver)
