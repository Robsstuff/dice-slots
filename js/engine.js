/* Rules engine. No DOM. Each player has an agent with `async ask(game, request)`. */
(function (root) {
  const DATA = typeof module !== 'undefined' ? require('./data.js') : root.DATA;
  const { ATTRS, ICON, BUILDINGS, SKIPS, FRIENDS } = DATA;
  const byId = Object.fromEntries(FRIENDS.map(x => [x.id, x]));

  // Supply positions 0-2 (the top row) only hold friends this cheap.
  const TOP_ROW = 3, CHEAP = 2;

  class Game {
    constructor({ names, agents, rng = Math.random, onEvent = async () => {} }) {
      this.rng = rng;
      this.onEvent = onEvent;
      this.agents = agents;
      this.players = names.map((name, i) => ({
        i, name, attrs: { brain: 0, brawn: 0, beauty: 0, banter: 0 }, pop: 0,
        friends: [], used: {}
      }));
      this.board = BUILDINGS.map(() => Array(6).fill(null));
      this.skips = [null, null, null];
      this.deck = this.shuffle(FRIENDS.map(x => x.id));
      this.supply = Array(6).fill(null);
      this.supply.forEach((_, i) => this.refill(i));
      this.current = 0;
      this.round = 1;
      this.turn = null;
      this.over = false;
      this.results = null;
    }

    shuffle(a) {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    }
    /* Put a new card in supply position `at` (null when none qualifies). */
    refill(at) {
      const top = at < TOP_ROW;
      const next = this.deck.findIndex(id => !top || byId[id].cost <= CHEAP);
      this.supply[at] = next < 0 ? null : this.deck.splice(next, 1)[0];
      if (this.supply[at] || !top) return;
      // No cheap card left in the deck: move one up from the bottom row.
      const low = this.supply.findIndex((id, i) => i >= TOP_ROW && id && byId[id].cost <= CHEAP);
      if (low < 0) return;
      this.supply[at] = this.supply[low];
      this.refill(low);
    }
    offered() { return this.supply.filter(Boolean); }

    d6() { return 1 + Math.floor(this.rng() * 6); }
    has(p, id) { return p.friends.includes(id); }
    ask(p, req) { return this.agents[p.i].ask(this, { ...req, player: p.i }); }
    say(msg, type = 'log') { return this.onEvent({ type, msg }); }
    skipsLeft() { return this.skips.filter(s => s === null).length; }

    async gain(p, attr, n, why) {
      if (this.turn && this.turn.double && this.turn.player === p.i) n *= 2;
      if (attr === 'any') {
        for (let k = 0; k < n; k++) {
          const a = await this.ask(p, { type: 'attr', why, amount: 1 });
          p.attrs[ATTRS.includes(a) ? a : 'brain']++;
          await this.say(`${p.name} +1 ${ICON[a]} (${why})`);
        }
        return;
      }
      p.attrs[attr] += n;
      await this.say(`${p.name} +${n} ${ICON[attr]} (${why})`);
    }

    async addPop(p, n, why) {
      p.pop = Math.max(0, p.pop + n);
      await this.say(`${p.name} ${n >= 0 ? '+' : ''}${n} ⭐ (${why})`);
    }

    /* Every place the current die may legally go. */
    moves(p, value) {
      const values = [value];
      if (this.has(p, 'knowitall')) {
        if (value > 1) values.push(value - 1);
        if (value < 6) values.push(value + 1);
      }
      const out = [];
      const anywhere = this.has(p, 'president');
      for (let b = 0; b < 6; b++) {
        for (let c = 0; c < 6; c++) {
          if (this.board[b][c] !== null) continue;
          if (anywhere || values.includes(c + 1)) out.push({ kind: 'slot', b, c });
        }
      }
      // Skip class only when no slot for the rolled number is open.
      const blocked = !this.board.some(row => values.some(v => row[v - 1] === null));
      if (blocked) {
        this.skips.forEach((s, k) => { if (s === null) out.push({ kind: 'skip', k }); });
      }
      return out;
    }

    async play() {
      while (!this.over) {
        if (this.current === 0) {
          await this.say(`— Round ${this.round} —`);
          for (const p of this.players) {
            if (this.has(p, 'baddie')) await this.addPop(p, 1, 'The Baddie');
          }
        }
        await this.takeTurn(this.players[this.current]);
        if (this.skips.every(s => s !== null)) { this.over = true; break; }
        this.current = (this.current + 1) % this.players.length;
        if (this.current === 0) this.round++;
      }
      await this.score();
      return this.results;
    }

    async takeTurn(p) {
      this.turn = { player: p.i, die: null, queue: 0, double: false, swapped: false, rerolled: false, gained: {} };
      await this.onEvent({ type: 'turn', msg: p.name === 'You' ? '' : `${p.name}'s turn` });
      const pre = await this.ask(p, { type: 'preroll', canTrack: this.has(p, 'track') && !p.used.track });
      let dice = 1;
      if (pre === 'track' && this.has(p, 'track') && !p.used.track) {
        p.used.track = true;
        dice = 3;
        await this.say(`${p.name} unleashes the Track Star! 👟`);
      }
      if (this.has(p, 'captain')) dice++;
      for (let n = 0; n < dice; n++) {
        if (this.skips.every(s => s !== null)) break;
        this.turn.queue = dice - n - 1;
        await this.playDie(p);
      }
      await this.buyPhase(p);
      this.turn = null;
    }

    async playDie(p) {
      this.turn.die = this.d6();
      await this.onEvent({ type: 'roll', msg: `${p.name} rolled a ${this.turn.die} 🎲`, value: this.turn.die, player: p.i });
      let move;
      for (;;) {
        const moves = this.moves(p, this.turn.die);
        if (!moves.length) { await this.say(`${p.name} has nowhere to go`); this.turn.die = null; return; }
        const choice = await this.ask(p, {
          type: 'place', die: this.turn.die, moves,
          canReroll: this.has(p, 'influencer') && !this.turn.rerolled,
          canNepo: this.has(p, 'nepo') && !p.used.nepo,
          canSwap: this.canSwap(p)
        });
        if (choice.action === 'reroll' && this.has(p, 'influencer') && !this.turn.rerolled) {
          this.turn.rerolled = true;
          this.turn.die = this.d6();
          await this.onEvent({ type: 'roll', msg: `${p.name} rerolled a ${this.turn.die} 🤳`, value: this.turn.die, player: p.i });
        } else if (choice.action === 'nepo' && this.has(p, 'nepo') && !p.used.nepo) {
          p.used.nepo = true;
          this.turn.double = true;
          await this.say(`${p.name} calls in a favour: double attributes this turn 🍼`);
        } else if (choice.action === 'swap') {
          await this.swap(p, choice.from, choice.to);
        } else if (choice.action === 'place') {
          move = moves.find(m => m.kind === choice.move.kind &&
            (m.kind === 'skip' ? m.k === choice.move.k : m.b === choice.move.b && m.c === choice.move.c));
          if (move) break;
        }
      }
      await this.resolve(p, move, this.turn.die);
      this.turn.die = null;
    }

    /*
     * Everything a placement pays out, to the mover and to rivals. Used to resolve a
     * move and to preview it on the board. `rolled` is null before the dice are thrown.
     * attr 'any' is chosen one at a time, 'pick' is one choice for the whole amount.
     */
    gainsFor(p, move, rolled) {
      const out = [];
      const add = (q, attr, n, why) => out.push({ to: q.i, attr, n, why });
      const mine = (id, attr, n, why) => { if (this.has(p, id)) add(p, attr, n, why); };
      const owners = (id, fn) => this.players.forEach(q => { if (this.has(q, id)) fn(q); });

      if (move.kind === 'slot') {
        const building = BUILDINGS[move.b];
        const row = this.board[move.b];
        const slot = building.slots[move.c];
        const id = building.id;
        if (!slot.common) add(p, slot.attr, slot.n, building.name);
        // Next to your own die (left, right, above or below): +1 of what that die's square gives.
        for (const [b, c] of [[move.b, move.c - 1], [move.b, move.c + 1], [move.b - 1, move.c], [move.b + 1, move.c]]) {
          const near = BUILDINGS[b] && BUILDINGS[b].slots[c];
          if (near && !near.common && this.board[b][c] === p.i) add(p, near.attr, 1, 'Neighbour bonus');
        }
        // Room friends pay their owner whoever uses the room.
        const room = (friend, attr, why) => owners(friend, q => add(q, attr, 1, why));
        if (id === 'class') {
          room('passer', 'banter', 'Note Passer');
          owners('labpartner', q => { if (q !== p) add(q, 'brain', 1, 'Lab Partner'); });
        }
        if (id === 'library') room('nerd', 'brain', 'Nerd');
        if (id === 'common') { room('pet', 'brain', "Teacher's Pet"); room('horse', 'any', 'Horse Girl'); }
        if (id === 'gym') { room('mathlete', 'brain', 'Mathlete'); room('cheer', 'beauty', 'Cheerleader'); }
        if (id === 'bathroom') { room('drama', 'banter', 'Drama Queen'); room('swim', 'brawn', 'Swim Captain'); }
        if (id === 'courtyard') room('gleek', 'brain', 'Gleek');
        if ([row[move.c - 1], row[move.c + 1]].some(x => x != null && x !== p.i)) mine('wrestler', 'brawn', 2, 'The Wrestler');
        if (slot.n > 1) room('rizz', 'brain', 'Rizz God');
        if (row.every((x, c) => c === move.c || x === null)) mine('sigma', 'pick', 3, 'The Sigma');
        if (row.every((x, c) => c === move.c || x !== null)) {
          add(p, building.bonus.attr, building.bonus.n, 'Completion bonus');
          mine('geek', 'pop', 2, 'Geek');
          mine('yearbook', 'pop', 1, 'Yearbook Editor');
          if (id === 'bathroom') owners('vape', q => ATTRS.forEach(a => add(q, a, 1, 'Vape Dealer')));
        }
      } else {
        owners('monitor', q => add(q, 'pop', 3, 'Hall Monitor'));
        mine('daredevil', 'pop', 3, 'The Daredevil');
        if (move.k === 0) add(p, 'pop', 1, 'Skip Class');
        if (move.k === 1) add(p, 'any', 2, 'Skip Class');
      }

      mine('loud', 'brain', 1, 'Loud Mouth');
      for (const id of p.friends) {
        const card = byId[id];
        if (card.roll && card.roll.includes(rolled)) add(p, card.gives, 1, card.name);
      }
      if (rolled === 6) owners('spock', q => add(q, 'any', 1, 'The Spock'));
      return out;
    }

    async resolve(p, move, rolled) {
      if (move.kind === 'slot') {
        const building = BUILDINGS[move.b];
        this.board[move.b][move.c] = p.i;
        await this.onEvent({ type: 'place', msg: `${p.name} → ${building.icon} ${building.name} ${move.c + 1}`, move });
        if (building.slots[move.c].common) await this.commonRoom(p);
        if (this.board[move.b].every(x => x !== null)) await this.say(`🎉 ${building.name} complete!`, 'big');
      } else {
        this.skips[move.k] = p.i;
        await this.onEvent({ type: 'place', msg: `${p.name} skips class 🛹 (${SKIPS[move.k].text})`, move });
      }
      // Worked out before a free friend joins, so it cannot pay for this same die.
      const gains = this.gainsFor(p, move, rolled);
      if (move.kind === 'skip' && move.k === 2 && this.offered().length) {
        const id = await this.ask(p, { type: 'freeFriend', options: this.offered() });
        await this.takeFriend(p, this.offered().includes(id) ? id : this.offered()[0]);
      }
      for (const g of gains) {
        const q = this.players[g.to];
        if (g.attr === 'pop') await this.addPop(q, g.n, g.why);
        else if (g.attr === 'pick') {
          const a = await this.ask(q, { type: 'attr', why: g.why, amount: g.n });
          await this.gain(q, ATTRS.includes(a) ? a : 'brain', g.n, g.why);
        } else await this.gain(q, g.attr, g.n, g.why);
      }
    }

    async commonRoom(p) {
      const c = await this.ask(p, { type: 'common', friends: [...p.friends], supply: this.offered() });
      if (!c) return;
      if (c.type === 'discard' && this.has(p, c.id)) {
        p.friends = p.friends.filter(x => x !== c.id);
        this.deck.push(c.id);
        await this.say(`${p.name} ditches ${byId[c.id].name} 💔`);
        await this.addPop(p, 2, 'Common Room');
      } else if (c.type === 'replace') {
        const ids = [...new Set(c.ids)].filter(id => this.offered().includes(id)).slice(0, 2);
        const slots = ids.map(id => this.supply.indexOf(id));
        // Draw the new cards before the old ones go to the bottom of the deck.
        slots.forEach(at => this.refill(at));
        this.deck.push(...ids);
        slots.forEach(at => { if (!this.supply[at]) this.refill(at); });
        if (ids.length) await this.say(`${p.name} refreshes ${ids.length} friend(s) in the supply 🔄`);
      }
    }

    canSwap(p) {
      return this.has(p, 'pleaser') && this.turn && !this.turn.swapped && ATTRS.some(a => p.attrs[a] > 0);
    }

    async swap(p, from, to) {
      if (!this.canSwap(p) || !(p.attrs[from] > 0) || !ATTRS.includes(to) || from === to) return;
      this.turn.swapped = true;
      p.attrs[from]--;
      p.attrs[to]++;
      await this.say(`${p.name} swaps ${ICON[from]} for ${ICON[to]} 🥺`);
    }

    /* A cost is paid with that many of any one attribute. */
    payable(p, id) { return ATTRS.filter(a => p.attrs[a] >= byId[id].cost); }
    affordable(p) { return this.offered().filter(id => this.payable(p, id).length); }

    async buyPhase(p) {
      for (;;) {
        const options = this.affordable(p);
        const canSwap = this.canSwap(p);
        if (!options.length && !canSwap) return;
        const c = await this.ask(p, { type: 'buy', options, canSwap });
        if (c && c.action === 'swap') { await this.swap(p, c.from, c.to); continue; }
        if (c && options.includes(c)) {
          const { cost } = byId[c];
          if (cost) {
            const types = this.payable(p, c);
            let a = types.length > 1 ? await this.ask(p, { type: 'pay', options: types, amount: cost, card: c }) : types[0];
            if (a === null) continue;
            if (!types.includes(a)) a = types[0];
            p.attrs[a] -= cost;
          }
          await this.takeFriend(p, c);
        }
        return;
      }
    }

    async takeFriend(p, id) {
      const at = this.supply.indexOf(id);
      if (at < 0) return;
      this.refill(at);
      p.friends.push(id);
      const card = byId[id];
      await this.say(`${p.name} befriends ${card.icon} ${card.name}!`, 'big');
      const others = this.players.filter(q => q !== p);
      if (id === 'bully') {
        for (const q of others) {
          if (q.attrs.brain > 0) {
            q.attrs.brain--;
            p.attrs.brain++;
            await this.say(`${p.name} takes a 🧠 from ${q.name}`);
          }
        }
      }
      if (id === 'mean') {
        for (const q of others) {
          if (!ATTRS.some(a => q.attrs[a] > 0)) continue;
          let a = await this.ask(q, { type: 'lose' });
          if (!(q.attrs[a] > 0)) a = ATTRS.find(x => q.attrs[x] > 0);
          q.attrs[a]--;
          await this.say(`${q.name} loses 1 ${ICON[a]} to the Mean Girl`);
        }
      }
      if (id === 'gossip') {
        for (const q of others) {
          const n = q.friends.filter(x => byId[x].cost >= 2).length;
          if (n && q.pop) await this.addPop(q, -Math.min(n, q.pop), 'The Gossip');
        }
      }
    }

    async score() {
      const rows = this.players.map(p => ({ p, lines: [['During game', p.pop]] }));
      const add = (r, label, n) => { r.p.pop += n; r.lines.push([label, n]); };
      for (const r of rows) {
        if (r.p.attrs.brain >= 3) { r.p.attrs.brain -= 3; add(r, '📝 Passed exams', 10);
          if (this.has(r.p, 'bookworm')) add(r, '🐛 The Bookworm', 5);
        }
        else r.lines.push(['📝 Failed exams', 0]);
      }
      const most = (attr, label) => {
        const max = Math.max(...this.players.map(p => p.attrs[attr]));
        if (max < 1) return;
        rows.forEach(r => { if (r.p.attrs[attr] === max) add(r, label, 5); });
      };
      most('brain', '🧠 Valedictorian');
      most('brawn', '💪 Sports Scholarship');
      most('beauty', '💄 Prom King/Queen');
      most('banter', '😎 School Captain');
      for (const r of rows) {
        const a = r.p.attrs;
        const sets = Math.min(a.brawn, a.beauty, a.banter);
        if (sets) add(r, `🌈 All Rounder x${sets}`, 5 * sets);
        if (this.has(r.p, 'butterfly')) add(r, '🦋 Social Butterfly', r.p.friends.length);
        const most = Math.max(...this.players.map(p => p.friends.length));
        if (this.has(r.p, 'disco') && r.p.friends.length === most) add(r, '🪩 Disco Diva', 3);
        if (this.has(r.p, 'rocker')) add(r, '🎸 Garage Rocker', this.board.filter(row => row.includes(r.p.i)).length);
      }
      rows.sort((x, y) => y.p.pop - x.p.pop);
      this.results = rows;
      await this.onEvent({ type: 'end', msg: 'School is over! 🔔', results: rows });
    }
  }

  const ENGINE = { Game, byId };
  if (typeof module !== 'undefined') module.exports = ENGINE;
  else root.ENGINE = ENGINE;
})(this);
