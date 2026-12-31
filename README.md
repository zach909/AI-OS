# AI-OS

An operating system that is completely AI. There are no apps in it, and no AI for each app either: one neural network is the
whole system. It draws every screen, one key at a time, and beside it there is only storage for your files. It works the way a
world model such as Google's Genie does, with text screens in place of video.

```
your key ──> the AI ──> the next screen ──┐
              ^  ^                        │
              │  └── the screen it drew ──┤
 a file is typed in                       │  what you keep is read back off the screen
              │                           v
              └────────────── storage for your files
```

Everything goes in and out through the AI. A key goes to it and nowhere else, and a screen comes only from it. Nobody tells it
which app is open: it sees that on the screen. On the home screen it reads the line you typed, writes under it what it is going to open, and
then draws that. The storage never touches the screen: a file is typed into the AI to be shown.

## Run it

You need Python (only to hand out the files) and a browser. There is nothing to install.

```bash
npm start
```

or, without npm, `python3 -m http.server 8080 --bind 127.0.0.1`. Then open http://127.0.0.1:8080.

On the home screen say what you want: `write a shopping list`, `show my files`, `play noughts and crosses`.
Ctrl-Q or Esc goes home, and Ctrl-S keeps a note (going home keeps it too). The same keys are buttons under the screen, for phones.

## What it was taught to be

| It can be | Learned from | Exam: screens drawn exactly right | Before, with one small network each |
|---|---|---|---|
| home: takes what you say | lessons made for it | 8,941 of 9,000 (99%) | 9,000 |
| notes: one page of writing | lessons made for it | 8,998 of 9,000 (99.9%) | 9,000 |
| files: your kept notes, open and delete | lessons made for it | 8,901 of 9,000 (99%) | 9,000 |
| tic-tac-toe, against a perfect computer | KOS app | 3,990 of 4,000 (99.8%) | 3,934 |
| mahjong solitaire | KOS app | 9,517 of 10,000 (95%) | 9,453 |
| sudoku, one puzzle with hints | KOS app | 8,969 of 10,000 (90%) | 7,400 |

It understood 110 of 113 requests it had never seen.

All 1,840 characters of a screen have to be right to count. In the exam the AI only ever sees its own drawings, so a mistake
stays and also makes the screens after it count as wrong. The exam games were not used for teaching, though many of their screens
also turn up in the lessons. Numbers: `ais/exams.json`.

Played to the end by a test player: tic-tac-toe 40 of 40 games legal and judged right, mahjong 22 of 24 boards cleared, sudoku 14 of
18 filled in right (with hints). The misses are games where it drew something wrong.

## What is still code

The aim is no code at all, only the AI. These things are still decided by `os/system.mjs`:

- which keys mean "go home", "keep this" and "open this", and that a home key keeps your note first
- that backspace at the start of a line is two steps, and that a full line goes on to the next
- fetching the file whose name is marked, deleting it after `y`, and giving a file its name
- checking that a file was drawn right before it can be kept again
- which buttons are shown (`os/apps.mjs`)

Running the network, passing keys in, showing the screen and storing exact file text will always need a little code.

## How it works

- `os/model.mjs` runs the AI: 9.5 million weights in `ais/ai-os.model`. It sees the screen, the key and the key before. One part reads
  pieces of words in every row, two wide layers work out what is going on, and one narrow layer then decides for every place on the screen
  whether it stays, moves in from beside it, is the typed letter, or is a new character.
- `os/system.mjs` carries things between the AI and the storage (`os/storage.mjs`). `os/page.mjs` is the glass and the keys.
- `train/` taught it. The running system does not use it.

## The chat version

This repository also holds a second, separate AI-OS in `aios/`: a language model on top of Kernal OS, used by typing in a terminal.
How to run and test it: [aios/README.md](aios/README.md). The two do not share code or files yet.

## What it cannot do yet

- **It is one AI, but a small one.** It can only be the six things it was taught. It does not make up a new app when you ask for one.
- **It runs in a browser.** It does not start a computer by itself.
- **It remembers only what is on the screen.** An app that keeps something on another page cannot be taught this way yet.
- **It cannot count or do sums.** In sudoku the count of solved puzzles can be wrong, it does not reliably notice that you finished, and `c` (check my mistakes)
  is written at the bottom of the screen but does nothing.
- **Long notes open slowly.** Each letter takes about 25 thousandths of a second, so a full page takes about half a minute to be drawn.
- **There are few puzzles.** Sudoku has one and mahjong has two deals. The hints are remembered, not worked out. The line under
  sudoku also names keys for other puzzles and levels (`n`, `l`); they do nothing yet.
- **Games can still go wrong.** When a screen looks broken, press Start over.
- **A note is one page**, 19 lines of plain English letters. Accents and emoji are left out, and you can only write at the end.
- Files shows your newest 19.

## Teach it again

Needs Node 22 or newer, Python with PyTorch, and for the games a copy of [Kernal OS](https://github.com/zach909/kernal-os), which is only read.
First play the games and write down every key and screen, then make the lessons, then teach:

```bash
mkdir -p recordings
python3 train/record.py tic-tac-toe recordings/tic-tac-toe-lessons.jsonl --kos ../kernal-os --sessions 1000 --keys 100
python3 train/record.py tic-tac-toe recordings/tic-tac-toe-exam.jsonl --kos ../kernal-os --sessions 40 --keys 100 --seed 3
python3 train/record.py mahjong recordings/mahjong-lessons.jsonl --kos ../kernal-os --sessions 400 --keys 250
python3 train/record.py mahjong recordings/mahjong-exam.jsonl --kos ../kernal-os --sessions 40 --keys 250 --seed 3
python3 train/record.py sudoku recordings/sudoku-lessons.jsonl --kos ../kernal-os --sessions 300 --keys 250
python3 train/record.py sudoku recordings/sudoku-exam.jsonl --kos ../kernal-os --sessions 40 --keys 250 --seed 3
```

```bash
node train/lessons.mjs lessons --recordings recordings
```

```bash
python3 train/teach-model.py lessons ais/ai-os.model --minutes 130
```

```bash
node train/exam-model.mjs ais/ai-os.model --recordings recordings
```

The games are KOS apps. `train/record.py` plays the real app the way a person would, and the AI learns from what it wrote down. The home
screen, notes and files are taught by the small programs in `train/teachers.mjs`. To add something, give it a player or a teacher and teach again.

## Test

```bash
npm test
```
