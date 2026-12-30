/* Game data, taken from the design spreadsheet. */
(function (root) {
  const ATTRS = ['brain', 'brawn', 'beauty', 'banter'];
  const ICON = { brain: '🧠', brawn: '💪', beauty: '💄', banter: '😎', pop: '⭐', any: '🌈' };

  const sq = (attr, n) => ({ attr, n });
  const common = () => ({ common: true });

  const BUILDINGS = [
    { id: 'class', name: 'Class', icon: '📚', bonus: sq('brain', 3),
      slots: [sq('brain', 1), sq('brain', 1), sq('brain', 1), sq('brain', 1), sq('brain', 2), sq('brain', 1)] },
    { id: 'gym', name: 'Gym', icon: '🏋️', bonus: sq('brawn', 3),
      slots: [sq('brawn', 1), sq('brawn', 1), sq('brawn', 1), sq('brawn', 2), sq('brawn', 1), sq('brawn', 1)] },
    { id: 'courtyard', name: 'Courtyard', icon: '🌳', bonus: sq('banter', 3),
      slots: [sq('banter', 1), sq('banter', 1), sq('banter', 2), sq('banter', 1), sq('banter', 1), sq('banter', 1)] },
    { id: 'bathroom', name: 'Bathroom', icon: '🚽', bonus: sq('beauty', 3),
      slots: [sq('beauty', 1), sq('beauty', 2), sq('beauty', 1), sq('beauty', 1), sq('beauty', 1), sq('beauty', 1)] },
    { id: 'library', name: 'Library', icon: '📖', bonus: sq('brain', 3),
      slots: [sq('brain', 2), sq('brain', 1), sq('brawn', 1), sq('banter', 1), sq('beauty', 1), sq('any', 1)] },
    { id: 'common', name: 'Common', icon: '🛋️', bonus: sq('brain', 3),
      slots: [common(), common(), common(), common(), common(), common()] }
  ];

  const SKIPS = [
    { id: 0, label: '+1 ⭐', text: '+1 Popularity' },
    { id: 1, label: '+2 🌈', text: '+2 of any attribute' },
    { id: 2, label: 'Free 🤝', text: 'Gain a friend from the supply for free' }
  ];

  const f = (id, name, icon, cost, attr, text) => ({ id, name, icon, cost, attr, text });
  const FRIENDS = [
    f('nerd', 'Nerd', '🤓', 0, 'brain', 'Gain a Brain when you use the Library.'),
    f('pet', "Teacher's Pet", '🍎', 0, 'brain', 'Gain a Brain when you use the Common Room.'),
    f('knowitall', 'Know-It-All', '☝️', 1, 'brain', 'Change the value of your die by 1.'),
    f('geek', 'Geek', '👾', 2, 'brain', 'Gain 2 Popularity when you complete a building.'),
    f('spock', 'The Spock', '🖖', 3, 'brain', 'Gain an attribute of your choice when any player rolls a 6.'),
    f('mathlete', 'The Mathlete', '🧮', 0, 'brain', 'Gain a Brain when you use the Gym.'),
    f('passer', 'Note Passer', '✉️', 0, 'brain', 'Gain a Banter when you use Class.'),
    f('labpartner', 'Lab Partner', '🔬', 1, 'brain', 'Gain a Brain when another player uses Class.'),
    f('monitor', 'Hall Monitor', '🚸', 1, 'brain', 'Gain 1 Popularity when another player skips class.'),
    f('bookworm', 'The Bookworm', '🐛', 3, 'brain', 'At game end, passing exams earns you 5 extra Popularity.'),

    f('jock', 'Jock', '🏈', 0, 'brawn', 'Gain a Brawn when you roll a six.'),
    f('wrestler', 'The Wrestler', '🤼', 1, 'brawn', 'Gain 2 Brawn when you place beside another player in a building.'),
    f('swim', 'Swim Captain', '🏊', 1, 'brawn', 'Gain a Brawn when you use the Bathroom.'),
    f('daredevil', 'The Daredevil', '🧗', 3, 'brawn', 'Gain 3 Popularity when you take a skip spot.'),
    f('sigma', 'The Sigma', '🗿', 0, 'brawn', 'Gain 3 of one attribute when you are first into a building.'),
    f('track', 'Track Star', '👟', 2, 'brawn', 'Once per game, roll and place three dice on your turn.'),
    f('bully', 'Bully', '😈', 2, 'brawn', 'When you gain this friend, take a Brain from each player.'),
    f('captain', 'Team Captain', '🏆', 4, 'brawn', 'Roll and place an additional die each turn.'),
    f('horse', 'The Horse Girl', '🐴', 2, 'brawn', 'Gain any attribute when you use the Common Room.'),

    f('cheer', 'Cheerleader', '📣', 0, 'beauty', 'Gain a Beauty when you use the Gym.'),
    f('yearbook', 'Yearbook Editor', '📸', 1, 'beauty', 'Gain 1 Popularity when you complete a building.'),
    f('disco', 'Disco Diva', '🪩', 3, 'beauty', 'At game end, gain 3 Popularity if you have the most friends.'),
    f('drama', 'Drama Queen', '🎭', 0, 'beauty', 'Gain a Banter when you use the Bathroom.'),
    f('mean', 'Mean Girl', '💅', 1, 'beauty', 'When gained, each other player discards one attribute.'),
    f('influencer', 'The Influencer', '🤳', 2, 'beauty', 'You may reroll your dice once per turn.'),
    f('gossip', 'The Gossip', '🗣️', 2, 'beauty', 'When gained, other players lose 1 Popularity per friend they have with a Brain cost.'),
    f('baddie', 'The Baddie', '👠', 4, 'beauty', 'Gain 1 Popularity at the start of each round.'),
    f('pleaser', 'People Pleaser', '🥺', 2, 'beauty', 'Once per turn, swap 1 attribute for another.'),

    f('clown', 'Class Clown', '🤡', 0, 'banter', 'Gain a Banter when you roll a one.'),
    f('boombox', 'Boombox Benny', '📻', 0, 'banter', 'Gain a Banter when you roll a 3.'),
    f('rocker', 'Garage Rocker', '🎸', 3, 'banter', 'At game end, gain 1 Popularity for each building you have a die in.'),
    f('rizz', 'The Rizz God', '😏', 0, 'banter', 'Gain a Brain when you use a bonus (double) square.'),
    f('butterfly', 'Social Butterfly', '🦋', 3, 'banter', 'At game end, gain 1 Popularity for each friend.'),
    f('nepo', 'The Nepo Baby', '🍼', 2, 'banter', 'Once per game, double the attributes you collect this turn.'),
    f('president', 'Class President', '🎓', 2, 'banter', 'You may place your die on any empty square.'),
    f('vape', 'Vape Dealer', '💨', 1, 'banter', 'Gain one of each attribute when the Bathroom is completed.'),
    f('gleek', 'The Gleek', '🎤', 0, 'banter', 'Gain a Brain when you use the Courtyard.'),
    f('loud', 'The Loud Mouth', '📢', 2, 'banter', 'Gain a Brain each time you place a die.')
  ];

  const DATA = { ATTRS, ICON, BUILDINGS, SKIPS, FRIENDS };
  if (typeof module !== 'undefined') module.exports = DATA;
  else root.DATA = DATA;
})(this);
