import { h, icon, toast, sheet, confirmSheet, gestures, clock, draw, toBlob } from './ui.js';
import { capture } from './camera.js';
import { analyse, checkAccusation, emptyMarks } from './rules.js';
import { planSVG, marksSVG, viewBox, toCell, defs } from './board.js';
import { putCase, settings, saveSettings } from './store.js';

const nameOf = (p) => p.name || (p.victim ? 'Victim' : 'Suspect ' + p.letter);

export function play(root, c, exit) {
  const { N, plan, people } = c;
  let tool = 'place', selected = null, info = null, drag = null;
  const urls = [];
  const url = (blob) => { const u = URL.createObjectURL(blob); urls.push(u); return u; };
  let clueUrls = c.clues.map(url);

  // ----- saving -----
  let saveTimer = 0;
  const flush = () => {
    clearTimeout(saveTimer);
    saveTimer = 0;
    c.updated = Date.now();
    c.elapsed = time();
    if (since) since = Date.now();
    return putCase(c).catch(() => toast('Could not save. This browser may be out of space.'));
  };
  const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(flush, 250); };

  // ----- clock: runs only while the case is on screen -----
  let since = document.hidden ? 0 : Date.now();
  const time = () => c.elapsed + (since && !c.solved ? (Date.now() - since) / 1000 : 0);
  const pulse = setInterval(() => { if (since && !c.solved) flush(); }, 15000);
  const pause = () => { c.elapsed = time(); since = 0; };
  let lock = null;
  const awake = () => navigator.wakeLock?.request('screen').then((l) => { if (stopped) l.release(); else lock = l; }).catch(() => {});
  const onVis = () => { if (document.hidden) { pause(); flush(); } else { since = Date.now(); awake(); } };
  document.addEventListener('visibilitychange', onVis);
  const timerEl = h('span', { class: 'timer' });
  const tick = setInterval(() => { timerEl.textContent = settings.timer ? clock(time()) : ''; }, 500);
  let stopped = false;
  awake();

  // ----- changing marks -----
  const commit = (fn) => {
    const before = JSON.stringify(c.marks);
    fn(c.marks);
    if (JSON.stringify(c.marks) === before) return;
    c.undo.push(before);
    if (c.undo.length > 300) c.undo.shift();
    c.redo = [];
    render();
    save();
  };
  const step = (from, to) => {
    if (!c[from].length) return;
    c[to].push(JSON.stringify(c.marks));
    c.marks = JSON.parse(c[from].pop());
    render();
    save();
  };
  const person = (id) => people.find((p) => p.id === id);
  const usable = (i) => !plan.out[i] && !plan.blocked[i];

  const cellAt = (fx, fy) => {
    const [x, y] = toCell(N, fx, fy), col = Math.floor(x), r = Math.floor(y);
    return col < 0 || r < 0 || col >= N || r >= N ? -1 : r * N + col;
  };
  const tap = (fx, fy) => {
    const i = cellAt(fx, fy);
    if (i < 0 || plan.out[i]) return;
    const here = people.find((p) => c.marks.placed[p.id] === i);
    if (c.solved) { if (here) select(here.id); return; }
    if (tool === 'cross') { if (!here && usable(i)) commit((m) => { if (m.x[i]) delete m.x[i]; else m.x[i] = 1; }); return; }
    if (!selected) {
      if (here) return select(here.id);
      return toast('Pick someone below first.');
    }
    if (!usable(i)) return toast('Nobody can stand there.');
    navigator.vibrate?.(8);
    if (tool === 'maybe') {
      if (here) return;
      return commit((m) => {
        const l = m.notes[i] || [];
        const next = l.includes(selected) ? l.filter((x) => x !== selected) : [...l, selected];
        if (next.length) m.notes[i] = next; else delete m.notes[i];
      });
    }
    commit((m) => {
      if (m.placed[selected] === i) { delete m.placed[selected]; return; }
      if (here) delete m.placed[here.id];
      m.placed[selected] = i;
      delete m.x[i];
    });
  };
  const long = (fx, fy) => {
    if (tool === 'cross') return false; // may still become a drag
    const i = cellAt(fx, fy);
    if (i < 0 || !usable(i) || c.solved || people.some((p) => c.marks.placed[p.id] === i)) return;
    navigator.vibrate?.(20);
    commit((m) => { if (m.x[i]) delete m.x[i]; else m.x[i] = 1; });
  };
  const paint = (fx, fy, first) => {
    if (first) {
      if (tool !== 'cross' || c.solved) return false;
      const i = cellAt(fx, fy);
      drag = { before: JSON.stringify(c.marks), on: i < 0 || !c.marks.x[i] };
    }
    const i = cellAt(fx, fy);
    if (i >= 0 && usable(i) && !people.some((p) => c.marks.placed[p.id] === i) && !!c.marks.x[i] !== drag.on) {
      if (drag.on) c.marks.x[i] = 1; else delete c.marks.x[i];
      render();
    }
    return true;
  };
  const paintEnd = () => {
    if (drag && drag.before !== JSON.stringify(c.marks)) { c.undo.push(drag.before); c.redo = []; render(); save(); }
    drag = null;
  };

  // ----- layout -----
  const picture = h('img', { alt: 'Crime scene', src: url(c.board), draggable: 'false' });
  const planLayer = h('div', { class: 'over plan-layer' });
  planLayer.innerHTML = `<svg viewBox="${viewBox(N)}">${defs}${planSVG(plan)}</svg>`;
  const markLayer = h('div', { class: 'over' });
  const inner = h('div', { class: 'board-inner' }, picture, planLayer, markLayer);
  const frame = h('div', { class: 'board-frame', role: 'application', 'aria-label': 'Crime scene board' }, inner);
  const g = gestures(frame, inner, { onTap: tap, onLong: long, onPaint: paint, onPaintEnd: paintEnd });
  const banner = h('div', { class: 'banner', hidden: true });
  const tools = h('div', { class: 'tools' });
  const tray = h('div', { class: 'tray', role: 'listbox', 'aria-label': 'People' });
  const clue = h('div', { class: 'clue' });
  const title = h('h1', {});
  const undoB = h('button', { class: 'ib', 'aria-label': 'Undo', onclick: () => step('undo', 'redo') }, icon('undo'));
  const redoB = h('button', { class: 'ib', 'aria-label': 'Redo', onclick: () => step('redo', 'undo') }, icon('redo'));
  root.replaceChildren(h('main', { class: 'play' },
    h('header', { class: 'bar' },
      h('button', { class: 'ib', 'aria-label': 'All cases', onclick: leave }, icon('back')),
      h('div', { class: 'heading' }, title, timerEl),
      undoB, redoB,
      h('button', { class: 'ib', 'aria-label': 'Change view', onclick: cycleView }, icon('eye')),
      h('button', { class: 'ib', 'aria-label': 'Menu', onclick: menu }, icon('more'))),
    frame, tools, tray, banner, clue));

  const VIEWS = { scene: 'Scene', faded: 'Faded scene', plan: 'Plan' };
  function applyView() { frame.dataset.view = settings.view; }
  function cycleView() {
    const k = Object.keys(VIEWS);
    settings.view = k[(k.indexOf(settings.view) + 1) % k.length];
    saveSettings();
    applyView();
    toast(VIEWS[settings.view]);
  }

  function select(id) {
    selected = selected === id ? null : id;
    if (selected && tool === 'cross') tool = 'place';
    render();
    if (selected) tray.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }

  function badge(p) {
    return p.avatar
      ? h('span', { class: 'face', style: `--c:${p.color}` }, h('img', { src: p.avatar, alt: '' }), h('b', {}, p.letter))
      : h('span', { class: 'face plain', style: `--c:${p.color}` }, h('b', {}, p.letter));
  }

  let seen = null;
  function render() {
    info = analyse(plan, c.marks);
    const before = c.trial ? JSON.parse(c.trial) : null;
    markLayer.innerHTML = `<svg viewBox="${viewBox(N)}">${marksSVG(plan, c.marks, info, { people, selected, dim: settings.dim && !c.solved, nudge: settings.nudge && !c.solved, before })}</svg>`;
    // Pop only what is new, not the whole board on every redraw.
    const now = JSON.stringify(c.marks.placed);
    if (seen !== null && seen !== now && selected && c.marks.placed[selected] !== undefined && JSON.parse(seen)[selected] !== c.marks.placed[selected]) {
      const order = people.filter((p) => c.marks.placed[p.id] !== undefined).findIndex((p) => p.id === selected);
      markLayer.querySelectorAll('svg > g')[order]?.classList.add('pop');
    }
    seen = now;
    title.textContent = c.title || 'Untitled case';
    undoB.disabled = !c.undo.length || !!c.solved;
    redoB.disabled = !c.redo.length || !!c.solved;

    tools.replaceChildren(...[['place', 'Place', 'pin'], ['maybe', 'Maybe', 'pencil'], ['cross', 'Nobody', 'cross']].map(([k, l, i]) =>
      h('button', { class: k === tool ? 'on' : '', 'aria-pressed': String(k === tool), disabled: !!c.solved, onclick: () => { tool = k; render(); } }, icon(i), l)),
      h('button', { class: c.trial ? 'trial on' : 'trial', 'aria-pressed': String(!!c.trial), disabled: !!c.solved, onclick: startTrial }, icon('fork'), 'What if'));

    const scroll = tray.scrollLeft;
    tray.replaceChildren(...people.map((p) => {
      const at = c.marks.placed[p.id] !== undefined;
      return h('button', { class: 'chip' + (p.id === selected ? ' on' : '') + (at ? ' placed' : ''), role: 'option', 'aria-selected': String(p.id === selected), 'aria-label': nameOf(p) + (at ? ', placed' : ''), onclick: () => select(p.id) },
        badge(p), h('small', {}, p.name || (p.victim ? 'Victim' : '\u00a0')), at && h('i', {}, icon('check')));
    }));
    tray.scrollLeft = scroll;
    renderBanner();
    renderClue();
  }

  function renderBanner() {
    const count = Object.keys(c.marks.placed).length;
    let kids = null, kind = '';
    if (c.solved) { kids = [h('span', {}, `Case closed: ${nameOf(person(c.solved.by))}`), h('button', { onclick: reopen }, 'Reopen')]; kind = 'good'; }
    else if (c.trial) { kids = [h('span', {}, 'Trying a theory'), h('button', { onclick: () => endTrial(false) }, 'Discard'), h('button', { onclick: () => endTrial(true) }, 'Keep')]; kind = 'guess'; }
    else if (count === N && !info.clash.size) { kids = [h('span', {}, 'Everyone is placed'), h('button', { onclick: accuse }, 'Name the murderer')]; kind = 'good'; }
    else if (info.clash.size) { kids = [h('span', {}, 'Two people share a row or column')]; kind = 'bad'; }
    else if (info.dead.length) { kids = [h('span', {}, 'A row or column has no squares left')]; kind = 'bad'; }
    banner.hidden = !kids;
    banner.className = 'banner ' + kind;
    banner.replaceChildren(...(kids || []));
  }

  function startTrial() {
    if (c.trial) return endTrial(true);
    c.trial = JSON.stringify(c.marks);
    render();
    save();
    toast('New marks are now a theory you can keep or discard.');
  }
  function endTrial(keep) {
    if (!keep) { const old = JSON.parse(c.trial); commit((m) => { for (const k of Object.keys(m)) m[k] = old[k]; }); }
    c.trial = null;
    render();
    save();
  }

  // ----- clue strip: jumps to the selected person's card on the photo -----
  function renderClue() {
    clue.replaceChildren();
    clue.onclick = null;
    if (!c.clues.length) {
      clue.append(h('div', { class: 'clue-empty' },
        h('p', {}, 'Scan the suspects page too and the clues stay next to the board.'),
        h('button', { class: 'btn', onclick: addClues }, icon('camera'), 'Scan suspects')));
      return;
    }
    const p = selected && person(selected);
    if (p?.spot && clueUrls[p.spot.page]) {
      const img = h('img', { src: clueUrls[p.spot.page], alt: `Clue for ${nameOf(p)}` });
      const box = h('button', { class: 'clue-crop', 'aria-label': `Open the page at ${nameOf(p)}`, onclick: () => showClues(p) }, img);
      clue.append(box);
      const place = () => {
        // The face is already in the tray; show the name and clue printed below it.
        const w = box.clientWidth / 0.55, ht = (w * img.naturalHeight) / img.naturalWidth;
        img.style.width = w + 'px';
        const x = Math.min(0, Math.max(box.clientWidth - w, box.clientWidth / 2 - p.spot.x * w));
        const y = Math.min(0, Math.max(box.clientHeight - ht, -p.spot.y * ht - 0.085 * w));
        img.style.transform = `translate(${x}px,${y}px)`;
      };
      if (img.complete) place(); else img.onload = place;
      return;
    }
    const untagged = people.some((q) => !q.spot);
    clue.append(h('div', { class: 'clue-empty' },
      h('p', {}, p ? `${nameOf(p)} is not linked to the page yet.` : 'Pick someone to see their clue here.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => showClues() }, 'Open clues'),
        untagged && h('button', { class: 'btn', onclick: () => showClues(null, true) }, 'Link faces'))));
  }

  async function addClues() {
    const shot = await capture({ title: 'Scan the suspects page', hint: 'Fill the view with the suspects and their clues' });
    if (!shot) return;
    try {
      const canvas = draw(shot, 2400);
      c.clues.push(await toBlob(canvas, 0.82));
    } catch (e) { return toast(e.message); }
    clueUrls = c.clues.map(url);
    save();
    render();
    showClues(null, true, c.clues.length - 1);
  }

  function showClues(focus, tagging = false, page = 0) {
    if (focus) page = focus.spot.page;
    const queue = tagging ? people.filter((p) => !p.spot) : [];
    const prompt = h('p', { class: 'tag-prompt', role: 'status' });
    const img = h('img', { alt: 'Suspects and clues', draggable: 'false' });
    const pins = h('div', { class: 'pins' });
    const inn = h('div', { class: 'page-inner' }, img, pins);
    const view = h('div', { class: 'page-view' }, inn);
    const pager = h('div', { class: 'row' });
    const drawPins = () => pins.replaceChildren(...people.filter((p) => p.spot?.page === page).map((p) =>
      h('span', { style: `left:${p.spot.x * 100}%;top:${p.spot.y * 100}%;background:${p.color}` }, p.letter)));
    const next = () => {
      prompt.replaceChildren(...(queue.length
        ? [h('span', {}, 'Tap the face of ', h('b', {}, nameOf(queue[0]))), h('button', { class: 'txt', onclick: () => { queue.shift(); next(); } }, 'Skip')]
        : tagging ? [h('span', {}, 'All linked. Tap anyone on the board screen to see their clue.')] : []));
    };
    const show = () => {
      img.src = clueUrls[page];
      drawPins();
      pager.replaceChildren(
        ...(c.clues.length > 1 ? c.clues.map((_, i) => h('button', { class: 'btn small' + (i === page ? ' primary' : ''), onclick: () => { page = i; show(); } }, 'Page ' + (i + 1))) : []),
        h('button', { class: 'btn small', onclick: () => { dlg.close(); addClues(); } }, 'Add page'),
        h('button', { class: 'btn small', onclick: () => { dlg.close(); showClues(null, true, page); } }, 'Link faces'),
        h('button', { class: 'btn small danger', onclick: () => confirmSheet('Remove this page?', 'The photo and its face links go away. Your marks stay.', 'Remove', () => {
          c.clues.splice(page, 1);
          clueUrls.splice(page, 1);
          for (const p of people) if (p.spot) { if (p.spot.page === page) { delete p.spot; delete p.avatar; } else if (p.spot.page > page) p.spot.page--; }
          dlg.close(); render(); save();
        }) }, 'Remove'));
    };
    const dlg = sheet('Clues', (b) => b.append(prompt, view, pager));
    dlg.classList.add('tall');
    const zoom = gestures(view, inn, {
      max: 7,
      onTap: (x, y) => {
        if (!queue.length || x < 0 || y < 0 || x > 1 || y > 1) return;
        const p = queue.shift();
        p.spot = { page, x, y };
        const r = img.naturalWidth * 0.075;
        const cv = h('canvas', { width: 112, height: 112 });
        cv.getContext('2d').drawImage(img, x * img.naturalWidth - r, y * img.naturalHeight - r, 2 * r, 2 * r, 0, 0, 112, 112);
        p.avatar = cv.toDataURL('image/jpeg', 0.8);
        navigator.vibrate?.(10);
        drawPins(); next(); render(); save();
      },
    });
    dlg.addEventListener('close', zoom.stop);
    show();
    next();
    if (focus) img.decode().then(() => zoom.focus(focus.spot.x, focus.spot.y + 0.05, 2.4)).catch(() => {});
  }

  function editPeople() {
    const dlg = sheet('People', (b) => {
      b.append(h('p', {}, 'The letter is what you see on the board. Mark who the victim is.'));
      for (const p of people) {
        b.append(h('div', { class: 'person' }, badge(p),
          h('input', { type: 'text', value: p.letter, maxlength: 2, 'aria-label': 'Letter', class: 'letter', oninput: (e) => { p.letter = e.target.value.trim().toUpperCase() || '?'; } }),
          h('input', { type: 'text', value: p.name, maxlength: 24, placeholder: p.victim ? 'Victim' : 'Name', 'aria-label': 'Name', autocomplete: 'off', onchange: (e) => {
            p.name = e.target.value.trim();
            const first = [...p.name][0]?.toUpperCase();
            const box = e.target.previousElementSibling;
            if (first && !people.some((q) => q !== p && q.letter === first)) { p.letter = first; box.value = first; }
          } }),
          h('label', { class: 'vic' }, h('input', { type: 'radio', name: 'victim', checked: p.victim, onchange: () => people.forEach((q) => { q.victim = q === p; }) }), 'Victim')));
      }
    });
    dlg.addEventListener('close', () => { render(); save(); });
  }

  function accuse() {
    sheet('Who did it?', (b, close) => {
      const verdict = h('div', { class: 'verdict' });
      b.append(h('p', {}, 'The murderer is the one person alone with the victim in the same area.'),
        h('div', { class: 'lineup' }, people.filter((p) => !p.victim).map((p) => h('button', { class: 'chip', onclick: () => {
          const r = checkAccusation(plan, c.marks, people, p.id);
          if (r.ok) { close(); return solve(p); }
          const why = r.reason === 'no-victim' ? 'The victim is not on the board.'
            : r.reason === 'crowd' ? `${nameOf(p)} was there, but so were others.`
              : `${nameOf(p)} was not in the same area as the victim.`;
          verdict.replaceChildren(h('p', {}, why), h('button', { class: 'btn small', onclick: () => { close(); solve(p); } }, 'Close the case anyway'));
          verdict.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 160, iterations: 2 });
        } }, badge(p), h('small', {}, p.name || p.letter)))), verdict);
    });
  }
  function solve(p) {
    pause();
    c.solved = { by: p.id, at: Date.now() };
    render();
    flush();
    navigator.vibrate?.([30, 60, 30]);
    const stamp = h('div', { class: 'stamp' }, 'Case closed');
    frame.append(stamp);
    setTimeout(() => stamp.remove(), 2600);
    toast(`Solved in ${clock(c.elapsed)}. Your placement fits the grid; compare with the book's answer for the clues.`);
  }
  function reopen() { c.solved = null; since = Date.now(); render(); save(); }

  function menu() {
    sheet('Case', (b, close) => {
      const title = h('input', { type: 'text', value: c.title, maxlength: 60, placeholder: 'Case name or page number', 'aria-label': 'Case name', oninput: (e) => { c.title = e.target.value.trim(); render(); save(); } });
      const toggle = (key, label, note) => h('label', { class: 'switch' }, h('span', {}, label, h('small', {}, note)),
        h('input', { type: 'checkbox', checked: settings[key], onchange: (e) => { settings[key] = e.target.checked; saveSettings(); render(); } }));
      const item = (label, fn, cls = '') => h('button', { class: 'item ' + cls, onclick: () => { close(); fn(); } }, label);
      b.append(title,
        item('People and names', editPeople),
        item(c.clues.length ? 'Open clue pages' : 'Scan the suspects page', () => (c.clues.length ? showClues() : addClues())),
        toggle('dim', 'Shade used rows and columns', 'Darkens squares nobody else can take'),
        toggle('nudge', 'Point out last squares', 'Outlines the only square left in a line'),
        toggle('timer', 'Show timer', 'Stops while the app is closed'),
        item('Clear all marks', () => confirmSheet('Clear all marks?', 'Everyone leaves the board. You can still undo this.', 'Clear', () => {
          c.solved = null; c.trial = null;
          if (!since) since = Date.now();
          commit((m) => Object.assign(m, emptyMarks()));
          render(); save();
        }), 'warn'));
    });
  }

  async function leave() {
    stopped = true;
    pause();
    clearInterval(tick);
    clearInterval(pulse);
    document.removeEventListener('visibilitychange', onVis);
    lock?.release().catch(() => {});
    g.stop();
    await flush();
    urls.forEach((u) => URL.revokeObjectURL(u));
    exit();
  }

  applyView();
  render();
}
