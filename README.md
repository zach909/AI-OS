# AI-OS

An operating system that is completely AI. There are no app programs in it: neural networks draw every screen, one key at a
time, and beside them there is only storage for your files. It works the way a world model such as Google's Genie does, with
text screens in place of video.

```
your key ──> network of the open app ──> the next screen
                     ^        │
     a file is typed in       what you keep is read back off the screen the network drew
                     │        v
                  storage for your files
```

Everything goes in and out through the AI. A key goes to a network and nowhere else, a screen comes only from a network, and
the storage never touches the screen: a file is typed into a network to be shown.

## Run it

You need Python (only to hand out the files) and a browser. There is nothing to install.

```bash
npm start
```

or, without npm, `python3 -m http.server 8080 --bind 127.0.0.1`. Then open http://127.0.0.1:8080.

On the home screen say what you want: `write a shopping list`, `show my files`, `play noughts and crosses`.
Ctrl-Q or Esc goes home, and Ctrl-S keeps a note (going home keeps it too). The same keys are buttons under the screen, for phones.

## What is on it

| AI | What it does | Learned from | Exam: screens drawn exactly right |
|---|---|---|---|
| home | takes what you say | lessons made for it | 9,000 of 9,000 |
| reader | picks the app from what you said | phrases | 74 of 75 phrases it had not seen |
| notes | one page of writing | lessons made for it | 9,000 of 9,000 |
| files | your kept notes: open, delete | lessons made for it | 9,000 of 9,000 |
| tic-tac-toe | against a perfect computer | KOS app | 3,934 of 4,000 (98%) |
| mahjong | solitaire | KOS app | 9,453 of 10,000 (95%) |
| sudoku | one puzzle, with hints | KOS app | 7,400 of 10,000 (74%) |

All 1,840 characters of a screen have to be right to count. In the exam a network only ever sees its own drawings, so a mistake
stays and also makes the screens after it count as wrong. The exam sessions were not used for teaching, though in the small games many of their screens also turn up in the lessons.
Numbers: `ais/exams.json`.

Played to the end by a test player: tic-tac-toe 40 of 40 games legal and judged right, mahjong 20 of 24 boards cleared, sudoku 16 of
18 filled in right (with hints). The misses are games where the network drew something wrong.

## How it works

- `os/world.mjs` runs an app's network. It sees the screen, the key and the key before, and says for every place on the
  screen whether it stays, moves in from beside it, is the typed letter, or is a new character.
- `os/reader.mjs` is the network that reads what you asked for, off the line the home screen drew.
- `os/system.mjs` carries things between the networks and the storage (`os/storage.mjs`). `os/page.mjs` is the glass and the keys.
- `ais/` holds the networks. `train/` made them. The running system does not use it.

## The chat version

This repository also holds a second, separate AI-OS in `aios/`: a language model on top of Kernal OS, used by typing in a terminal.
How to run and test it: [aios/README.md](aios/README.md). The two do not share code or files yet.

## What it cannot do yet

- **It is five apps, not one big model.** Each app is a small network of its own, and another one picks between them.
- **It runs in a browser.** It does not start a computer by itself.
- **A network remembers only what is on the screen.** An app that keeps something on another page cannot be converted this way yet.
- **It cannot count or do sums.** Sudoku does not notice that you finished. In sudoku, `c` (check my mistakes) is written at the bottom of the screen but does nothing, and
  a tic-tac-toe score goes wrong after about 30 games.
- **There are few puzzles.** Sudoku has one and mahjong has two deals. The hints are remembered, not worked out. The line under
  sudoku also names keys for other puzzles and levels (`n`, `l`); they do nothing yet.
- **Games can still go wrong.** When a screen looks broken, press Start over.
- **A note is one page**, 19 lines of plain English letters. Accents and emoji are left out, and you can only write at the end.
- Files shows your newest 19.

## Make the networks again

Needs Node 22 or newer, and for the games a copy of [Kernal OS](https://github.com/zach909/kernal-os), which is only read.

```bash
node train/teach-reader.mjs
```

```bash
node train/teach-own.mjs notes --minutes 10
```

```bash
node train/teach-kos.mjs tic-tac-toe --kos ../kernal-os --sessions 1000 --minutes 14
```

```bash
node train/teach-kos.mjs mahjong --kos ../kernal-os --sessions 400 --keys 250 --neurons 192 --rounds 250 --rate 0.001 --minutes 15
```

```bash
node train/teach-kos.mjs sudoku --kos ../kernal-os --sessions 300 --keys 250 --rate 0.0012
```

The games are KOS apps. `train/record.py` plays the real app and writes down each key and screen, and a network learns from
that. To add another, give it a player there that plays the way a person would: a chess network taught from random keys had
never been shown one legal move.

## Test

```bash
npm test
```
