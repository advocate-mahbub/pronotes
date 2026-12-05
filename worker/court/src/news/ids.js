/** a short id from the link (two FNV-1a hashes): the same article always gets the same id */
export function idOf(u) {
  let a = 0x811c9dc5; let b = 0x01000193;
  for (let i = 0; i < u.length; i++) { const c = u.charCodeAt(i); a = Math.imul(a ^ c, 16777619) >>> 0; b = Math.imul(b ^ c, 2246822519) >>> 0; }
  return a.toString(36) + b.toString(36).slice(0, 4);
}
