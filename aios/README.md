# AI-OS, the chat version

Run the commands here from the top folder of the repository. The version whose networks draw every screen is in the
[main README](../README.md).

An operating system that is all AI: a generative model and storage for your files.

There are no apps. You type, an expert answers, and the screen you see is generated turn by turn
(the idea behind world models such as Google's Genie, here in text, not video). Underneath is
[Kernal OS (KOS)](https://github.com/zach909/kernal-os), which provides the local model, the
passwords, the audit log and undo.

```
you ── router ── one expert ── screen
                    │
                    └── actions it is allowed ── KOS (password, journal) ── your files
```

## Experts

| Expert | Does | May |
|---|---|---|
| `files` | lists, notes, documents | open, save, add, delete |
| `writer` | letters, stories, editing | open, save, add |
| `apps` | games and interactive programs, drawn as screens | open, save |
| `math` | arithmetic and conversions | nothing |
| `system` | memory, battery, network, security, apps, logs, clock | read only, through KOS services |

An expert cannot use another expert's powers: a game cannot delete your files. All experts run on
one model; what differs is each one's instructions, memory and powers.

## Run it

You need Python 3.11+, a copy of KOS with its password set (`kos setup`), and a model server on this
computer that speaks `/v1/chat/completions`.

With KOS's own model (needs `llama-server` from llama.cpp):

```bash
kos model fetch --size best
```

```bash
kos model start
```

Or point KOS at a server you already run:

```bash
kos ai set --url http://127.0.0.1:8088/v1/chat/completions --model NAME
```

Then:

```bash
KOS_SRC=/path/to/kernal-os bin/aios
```

Files are kept in `~/aios-files` (`--folder` changes it). Inside, `:help` lists the few commands
no AI handles: `:files`, `:show`, `:undo`, `:use EXPERT`, `:experts`, `:new`, `:quit`.
Use these to check what the AI says against what is really there.

## Permissions

The same rules as KOS's own agent: one password to start, one the first time a file is read, and
one for **every** change. After `kos admin on`, KOS asks yes/no instead of the password.
Every change keeps a sealed copy of what was there, so `:undo` (or `kos aiaudit`) reverses it.
Lines in square brackets under an answer come from the system, not the model.

One difference from KOS's agent runner: it never overwrites a file, AI-OS does (and deletes).
It asks each time, shows which file, and keeps the copy for undo.

## The router and the Extension Builder

The aim is to turn each piece into an expert with the Extension Builder from
[my-ai](https://github.com/zach909/my-ai). Measured on 30 requests it had not seen
(`experts/phrases.json`, chance is 6):

| Router | New requests routed correctly |
|---|---|
| Extension Builder network (my-ai at `df41d68`), six setups | 3 to 7 / 30 |
| Local model, no examples | 17 / 30 |
| Local model, shown the training phrases (used now) | 28 / 30 |

Training starts from random values, so runs differ. The builder's best setup recalled only 36 of 60 phrases it was trained on, so AI-OS does not use it
yet. Re-run this when the builder improves (first run `node scripts/build-backend.mjs` in my-ai):

```bash
node builder/measure-router.mjs /path/to/my-ai
```

The six setups were one neuron per expert (16 and 128 dimensions, one or many responses, delta and
random training) and one neuron per phrase (16 and 128); the script runs the two basic ones.

## Limits

- Answers are only as good as the model. Tested with Qwen2.5-1.5B-Instruct: file work, clock, memory
  and simple arithmetic worked; tic-tac-toe drew a broken board and lost track of the game.
- A model can claim something it did not do. Trust the bracketed lines and `:show`.
- Tested on ordinary Linux with `KOS_ROOT` pointing at a scratch folder and a stand-in model server.
  Not tried on a booted KOS image, on real hardware, or with `llama-server`.
- On a 4-core CPU without a prompt cache, choosing the expert took about 5 seconds.
- AI-OS runs on KOS; it does not boot by itself.
- `kos aios` in KOS is something else (it forwards to the my-ai engine). This project does not change it.

## Test

```bash
KOS_SRC=/path/to/kernal-os python3 -m unittest discover -s tests -t .
```
