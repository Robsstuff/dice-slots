# 🎲 Dice Slots: High School '85 📼

An 80s dice allocation game for one player against 2, 3 or 4 computer rivals. Built to fit on a phone screen.

**▶️ Play:** https://robsstuff.github.io/dice-slots/

## 🕹️ How to play

1. 🎲 Roll one die and place it in a matching numbered slot in any of the six buildings. Collect the reward.
2. 🤝 Then befriend one card from the supply of six, paying its cost with that many of any one attribute (some are free). Friends give bonuses all game. The top row of the supply always offers friends costing 2 or less.
3. 👯 Place next to one of your own dice (beside, above or below) for +1 of what that die's square gives.
4. 🎁 Placing the last die in a building earns 3 of its resource.
5. 🛹 No free slot for your number? Take a Skip Class spot. When all three are taken, the game ends.

### 🏁 End game scoring

| Award | Condition | ⭐ |
|---|---|---|
| 📝 Pass exams | Pay 3 🧠 | 10 |
| 🧠 Valedictorian | Most brains | 5 |
| 💪 Sports Scholarship | Most brawn | 5 |
| 💄 Prom King/Queen | Most beauty | 5 |
| 😎 School Captain | Most banter | 5 |
| 🌈 All Rounder | Each set of 💪💄😎 | 5 |

## 📐 Rulings

Choices made where the design notes were open:

- Ties for a "most" award score for everyone tied (but not if nobody has any).
- Exams are paid before the Valedictorian award is counted.
- Know-It-All can move a die up or down one (no wrapping from 6 to 1).
- Track Star rolls three dice once; Team Captain adds one more.
- The Rizz God's "bonus square" is any double-reward slot.
- The Gossip and Mean Girl take effect when gained. Social Butterfly scores at game end.
- Friend costs are one lower than in the design notes.
- If no cheap friend is left for the top row, one moves up from the bottom row; otherwise the space stays empty.
- Common Room: ditch one friend for 2 ⭐, or swap out up to two supply cards, or neither.
- The free-friend Skip Class spot picks from the supply.
- The Quarterback and Exchange Student have no ability yet, so they are not in the deck.

## 🛠️ Development

Plain HTML, CSS and JavaScript with no build step. Open `index.html`, or serve the folder.

```
node test/sim.js
```

plays 4000 computer games to check the rules engine.
