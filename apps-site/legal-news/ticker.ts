/**
 * The running line at the top of Legal News (decisions.md 217): the newest headlines, moving from right to left
 * without end, like a TV channel's ticker. It lives outside the list, so changing a filter never restarts it; it is
 * filled again only when new headlines come (the page asks the Worker again every few minutes).
 *   - a tap on a headline opens it; a finger or the mouse on the line stops it while it rests there
 *   - a headline of the last hour carries a "নতুন" (new) mark
 *   - with "reduce motion" on (iPad Settings → Accessibility), the line does not move and is scrolled by hand
 */
export interface TickItem { id: string; t: string; href: string; src: string; d: string; /** the owner's own line: always first, marked 📌 */ pin?: boolean }

/** which headlines go on the line: the newest, of the last two days, at most `max`; a story's own sources are
 *  left out (the story is there); nothing older when there is nothing newer */
export function tickerItems<T extends { id: string; t: string; d: string; st?: string }>(list: T[], now = Date.now(), max = 20): T[] {
  const from = new Date(now - 48 * 3600e3).toISOString();
  const fresh = list.filter((x) => x.d >= from && !x.st && x.t).sort((a, b) => b.d.localeCompare(a.d));
  return fresh.slice(0, max);
}

/** pixels a second: slow enough to read a Bangla headline while it passes */
export const SPEED = 55;

export function mountTicker(host: HTMLElement, label: string, newLabel: string): { fill: (list: TickItem[], now?: number) => void } {
  const box = document.createElement('div');
  box.className = 'nw-ticker';
  box.dataset.testid = 'nw-ticker';
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', label);
  const tag = document.createElement('span');
  tag.className = 'nw-ticker-tag';
  tag.textContent = label;
  const view = document.createElement('div');
  view.className = 'nw-ticker-view';
  const track = document.createElement('div');
  track.className = 'nw-ticker-track';
  track.dataset.testid = 'nw-ticker-track';
  view.append(track);
  box.append(tag, view);
  host.before(box);
  box.hidden = true;
  let sig = '';

  const one = (x: TickItem, fresh: boolean, copy: boolean) => {
    const a = document.createElement(x.href ? 'a' : 'span');
    a.className = 'nw-tick' + (x.pin ? ' pin' : '');
    if (a instanceof HTMLAnchorElement) { a.href = x.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    if (!copy) a.dataset.testid = 'nw-tick'; else { a.tabIndex = -1; a.setAttribute('aria-hidden', 'true'); }
    if (x.pin) a.append(Object.assign(document.createElement('span'), { className: 'nw-tick-pin', textContent: '📌' }));
    else if (fresh) { const n = document.createElement('b'); n.className = 'nw-tick-new'; n.textContent = newLabel; a.append(n); }
    if (x.src) { const s = document.createElement('span'); s.className = 'nw-tick-src'; s.textContent = x.src; a.append(s); }
    a.append(document.createTextNode(' ' + x.t));
    return a;
  };

  /** the speed stays the same however long the line is: the time to pass one round is its width over SPEED */
  const pace = () => {
    const w = track.scrollWidth / 2;
    track.style.animationDuration = `${Math.max(20, Math.round(w / SPEED))}s`;
  };
  window.addEventListener('resize', () => requestAnimationFrame(pace));

  return {
    fill(list, now = Date.now()) {
      const s = list.map((x) => x.id + (x.pin ? ':' + x.t : '')).join('|');
      if (s === sig) return;
      sig = s;
      box.hidden = !list.length;
      if (!list.length) { track.replaceChildren(); return; }
      const hour = new Date(now - 3600e3).toISOString();
      // the headlines twice: when the first round has passed, the second stands exactly where the first began
      const round = (copy: boolean) => {
        const r = document.createElement('div');
        r.className = 'nw-ticker-round';
        for (const x of list) r.append(one(x, x.d >= hour, copy), Object.assign(document.createElement('span'), { className: 'nw-tick-sep', textContent: '◆' }));
        return r;
      };
      track.replaceChildren(round(false), round(true));
      // start again from the beginning with the new line
      track.style.animation = 'none';
      void track.offsetWidth;
      track.style.animation = '';
      requestAnimationFrame(pace);
    },
  };
}
