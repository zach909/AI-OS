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

Everything goes in and out through the AI. For every key it answers three things: the next screen, what to do now (wait, press a key
itself, or have the storage do something with a part of the screen it points at), and which buttons fit. Nobody tells it which app is
open: it sees that on the screen. On the home screen it reads the line you typed, writes under it what it is going to open, and does that.
The storage never touches the screen while you write: a file is typed into the AI to be shown.

## Run it

You need Python (only to hand out the files) and a browser. There is nothing to install. To start a computer with it instead, see the next part.

```bash
npm start
```

or, without npm, `python3 -m http.server 8080 --bind 127.0.0.1`. Then open http://127.0.0.1:8080.

On the home screen say what you want: `write a shopping list`, `show my files`, `play noughts and crosses`.
Ctrl-Q or Esc goes home, and Ctrl-S keeps a note (going home keeps it too). The same keys are buttons under the screen, for phones.

## Start a PC with it

AI-OS can also be the only thing on the computer: no browser, and no Windows, macOS or desktop underneath. The PC starts from a USB stick, and the
first screen you see is the one the AI draws.

```bash
pc/build.sh
```

makes `pc/out/ai-os.img` (on Ubuntu 24.04; the file says what to install first). Write it to a USB stick of 1 GB or more with
[balenaEtcher](https://etcher.balena.io) or Rufus. **That erases the stick**, not the computer. Then start the PC from the stick: usually F12, F2 or Esc
right after switching on. It needs a 64-bit Intel or AMD PC with 2 GB of memory. Take the stick out and the PC is as it was: AI-OS opens no other disk.

Your files are on the stick. Say `show my files`, and before them stand three pages that are the computer itself:

| Page | What goes into the AI |
|---|---|
| This computer | CPU, RAM, battery, and whether there is wifi and a camera |
| Wifi | the networks near you and how strong they are |
| Camera | one picture, taken when you open the page, as 48 by 18 letters from dark `i` to light `m` |

Each is typed into the AI and drawn by it, like a file. At the end of This computer you can write `wifi off`, `wifi on`, `cpu slow`, `cpu fast`,
`restart` or `turn off` and keep it (Ctrl-S). It is read back off the screen the AI drew, and then done. The power button keeps your note and turns the PC off.

What is under the AI is the Linux kernel, node to run the network, and four small files in `pc/`: `hands.c` (keys, mouse, touch, camera), `glass.mjs`
(dots on the screen), `machine.mjs` (the three pages and what they can do) and `main.mjs`, which joins them. `os/` and `ais/` are the same as in the browser.

What it cannot do on a PC yet:

- It has been tried on pretend PCs (`python3 pc/try.py`), not on a real one yet.
- It sees wifi but does not join it, and nothing in AI-OS uses the internet.
- The AI copies what the hardware says and passes on what you write. It does not yet decide anything from it.
- The keyboard is read as a US one. There is no sound. Cameras built in without USB inside, as in some new laptops, and Macs with Apple chips do not work.

## What it was taught to be

| It can be | Learned from | Exam: screens and buttons exactly right |
|---|---|---|
| home: takes what you say | lessons made for it | 9,060 of 9,060 (100%) |
| notes: one page of writing | lessons made for it | 8,791 of 9,060 (97%) |
| files: your kept notes, open and delete | lessons made for it | 8,366 of 9,060 (92%) |
| tic-tac-toe, against a perfect computer | KOS app | 3,995 of 4,000 (99.9%) |
| mahjong solitaire | KOS app | 9,948 of 10,000 (99%) |
| sudoku, one puzzle with hints | KOS app | 9,117 of 10,000 (91%) |

All 1,840 characters of a screen have to be right to count (for home, notes and files the buttons too). The AI only ever sees its own drawings,
so a mistake stays and also makes the screens after it count as wrong. The exam games were not used for teaching, though many of their
screens also turn up in the lessons. Numbers: `ais/exams.json`.

- **Requests:** it understood 107 of 113 it had never seen.
- **Whole days** of asking, writing, keeping, opening and deleting, made up at random: after 279 of 300 (93%) the files were exactly what they
  should be. That is one spoiled day in about 8,000 keys. No file went missing, but in most of those days a letter or a line break was wrong, and in
  several a piece of a line, once several lines, was lost.
- **Whole games** by a test player: tic-tac-toe 40 of 40 legal and judged right, mahjong 21 of 24 boards cleared, sudoku 18 of 18 filled in right (with hints).

## What is code and what is not

`os/system.mjs` is a carrier of about 50 lines. It does not know that there are apps, files, tools or special keys: it gives the AI a key, shows the screen
it drew, and does the one thing the AI says next. All of this is decided by the AI:

- what every key means, also Enter, Esc, Ctrl-S and backspace at the start of a line
- which app to open, and that going home keeps your note or your game first
- when files are listed, read, checked, kept or taken away, which one, and which line gives a file its name
- which buttons are shown

The rest is tools that the AI uses, and each of them can be taken out and an AI put in its place. The file tools are in `os/tools.mjs`, one
function each: list, new, read, check, save, remove, leave, resume. They get plain data, give back keys for the AI to press, and
remember nothing themselves. The judgements in them are functions of their own too. To swap one: `tools(store, { nameFor: another })`.
A test does this with every file tool, with stand-ins and not yet with an AI.

What code still decides or does, and what an AI could take over, easiest first:

| Still code | Could an AI do it? |
|---|---|
| `hear`: which key press is which key (Ctrl+S, curly quotes) | Yes, with more lessons of the kind it already has. |
| `nameFor`: a second "list" becomes "list 2" | Yes, if it is shown the names that are taken. |
| `order`, `outdated`: newest 19 files first, the last 20 removed ones stay | Yes, but a wrong answer hides or loses a file. |
| the page: letters, colours, the line under the screen | Yes, by an AI that draws pictures instead of letters. That is a much bigger AI. |
| `sameText`: never save over a file that was drawn wrongly | Better not yet. It is what catches the AI's own mistakes. |
| the store: holding files exactly | Not without losing letters now and then. |
| `os/model.mjs`, `os/places.c`: running the AI, and `os/system.mjs`: carrying its wishes to the tools | No. Something has to run the AI. |

## How it works

The AI has 9.8 million weights, in `ais/ai-os.model`. It sees the screen, the key and the key before. One part reads pieces of words in every
row, and two wide layers work out what is going on. From that come the act and the buttons, and one narrow layer decides for every place on the screen
whether it stays, moves in from beside it, is the typed letter, or is a new character. A key takes about 2 thousandths of a second.

`train/` taught it. The running system does not use it.

## The chat version

This repository also holds a second, separate AI-OS in `aios/`: a language model on top of Kernal OS, used by typing in a terminal.
How to run and test it: [aios/README.md](aios/README.md). The two do not share code or files yet.

## What it cannot do yet

- **It is one AI, but a small one.** It can only be the six things it was taught. It does not make up a new app when you ask for one.
- **It remembers only what is on the screen.** An app that keeps something on another page cannot be taught this way yet.
- **It cannot count or do sums.** In sudoku the count of solved puzzles can be wrong, it does not reliably notice that you finished, and `c` (check my mistakes)
  is written at the bottom of the screen but does nothing.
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
python3 train/teach-model.py lessons ais/ai-os.model --minutes 240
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
