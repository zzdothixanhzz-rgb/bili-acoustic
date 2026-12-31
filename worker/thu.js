// CHỈ ĐỂ THỬ trên bản xem trước: ba bài mẫu trong public/thu, không đụng CSDL và kho R2 thật. Gỡ trước khi gộp.
const ROWS = [
  { id: 1, title: "Bài mẫu 1", kind: "audio", name: "bai-mau-1.mp3", mime: "audio/mpeg", size: 240789, r2_key: "/thu/1.mp3", pos: 1, created_at: 1798700000000 },
  { id: 2, title: "Bài mẫu 2", kind: "audio", name: "bai-mau-2.mp3", mime: "audio/mpeg", size: 192828, r2_key: "/thu/2.mp3", pos: 2, created_at: 1798700000000 },
  { id: 3, title: "Video mẫu", kind: "video", name: "video-mau.mp4", mime: "video/mp4", size: 1061461, r2_key: "/thu/3.mp4", pos: 3, created_at: 1798700000000 },
];
export const thuEnv = (env, url) => ({
  DB: { batch: async () => [], prepare: () => ({ all: async () => ({ results: ROWS }), bind: id => ({ first: async () => ROWS.find(r => r.id === id) || null }) }) },
  FILES: { async get(key, o) {
    const buf = await (await env.ASSETS.fetch(new URL(key, url))).arrayBuffer();
    const r = o && o.range;
    return { body: r ? buf.slice(r.offset, r.offset + r.length) : buf };
  } },
});
