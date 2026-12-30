/* Screen rendering and the human player's "agent". */
(function () {
  const { ATTRS, ICON, BUILDINGS, SKIPS } = window.DATA;
  const { Game, byId } = window.ENGINE;
  const { aiAgent } = window.AI;

  const $ = id => document.getElementById(id);
  const WHO = [
    { name: 'You', face: '🙂', color: '#1479ff' },
    { name: 'Chad', face: '🤖', color: '#d61f6f' },
    { name: 'Tiff', face: '👽', color: '#178a4c' },
    { name: 'Brad', face: '👾', color: '#b35a00' },
    { name: 'Staci', face: '🦄', color: '#7b35d9' }
  ];
  const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

  let game, pending = null, face = 6, message = '', sound = true, audio;
  const log = [];
  const wait = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- sound ---------- */
  function beep(notes) {
    if (!sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      notes.forEach((hz, i) => {
        const o = audio.createOscillator(), g = audio.createGain();
        const t = audio.currentTime + i * 0.08;
        o.type = 'square';
        o.frequency.value = hz;
        g.gain.setValueAtTime(0.04, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
        o.connect(g).connect(audio.destination);
        o.start(t);
        o.stop(t + 0.1);
      });
    } catch (e) { sound = false; }
  }

  /* ---------- small DOM helpers ---------- */
  function el(tag, cls, html) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html !== undefined) n.innerHTML = html;
    return n;
  }
  function button(html, onclick, cls) {
    const b = el('button', cls, html);
    b.type = 'button';
    b.onclick = onclick;
    return b;
  }
  const slotLabel = s => `<span>${s.common ? '💔' : ICON[s.attr] + (s.n > 1 ? `<sup>${s.n}</sup>` : '')}</span>`;
  const price = c => (c.cost ? `${c.cost} of a kind` : 'FREE');
  const cardButton = (id, onclick, cls = '') => button(
    `${byId[id].icon} <b>${byId[id].name}</b> · ${price(byId[id])}<small>${byId[id].text}</small>`, onclick, cls);

  /* ---------- modal ---------- */
  function openSheet(title, ...nodes) {
    $('sheet').replaceChildren(el('h2', '', title), ...nodes);
    $('modal').hidden = false;
    $('sheet').scrollTop = 0;
  }
  const closeSheet = () => { $('modal').hidden = true; };
  function list(...buttons) {
    const d = el('div', 'list');
    d.append(...buttons);
    return d;
  }
  // Informational sheets must not strand a choice the game is waiting on.
  const FORCED = ['attr', 'lose', 'freeFriend', 'common', 'pay'];
  function closeButton() {
    return button('✖ Close', () => {
      closeSheet();
      if (pending && FORCED.includes(pending.req.type)) prompt();
    });
  }
  function info(title, ...nodes) { openSheet(title, ...nodes, list(closeButton())); }

  function answer(value) {
    if (!pending) return;
    const { resolve } = pending;
    pending = null;
    closeSheet();
    beep([520, 780]);
    resolve(value);
    render();
  }

  /* ---------- rendering ---------- */
  function render() {
    if (!game) return;
    renderPlayers();
    renderBoard();
    renderSkips();
    renderSupply();
    renderMine();
    renderConsole();
  }

  function renderPlayers() {
    $('players').replaceChildren(...game.players.map(p => {
      const w = WHO[p.i];
      const card = button(
        `<b>${w.face} ${w.name}</b><div class="pop">⭐${p.pop}</div>` +
        `<div class="stats">${ATTRS.map(a => `<span>${ICON[a]}${p.attrs[a]}</span>`).join('')}</div>` +
        `<div class="pals">${p.friends.map(f => byId[f].icon).join('')}</div>`,
        () => showPlayer(p), 'player' + (game.turn && game.turn.player === p.i ? ' now' : ''));
      card.style.setProperty('--c', w.color);
      return card;
    }));
  }

  function showPlayer(p) {
    const w = WHO[p.i];
    info(`${w.face} ${w.name}'S LOCKER`,
      el('p', '', `⭐ ${p.pop} &nbsp; ${ATTRS.map(a => `${ICON[a]} ${p.attrs[a]}`).join(' &nbsp; ')}`),
      p.friends.length
        ? el('ul', '', p.friends.map(f => `<li>${byId[f].icon} <b>${byId[f].name}</b>: ${byId[f].text}${p.used[f] ? ' <i>(used)</i>' : ''}</li>`).join(''))
        : el('p', '', 'No friends yet 🥲'));
  }

  function placing() { return pending && pending.req.type === 'place' ? pending.req : null; }

  /* Extra rewards (beyond the square itself) you would get there, on your turn. */
  function extras(move, die) {
    if (!game.turn || game.turn.player !== 0) return '';
    const base = move.kind === 'slot' ? BUILDINGS[move.b].slots[move.c] : null;
    const skipBase = move.kind === 'skip' ? ['Skip Class'] : [];
    const total = {};
    for (const g of game.gainsFor(game.players[0], move, die)) {
      if (g.to !== 0 || skipBase.includes(g.why) || (base && g.why === BUILDINGS[move.b].name)) continue;
      const key = g.attr === 'pick' ? 'any' : g.attr;
      total[key] = (total[key] || 0) + g.n * (game.turn.double && key !== 'pop' ? 2 : 1);
    }
    const text = Object.entries(total).map(([k, n]) => `${ICON[k]}${n > 1 ? n : ''}`).join(' ');
    return text ? `<em class="extra">+${text}</em>` : '';
  }

  // Before the roll every empty square shows its bonuses; after it, only legal ones.
  function preview(move, legal) {
    if (!pending) return '';
    if (pending.req.type === 'preroll') return extras(move, null);
    return legal ? extras(move, pending.req.die) : '';
  }

  function renderBoard() {
    const req = placing();
    const nodes = [el('span'), ...[1, 2, 3, 4, 5, 6].map(n => el('span', 'colhead', '⚀⚁⚂⚃⚄⚅'[n - 1]))];
    BUILDINGS.forEach((b, bi) => {
      const head = button(`<span>${b.icon} ${b.name}</span><small>🎁 ${b.bonus.n > 1 ? b.bonus.n : ''}${ICON[b.bonus.attr]}</small>`,
        () => showBuilding(b), 'rowhead');
      head.style.cssText = 'background:none;border:0;box-shadow:none;padding:0;text-align:left';
      nodes.push(head);
      b.slots.forEach((s, ci) => {
        const owner = game.board[bi][ci];
        const move = req && req.moves.find(m => m.kind === 'slot' && m.b === bi && m.c === ci);
        const cell = button(owner === null ? slotLabel(s) + preview({ kind: 'slot', b: bi, c: ci }, move) : WHO[owner].face,
          () => answer({ action: 'place', move }),
          'cell' + (owner !== null ? ' filled' : move ? ' open' : ''));
        cell.disabled = !move;
        cell.setAttribute('aria-label', `${b.name} ${ci + 1}`);
        if (owner !== null) cell.style.setProperty('--c', WHO[owner].color);
        nodes.push(cell);
      });
    });
    $('board').replaceChildren(...nodes);
  }

  function showBuilding(b) {
    info(`${b.icon} ${b.name.toUpperCase()}`,
      el('ul', '', b.slots.map((s, i) => `<li>Slot ${i + 1}: ${s.common
        ? '💔 ditch a friend for 2⭐, or 🔄 swap out up to 2 friends in the supply'
        : `+${s.n} ${ICON[s.attr]}`}</li>`).join('')),
      el('p', '', `🎁 Fill the last slot: +${b.bonus.n} ${ICON[b.bonus.attr]}`));
  }

  function renderSkips() {
    const req = placing();
    const nodes = [el('span', 'rowhead', `<span>🛹 Skip</span><small>${game.skipsLeft()} left</small>`)];
    SKIPS.forEach((s, k) => {
      const owner = game.skips[k];
      const move = req && req.moves.find(m => m.kind === 'skip' && m.k === k);
      const cell = button(owner === null ? s.label + preview({ kind: 'skip', k }, move) : `${WHO[owner].face} ${s.label}`,
        () => answer({ action: 'place', move }),
        'cell' + (owner !== null ? ' filled' : move ? ' open' : ''));
      cell.disabled = !move;
      cell.title = s.text;
      if (owner !== null) cell.style.setProperty('--c', WHO[owner].color);
      nodes.push(cell);
    });
    $('skips').replaceChildren(...nodes);
  }

  function renderSupply() {
    const req = pending && pending.req.type === 'buy' ? pending.req : null;
    $('supply').replaceChildren(...game.supply.map(id => {
      if (!id) return el('div', 'card empty', '🚫 none left');
      const c = byId[id];
      const can = req && req.options.includes(id);
      return button(
        `<span class="name">${c.icon} ${c.name.replace(/^The /, '')}</span><span class="cost">${price(c)}</span><span class="ability">${c.text}</span>`,
        () => {
          const buy = can ? [button(`🤝 Befriend (${price(c)})`, () => answer(id), 'go')] : [];
          openSheet(`${c.icon} ${c.name.toUpperCase()}`, el('p', '', `Cost: ${price(c)}`), el('p', '', c.text), list(...buy, closeButton()));
        },
        'card' + (can ? ' can' : ''));
    }));
  }

  function renderMine() {
    const p = game.players[0];
    const rows = p.friends.map(id => `<li>${byId[id].icon} <b>${byId[id].name}</b>: ${byId[id].text}${p.used[id] ? ' <i>(used)</i>' : ''}</li>`);
    $('mine').innerHTML = `<h3>🙂 YOUR FRIENDS (${rows.length})</h3>` +
      (rows.length ? `<ul>${rows.join('')}</ul>` : '<p>No friends yet 🥲</p>');
  }

  function drawDie() {
    $('die').replaceChildren(...Array.from({ length: 9 }, (_, i) => {
      const s = el('span');
      s.style.display = 'contents';
      if (PIPS[face].includes(i)) s.innerHTML = '<i></i>';
      else s.innerHTML = '<span></span>';
      return s;
    }));
  }

  function renderConsole() {
    drawDie();
    const actions = [];
    let text = message;
    const req = pending && pending.req;
    if (req) {
      const extra = game.turn && game.turn.queue ? ` (+${game.turn.queue} more 🎲)` : '';
      if (req.type === 'preroll') {
        text = `<b>Your turn!</b> ${message}`;
        actions.push(button('🎲 ROLL', () => answer('roll'), 'go'));
        if (req.canTrack) actions.push(button('👟 Roll 3 (once)', () => answer('track')));
      } else if (req.type === 'place') {
        const skipOnly = req.moves.every(m => m.kind === 'skip');
        text = skipOnly ? `No room for a ${req.die}! Skip class 🛹${extra}` : `You rolled <b>${req.die}</b>. Tap a glowing slot ✨${extra}`;
        if (req.canReroll) actions.push(button('🤳 Reroll', () => answer({ action: 'reroll' })));
        if (req.canNepo) actions.push(button('🍼 Double', () => answer({ action: 'nepo' })));
        if (req.canSwap) actions.push(button('🥺 Swap', showSwap));
      } else if (req.type === 'buy') {
        text = req.options.length ? 'Make a friend? Tap a glowing card 🤝' : 'Anything to swap before you finish?';
        actions.push(button('➡️ End turn', () => answer(null), 'go'));
        if (req.canSwap) actions.push(button('🥺 Swap', showSwap));
      }
    }
    $('message').innerHTML = text;
    $('actions').replaceChildren(...actions);
  }

  function showSwap() {
    const p = game.players[0];
    openSheet('🥺 GIVE UP WHICH?', list(
      ...ATTRS.filter(a => p.attrs[a] > 0).map(from => button(`Give 1 ${ICON[from]} ${from}`, () =>
        openSheet('🥺 FOR WHICH?', list(
          ...ATTRS.filter(a => a !== from).map(to => button(`Get 1 ${ICON[to]} ${to}`, () => answer({ action: 'swap', from, to }))),
          closeButton())))),
      closeButton()));
  }

  /* Choices that have to be made in a pop-up. */
  function prompt() {
    const req = pending.req;
    const p = game.players[0];
    if (req.type === 'attr') {
      openSheet(`${req.why.toUpperCase()}: PICK ONE`,
        el('p', '', `You get +${req.amount}${game.turn && game.turn.double && game.turn.player === 0 ? ' (doubled)' : ''}`),
        list(...ATTRS.map(a => button(`${ICON[a]} ${a} (you have ${p.attrs[a]})`, () => answer(a)))));
    } else if (req.type === 'pay') {
      openSheet(`PAY ${req.amount} OF ONE KIND`,
        el('p', '', `For ${byId[req.card].icon} ${byId[req.card].name}`),
        list(...req.options.map(a => button(`${ICON[a]} ${req.amount} ${a} (you have ${p.attrs[a]})`, () => answer(a))),
          button('✖ Cancel', () => answer(null))));
    } else if (req.type === 'lose') {
      openSheet('💅 MEAN GIRL! DISCARD ONE', list(
        ...ATTRS.filter(a => p.attrs[a] > 0).map(a => button(`${ICON[a]} ${a} (you have ${p.attrs[a]})`, () => answer(a)))));
    } else if (req.type === 'freeFriend') {
      openSheet('🤝 PICK A FREE FRIEND', list(...req.options.map(id => cardButton(id, () => answer(id)))));
    } else if (req.type === 'common') {
      const picked = new Set();
      const swapBtn = button('🔄 Swap out picked', () => answer({ type: 'replace', ids: [...picked] }));
      swapBtn.disabled = true;
      const cards = req.supply.map(id => cardButton(id, e => {
        const b = e.currentTarget;
        if (picked.has(id)) picked.delete(id);
        else if (picked.size < 2) picked.add(id);
        b.classList.toggle('picked', picked.has(id));
        swapBtn.disabled = !picked.size;
      }));
      const ditch = req.friends.length
        ? list(...req.friends.map(id => button(`💔 Ditch ${byId[id].icon} ${byId[id].name} for 2⭐`, () => answer({ type: 'discard', id }))))
        : el('p', '', 'You have no friends to ditch.');
      openSheet('🛋️ COMMON ROOM', el('h3', '', 'Ditch a friend'), ditch,
        el('h3', '', 'Or refresh up to 2 cards'), list(...cards, swapBtn, button('🙅 Do nothing', () => answer(null))));
    }
  }

  const human = {
    ask(g, req) {
      return new Promise(resolve => {
        pending = { req, resolve };
        render();
        if (req.type === 'preroll') beep([660, 880, 1100]);
        if (FORCED.includes(req.type)) prompt();
      });
    }
  };

  /* ---------- game events ---------- */
  async function onEvent(e) {
    if (e.type === 'end') return showResults(e.results);
    const bot = game.turn && game.turn.player !== 0;
    if (e.msg) log.push(e.msg);
    if (e.type === 'roll') {
      face = e.value;
      message = e.msg;
      render();
      const d = $('die');
      d.classList.remove('rolling');
      void d.offsetWidth;
      d.classList.add('rolling');
      beep([220, 330, 440]);
      await wait(550);
      return;
    }
    message = e.msg;
    render();
    if (e.type === 'big') { beep([523, 659, 784, 1046]); await wait(700); }
    else if (e.type === 'place') { beep([400]); await wait(bot ? 550 : 250); }
    else await wait(bot ? 420 : 280);
  }

  function showResults(results) {
    render();
    const winners = results.filter(r => r.p.pop === results[0].p.pop);
    const youWon = winners.some(r => r.p.i === 0);
    const title = winners.length > 1
      ? `🤝 TIE: ${winners.map(r => WHO[r.p.i].name).join(' & ')}`
      : youWon ? '👑 YOU RULE THE SCHOOL!' : `😭 ${WHO[winners[0].p.i].name.toUpperCase()} WINS`;
    const scores = results.map(r => {
      const d = el('div', 'score', `<b>${WHO[r.p.i].face} ${WHO[r.p.i].name}: ⭐ ${r.p.pop}</b>` +
        r.lines.map(([label, n]) => `<div><span>${label}</span><span>${n}</span></div>`).join(''));
      d.style.setProperty('--c', WHO[r.p.i].color);
      return d;
    });
    message = 'School is over! 🔔';
    openSheet(title, ...scores, list(
      button('🔁 Play again', () => location.reload(), 'go'),
      button('👀 See the board', () => {
        closeSheet();
        $('actions').replaceChildren(button('🔁 Play again', () => location.reload(), 'go'));
      })));
    beep(youWon ? [523, 659, 784, 1046, 784, 1046] : [392, 330, 262]);
  }

  /* ---------- help, log, setup ---------- */
  function showHelp() {
    info('❓ HOW TO PLAY',
      el('ul', '', [
        '🎲 Roll one die. Place it in a matching numbered slot in any building and collect the reward.',
        '🤝 Then you may befriend one card from the supply, paying its cost with that many of any ONE attribute. Friends help you all game. The top row always offers friends costing 2 or less.',
        '👯 Place next to your own die (beside, above or below): +1 of what that square gives.',
        '🎁 Fill the last slot of a building for 3 of its resource.',
        '🟢 On your turn, green tags show the extra you would get on each square.',
        '🛹 No free slot for your number? Skip class. When all 3 skip spots are taken, the game ends.',
        '📝 At the end, pay 3🧠 to pass exams: +10⭐.',
        '🏅 Most 🧠, 💪, 💄 or 😎: +5⭐ each (ties all score).',
        '🌈 All Rounder: +5⭐ per set of 💪💄😎.',
        '👑 Most ⭐ wins.',
        '👆 Tap a building, card or player for details.'
      ].map(x => `<li>${x}</li>`).join('')));
  }

  function start(rivals) {
    const names = WHO.slice(0, rivals + 1).map(w => w.name);
    game = new Game({ names, agents: names.map((_, i) => i ? aiAgent() : human), onEvent });
    $('setup').hidden = true;
    $('game').hidden = false;
    beep([262, 330, 392, 523]);
    game.play().catch(err => {
      console.error(err);
      info('💥 OOPS', el('p', '', 'Something broke. Please start a new game.'));
    });
  }

  document.querySelectorAll('#rivals button').forEach(b => { b.onclick = () => start(Number(b.dataset.n)); });
  $('how').onclick = showHelp;
  $('helpBtn').onclick = showHelp;
  $('logBtn').onclick = () => info('📜 SCHOOL GOSSIP', el('ul', '', log.slice(-60).reverse().map(m => `<li>${m}</li>`).join('')));
  $('soundBtn').onclick = e => { sound = !sound; e.currentTarget.textContent = sound ? '🔊' : '🔇'; };
  $('newBtn').onclick = () => openSheet('🔁 NEW GAME?', el('p', '', 'This game will be lost.'), list(
    button('Yes, start over', () => location.reload()), closeButton()));
})();
