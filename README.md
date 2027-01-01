# AI-OS

An operating system that is completely AI. There are no apps in it, and no AI for each app either: one neural network is the
whole system. It draws every dot of every screen, one key at a time, and beside it there is only storage for your files. It works the way a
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
open: it sees that on the screen. On the home screen it reads the line you typed, decides what you mean, and does that.
The storage never touches the screen while you write: a file is typed into the AI to be shown.

## Run it

You need Python (only to hand out the files) and a browser. There is nothing to install. To start a computer with it instead, see the next part.

```bash
npm start
```

or, without npm, `python3 -m http.server 8080 --bind 127.0.0.1`. Then open http://127.0.0.1:8080.

On the home screen say what you want: `write a shopping list`, `show my files`, `play noughts and crosses`.
Ctrl-Q or Esc goes home, and Ctrl-S keeps a note (going home keeps it too). The same keys are buttons in the picture, for mouse and phone.

You can also talk to it about the computer itself. It decides what you mean and what to answer; nothing in the code looks for words.

| You say, in your own words | It does |
|---|---|
| `turn off the computer`, `restart` | asks first, and then does it |
| `turn the wifi off`, `turn on the wifi`, `make it faster`, `save power` | does it |
| `how full is the battery`, `do i need to charge`, `how full is the memory`, `how busy is the processor`, `how many cores`, `why is it so slow`, `am i online` | answers from the readings |
| `how is my computer`, `show the wifi networks` | opens that page |
| `open the camera` | takes one picture and draws what it sees. In a browser, the browser asks you first. No picture is kept |

A browser does not let a page turn off a computer or its wifi, and hides some of the readings. There it says `I cannot do that here.` or `I cannot see that here.`

## Start a PC with it

AI-OS can also be the only thing on the computer: no browser, and no Windows, macOS or desktop underneath. The PC starts from a USB stick, and the
first screen you see is the one the AI draws. Every dot of it, as in the browser.

```bash
pc/build.sh
```

makes `pc/out/ai-os.img` (on Ubuntu 24.04; the file says what to install first). Write it to a USB stick of 1 GB or more with
[balenaEtcher](https://etcher.balena.io) or Rufus. **That erases the stick**, not the computer. Then start the PC from the stick: usually F12, F2 or Esc
right after switching on. It needs a 64-bit Intel or AMD PC with 2 GB of memory. Take the stick out and the PC is as it was: AI-OS opens no other disk.

Your files are on the stick. Say `show my files`, and before them stand two pages that are the computer itself:

| Page | What goes into the AI |
|---|---|
| This computer | CPU, RAM, battery, and whether there is wifi and a camera |
| Wifi | the networks near you and how strong they are |

Each is typed into the AI and drawn by it, like a file. At the end of This computer you can write `wifi off`, `wifi on`, `cpu slow`, `cpu fast`,
`restart` or `turn off` and keep it (Ctrl-S). It is read back off the screen the AI drew, and then done. The power button keeps your note and turns the PC off.

What is under the AI is the Linux kernel, node to run the network, and four small files in `pc/`: `hands.c` (keys, mouse, touch, camera), `glass.mjs`
(puts the AI's picture on the screen), `machine.mjs` (the two pages, the camera, and what can be done to the computer) and `main.mjs`, which joins them. `os/` and `ais/` are the same as in the browser.

What it cannot do on a PC yet:

- It has been tried on pretend PCs (`python3 pc/try.py`), not on a real one yet.
- It sees wifi but does not join it, and nothing in AI-OS uses the internet.
- On a PC the AI can turn the computer off, the wifi off and on, and change its speed, and all readings above are there. Some PCs do not let their speed be changed.
- The keyboard is read as a US one. There is no sound. Cameras built in without USB inside, as in some new laptops, and Macs with Apple chips do not work.

## What it was taught to be

| It can be | Learned from | Exam: screens and buttons exactly right |
|---|---|---|
| home: takes what you say | lessons made for it | 9,009 of 9,060 (99%) |
| notes: one page of writing | lessons made for it | 8,469 of 9,060 (93%) |
| files: your kept notes, open and delete | lessons made for it | 8,535 of 9,060 (94%) |
| tic-tac-toe, against a perfect computer | KOS app | 3,694 of 4,000 (92%) |
| mahjong solitaire | KOS app | 9,777 of 10,000 (97%) |
| sudoku, one puzzle with hints | KOS app | 9,492 of 10,000 (94%) |

All 1,840 characters of a screen have to be right to count (for home, notes and files the buttons too). The AI only ever sees its own drawings,
so a mistake stays and also makes the screens after it count as wrong. The exam games were not used for teaching, though many of their
screens also turn up in the lessons. Numbers: `ais/exams.json`.

- **Requests:** it understood 205 of 213 kept out of the lessons, and 67 of 72 in a second list written later. When it is wrong
  it mostly says that it cannot do it, or opens the wrong thing, but "do not use much power" made the computer faster. `turn off` and `restart` always ask first.
- **Whole days** of asking, writing, keeping, opening and deleting, made up at random: after 283 of 300 (94%) the files were exactly what they
  should be. In the others some letters or a piece of a line were wrong or lost.
- **Real English:** 32 of 40 pages were typed, kept, opened, added to and kept again without a mistake (`--part prose`, with the text of the GPL).
  The lessons are made-up lines, so this is new to it. For these two exams the AI saw only the picture it drew itself.
- **What the new things cost:** the version before this one only had to learn home, notes, files and games, and got 97% of the days and 39 of the 40 pages right.
  One more round with mostly notes, and an average of the last rounds, did not bring that back. More weights probably would (a guess).
- **Whole games** by a test player: tic-tac-toe 40 of 40 legal and judged right, mahjong 23 of 24 boards cleared, sudoku 18 of 18 filled in right (with hints).

## What is code and what is not

`os/system.mjs` is a carrier of about 50 lines. It does not know that there are apps, files, tools or special keys: it gives the AI a key, shows the screen
it drew, and does the one thing the AI says next. All of this is decided by the AI:

- what you mean by the line you typed, what to do about it, and the answer to give from the readings
- what every key means, also Enter, Esc, Ctrl-S and backspace at the start of a line
- which app to open, and that going home keeps your note or your game first
- when files are listed, read, checked, kept or taken away, which one, and which line gives a file its name
- which buttons are shown, and what a tap on one means
- every dot of the picture: letters, colours, buttons and the line about the device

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
| `os/page.mjs`: puts the finished picture on the screen, passes on keys, taps and what the browser says of the device | The drawing is done by the AI now. Something still has to light the dots. |
| `sameText`: never save over a file that was drawn wrongly | Better not yet. It is what catches the AI's own mistakes. |
| the store: holding files exactly | Not without losing letters now and then. |
| `os/model.mjs`, `os/places.c`: running the AI, and `os/system.mjs`: carrying its wishes to the tools | No. Something has to run the AI. |

## How it works

The AI has 10.3 million weights, in `ais/ai-os.model`. It sees the screen, the key and the key before. One part reads pieces of words in every
row, and two wide layers work out what is going on. From that come the act and the buttons, and one narrow layer decides for every place on the screen
whether it stays, moves in from beside it, is the typed letter, or is a new character. Working that out takes about 2 thousandths of a second a key, and drawing and reading the picture about 10 more.

**The picture** is drawn by a second, small part with 1.3 million weights, in `ais/ai-os.sight` (`os/sight.mjs`). It has a hand, an eye and a sense of touch.
The hand turns what the AI decided into 960 by 792 dots. There is no font and no drawing in the code: the shape of every letter is in the weights. The eye reads the
picture back, and **that picture is all the AI remembers of the screen**. Touch reads what stands around the place you tap and says which key it means.
The line at the bottom is drawn by it too, from what it is told of the device: online or not, RAM, processor, battery, wifi, and dark mode.

**The camera** goes into the hand as it is: 288 by 216 greys. Where a picture belongs, the AI puts a sign that means picture, and there the hand lets the camera
through, in its own colours. No code puts the picture on the screen. It draws what it sees, but it does not know what it is looking at.

**What you say** takes it two or three steps. It reads your line and decides what you mean (`ask-battery`), looks at the readings and decides on an answer (`say-63`), and writes it.

`train/` taught it. The running system does not use it.

## The chat version

This repository also holds a second, separate AI-OS in `aios/`: a language model on top of Kernal OS, used by typing in a terminal.
How to run and test it: [aios/README.md](aios/README.md). The two do not share code or files yet.

## What it cannot do yet

- **It is one AI, but a small one.** It can only be the things it was taught. It does not make up a new app when you ask for one.
- **The picture is made of letters.** It draws every dot, but on a grid of 80 by 33 places, and thinks in letters in between. It cannot draw a photo or a new kind of
  picture. An AI that imagines whole screens freely, as Genie does, is far bigger: [NeuralOS](https://arxiv.org/abs/2507.08800), which does this for a small Ubuntu desktop,
  has about 2.5 billion weights (more than 200 times as many), took about 23,000 hours of the fastest graphics cards to teach, and gets fine typing wrong.
- **It does not understand what the camera shows**, only draws it: in grey, one picture at a time. A browser does not say how busy the processor is or which wifi you are on.
- **On a phone the picture is wider than the screen**, so you have to scroll sideways.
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
python3 train/teach-model.py lessons ais/ai-os.model --minutes 240 --quick 4
python3 train/teach-model.py lessons ais/ai-os.model --minutes 90 --rate 0.0005 --resume ais/ai-os.model.pt
```

The second round lets each key go of the readings it does not need. Otherwise the level of the battery can disturb a game.

```bash
node train/exam-model.mjs ais/ai-os.model --recordings recordings
```

The part that draws and sees learns in about 20 minutes, from a font:

```bash
node train/sight-lessons.mjs ais/ai-os.model > buttons.json
python3 train/teach-sight.py buttons.json ais/ai-os.sight --minutes 20
```

The games are KOS apps. `train/record.py` plays the real app the way a person would, and the AI learns from what it wrote down. The home
screen, notes and files are taught by the small programs in `train/teachers.mjs`. To add something, give it a player or a teacher and teach again.

## Test

```bash
npm test
```
