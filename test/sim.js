/* Plays thousands of AI-only games, with random agents too, and checks invariants. */
const assert = require('assert');
const { Game } = require('../js/engine.js');
const { aiAgent } = require('../js/ai.js');
const { ATTRS, FRIENDS } = require('../js/data.js');

function seeded(s) {
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Picks any legal answer, to reach rare branches the AI avoids.
function chaos(rng) {
  const pick = a => a[Math.floor(rng() * a.length)];
  return {
    async ask(game, req) {
      const p = game.players[req.player];
      const owned = ATTRS.filter(a => p.attrs[a] > 0);
      const swap = () => ({ action: 'swap', from: pick(owned), to: pick(ATTRS) });
      switch (req.type) {
        case 'preroll': return req.canTrack ? pick(['track', 'roll']) : 'roll';
        case 'place': {
          const opts = [{ action: 'place', move: pick(req.moves) }];
          if (req.canReroll) opts.push({ action: 'reroll' });
          if (req.canNepo) opts.push({ action: 'nepo' });
          if (req.canSwap) opts.push(swap());
          return pick(opts);
        }
        case 'attr': return pick(ATTRS);
        case 'pay': return pick([...req.options, null]);
        case 'lose': return pick(owned);
        case 'buy': return req.canSwap && rng() < 0.3 ? swap() : pick([...req.options, null]);
        case 'freeFriend': return pick(req.options);
        case 'common': return pick([null,
          req.friends.length ? { type: 'discard', id: pick(req.friends) } : null,
          { type: 'replace', ids: [pick(req.supply), pick(req.supply)] }]);
      }
    }
  };
}

(async () => {
  const bought = new Set();
  const stats = {};
  for (let g = 0; g < 4000; g++) {
    const rng = seeded(g + 1);
    const n = 2 + (g % 4); // 1 human + 1 to 4 AI
    const agents = Array.from({ length: n }, () => (g % 2 ? chaos(rng) : aiAgent(rng)));
    let turns = 0;
    const game = new Game({
      names: agents.map((_, i) => 'P' + i), agents, rng,
      onEvent: async e => {
        if (e.type !== 'turn') return;
        assert(++turns < 500, 'game does not end');
        game.supply.slice(0, 3).forEach(id => assert(!id || FRIENDS.find(f => f.id === id).cost <= 2, 'dear card in top row'));
        const cards = [...game.deck, ...game.offered(), ...game.players.flatMap(p => p.friends)];
        assert.strictEqual(cards.length, FRIENDS.length, 'card count');
        assert.strictEqual(new Set(cards).size, FRIENDS.length, 'duplicate card');
      }
    });
    const results = await game.play();
    assert(game.skips.every(s => s !== null), 'ended with a free skip spot');
    for (const p of game.players) {
      p.friends.forEach(f => bought.add(f));
      assert(p.pop >= 0);
      ATTRS.forEach(a => assert(p.attrs[a] >= 0 && Number.isInteger(p.attrs[a]), 'bad attribute'));
    }
    if (g % 2 === 0) {
      const s = (stats[n] ||= { games: 0, turns: 0, winner: 0 });
      s.games++; s.turns += turns; s.winner += results[0].p.pop;
    }
  }
  assert.strictEqual(bought.size, FRIENDS.length, 'some friend never obtained');
  for (const [n, s] of Object.entries(stats)) {
    console.log(`${n} players: ${(s.turns / s.games).toFixed(1)} turns, winner averages ${(s.winner / s.games).toFixed(1)} popularity`);
  }
  console.log('4000 games OK');
})().catch(e => { console.error(e); process.exit(1); });
