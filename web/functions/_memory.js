const STOP = new Set([
  'the','and','for','that','with','this','from','you','your','are','was','were','have','has','had','will','would','can','could','should','about','into','what','when','where','which','كيف','ماذا','هذا','هذه','ذلك','تلك','على','في','من','إلى','عن','مع','هو','هي','كان','كانت','يكون','يكونوا','انا','أنا','انت','أنت','ان','أن','او','أو','ثم','كل','ده','دي','دا','اللي','عشان','بس','بعد','قبل','عند','لدي','لدى'
]);

function tokens(value) {
  return String(value == null ? '' : value)
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/[ىي]/g, 'ي')
    .match(/[\p{L}\p{N}]{2,}/gu) || [];
}

export function rankMemories(memory, query, limit = 24, now = Date.now()) {
  if (!Array.isArray(memory) || !Number.isInteger(limit) || limit < 1) return [];
  const q = new Set(tokens(query).filter(t => !STOP.has(t)));
  const seen = new Set();
  const ranked = [];
  for (let i = 0; i < memory.length && i < 120; i++) {
    const item = memory[i];
    if (!item || typeof item !== 'object' || typeof item.text !== 'string') continue;
    const text = item.text.trim().slice(0, 300);
    if (!text) continue;
    const type = ['episodic','semantic','procedural','working'].includes(item.type) ? item.type : 'episodic';
    const dedupe = text.toLocaleLowerCase();
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    const words = tokens(text);
    let overlap = 0;
    for (const word of new Set(words)) if (q.has(word)) overlap += 1;
    const coverage = q.size ? overlap / Math.min(q.size, 8) : 0;
    const ts = Number(item.ts);
    const ageDays = Number.isFinite(ts) && ts > 0 ? Math.max(0, (now - ts) / 86400000) : 365;
    const recency = Math.max(0, 1 - Math.min(ageDays, 90) / 90);
    const typeWeight = type === 'semantic' ? 0.16 : type === 'procedural' ? 0.13 : type === 'episodic' ? 0.08 : 0;
    const score = overlap ? coverage * 0.72 + recency * 0.12 + typeWeight : recency * 0.12 + typeWeight;
    ranked.push({ item: { type, text }, score, index: i, overlap });
  }
  ranked.sort((a, b) => b.score - a.score || b.overlap - a.overlap || a.index - b.index);
  return ranked.slice(0, limit).map(x => x.item);
}
