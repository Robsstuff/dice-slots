/* Computer opponent: a greedy heuristic with a little randomness. */
(function (root) {
  const node = typeof module !== 'undefined';
  const DATA = node ? require('./data.js') : root.DATA;
  const { byId } = node ? require('./engine.js') : root.ENGINE;
  const { ATTRS, BUILDINGS } = DATA;

  // Which buildings each friend rewards.
  const LOVES = {
    class: ['passer'], library: ['nerd'], common: ['pet', 'horse'], gym: ['mathlete', 'cheer'],
    bathroom: ['drama', 'vape', 'swim'], courtyard: ['gleek']
  };
  const CARD_VALUE = {
    captain: 10, baddie: 7, loud: 8, butterfly: 5, spock: 6, sigma: 8, president: 6, nepo: 4,
    bully: 4, mean: 3, gossip: 2, influencer: 4, knowitall: 4, geek: 4, track: 5, horse: 4,
    wrestler: 6, swim: 3.5, daredevil: 3.5, yearbook: 3, disco: 3, boombox: 3, rocker: 4.5,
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

  function moveValue(game, p, m) {
    if (m.kind === 'skip') return m.k === 2 ? 7 : m.k === 1 ? 5 : 1;
    const b = BUILDINGS[m.b];
    const slot = b.slots[m.c];
    let v = slot.common ? (p.friends.length > 2 ? 1.5 : 0.8) : attrValue(p, slot.attr) * slot.n;
    v += (LOVES[b.id] || []).filter(id => game.has(p, id)).length * 2.5;
    if (slot.n > 1 && game.has(p, 'rizz')) v += 2;
    const filled = game.board[m.b].filter(x => x !== null).length;
    if (filled === 0 && game.has(p, 'sigma')) v += 7;
    if (filled === 5) v += attrValue(p, b.bonus.attr) * b.bonus.n + (game.has(p, 'geek') ? 4 : 0);
    if (filled === 4) v -= 0.8; // leaves the bonus for someone else
    return v;
  }

  function cardScore(p, id) {
    const c = byId[id];
    let s = CARD_VALUE[id] || 3.5;
    s -= c.cost * 0.7;
    if (c.attr === 'brain' && c.cost && p.attrs.brain - c.cost < 3) s -= 4;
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
              .map(move => ({ move, v: moveValue(game, p, move) + rng() * 0.6 }))
              .sort((a, b) => b.v - a.v);
            if (req.canReroll && ranked[0].v < 2.5) return { action: 'reroll' };
            if (req.canNepo && ranked[0].v >= 5) return { action: 'nepo' };
            return { action: 'place', move: ranked[0].move };
          }
          case 'attr': return bestAttr(p, req.amount);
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
