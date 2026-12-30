/* Computer opponent: a greedy heuristic with a little randomness. */
(function (root) {
  const node = typeof module !== 'undefined';
  const DATA = node ? require('./data.js') : root.DATA;
  const { byId } = node ? require('./engine.js') : root.ENGINE;
  const { ATTRS, BUILDINGS } = DATA;

  const CARD_VALUE = {
    captain: 10, baddie: 7, loud: 8, butterfly: 5, spock: 6, sigma: 8, president: 6, nepo: 4,
    bully: 4, mean: 3, gossip: 2, influencer: 4, knowitall: 4, geek: 4, track: 5, horse: 4,
    wrestler: 6, swim: 3.5, daredevil: 3.5, yearbook: 3, disco: 3, boombox: 3, rocker: 4.5,
    mallrat: 3.5, calc: 3.5, breaker: 3.5, paperboy: 3.5, gymbro: 3.5, aerobics: 3.5,
    bmx: 3.5, mixtape: 3.5, perm: 4.5, lucky: 5.5,
    passer: 3.5, labpartner: 4, monitor: 3, bookworm: 4
  };

  function attrValue(p, a) {
    const t = p.attrs;
    if (a === 'brain') return t.brain < 3 ? 3 : 1.6;
    if (a === 'any') return 2.6;
    const low = Math.min(t.brawn, t.beauty, t.banter);
    return t[a] === low ? 2.2 : 1.4;
  }

  function bestAttr(p, amount = 1) {
    const score = a => {
      const t = { ...p.attrs, [a]: p.attrs[a] + amount };
      const sets = Math.min(t.brawn, t.beauty, t.banter) - Math.min(p.attrs.brawn, p.attrs.beauty, p.attrs.banter);
      return sets * 5 + attrValue(p, a);
    };
    return [...ATTRS].sort((a, b) => score(b) - score(a))[0];
  }

  function moveValue(game, p, m, die) {
    let v = 0;
    for (const g of game.gainsFor(p, m, die)) {
      const each = g.attr === 'pop' ? 3 : attrValue(p, g.attr === 'pick' ? 'any' : g.attr);
      v += (g.to === p.i ? 1 : -0.4) * each * g.n;
    }
    if (m.kind === 'skip') return v + (m.k === 2 ? 7 : 0);
    if (BUILDINGS[m.b].slots[m.c].common) v += p.friends.length > 2 ? 1.5 : 0.8;
    const filled = game.board[m.b].filter(x => x !== null).length;
    if (filled === 4) v -= 2; // leaves the bonus for someone else
    return v;
  }

  function cardScore(p, id) {
    const c = byId[id];
    let s = CARD_VALUE[id] || 3.5;
    s -= c.cost * 0.7;
    // Would paying eat into the three brains needed for exams?
    if (c.cost && !['brawn', 'beauty', 'banter'].some(a => p.attrs[a] >= c.cost) && p.attrs.brain - c.cost < 3) s -= 4;
    return s;
  }

  function aiAgent(rng = Math.random) {
    return {
      isAI: true,
      async ask(game, req) {
        const p = game.players[req.player];
        switch (req.type) {
          case 'preroll':
            return req.canTrack && (game.round > 3 || game.skipsLeft() < 3) ? 'track' : 'roll';
          case 'place': {
            const ranked = req.moves
              .map(move => ({ move, v: moveValue(game, p, move, req.die) + rng() * 0.6 }))
              .sort((a, b) => b.v - a.v);
            if (req.canReroll && ranked[0].v < 2.5) return { action: 'reroll' };
            if (req.canNepo && ranked[0].v >= 5) return { action: 'nepo' };
            return { action: 'place', move: ranked[0].move };
          }
          case 'attr': return bestAttr(p, req.amount);
          case 'pay': {
            const spare = a => p.attrs[a] - (a === 'brain' ? 3 : 0);
            return [...req.options].sort((a, b) => spare(b) - spare(a))[0];
          }
          case 'lose':
            return ATTRS.filter(a => p.attrs[a] > 0)
              .sort((a, b) => p.attrs[b] - p.attrs[a])[0];
          case 'buy': {
            const best = req.options.map(id => ({ id, s: cardScore(p, id) })).sort((a, b) => b.s - a.s)[0];
            return best && best.s > 1 ? best.id : null;
          }
          case 'freeFriend':
            return [...req.options].sort((a, b) => (CARD_VALUE[b] || 3.5) - (CARD_VALUE[a] || 3.5))[0];
          case 'common': {
            const weak = req.friends.find(id => !CARD_VALUE[id]);
            if (weak && (game.skips.some(s => s !== null) || req.friends.length > 3)) {
              return { type: 'discard', id: weak };
            }
            return null;
          }
          default: return null;
        }
      }
    };
  }

  if (node) module.exports = { aiAgent };
  else root.AI = { aiAgent };
})(this);
