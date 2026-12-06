/**
 * The apps' day/night button (decisions.md 184): every `@media (prefers-color-scheme: dark) { … }` block in the
 * apps site's CSS becomes
 *   - the same block, for pages that follow the device: `:root:not([data-theme="light"]) …`
 *   - the same rules outside it, for the dark choice: `:root[data-theme="dark"] …`
 * so the dark colours are still written once, the way they always were, and follow the button (apps-site/law/theme.ts).
 */
const scope = (sel, root) => {
  const s = sel.trim();
  if (s === ':root' || s === 'html') return root;
  if (s.startsWith(':root')) return root + s.slice(5);
  if (/^html\b/.test(s)) return root + s.slice(4);
  return `${root} ${s}`;
};
export function themeCss() {
  return {
    postcssPlugin: 'pronotes-theme',
    AtRule: {
      media(at) {
        if (!/prefers-color-scheme:\s*dark/.test(at.params) || at.raws.pnTheme) return;
        at.raws.pnTheme = true;
        const forced = at.clone();
        at.walkRules((r) => { r.selectors = r.selectors.map((s) => scope(s, ':root:not([data-theme="light"])')); });
        forced.walkRules((r) => { r.selectors = r.selectors.map((s) => scope(s, ':root[data-theme="dark"]')); });
        at.after(forced.nodes.map((n) => n.clone()));
      },
    },
  };
}
themeCss.postcss = true;
