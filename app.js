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
const sample = {
  limits: async () => ({ images: { maxCount: 1 } }),
  async json(prompt, opt) { const c = conf(); if (!c) throw { code: 'bad_key' }; return (await load()).json(c.key, c.model, prompt, opt); },
};
window.agit.ai = {
  model: () => conf()?.model || '',
  async connect(key, model) { await (await load()).check(key, model); localStorage.setItem(AK, JSON.stringify({ key, model })); },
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
