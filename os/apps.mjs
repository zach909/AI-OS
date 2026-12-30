/** What is on this AI-OS. Each app is one network, ais/NAME.world. `keys` are the buttons shown for people without a keyboard. */
export const APPS = {
  home: { title: 'Home', keys: [['Go', 'enter'], ['⌫', 'backspace']], types: true },
  notes: { title: 'Notes', keys: [['Keep it', 'ctrl-s'], ['New line', 'enter'], ['⌫', 'backspace']], types: true },
  files: { title: 'Files', keys: [['↑', 'up'], ['↓', 'down'], ['Open', 'enter'], ['Delete', 'd'], ['Yes', 'y'], ['No', 'n']] },
  'tic-tac-toe': { title: 'Tic-tac-toe', keys: [...'123456789'].map((k) => [k, k]).concat([['New game', 'n']]), resumes: true },
  sudoku: { title: 'Sudoku', keys: [['←', 'left'], ['↑', 'up'], ['↓', 'down'], ['→', 'right'], ...[...'123456789'].map((k) => [k, k]), ['Clear', '0'], ['Hint', 'h']], resumes: true },
  mahjong: { title: 'Mahjong', keys: [['←', 'left'], ['↑', 'up'], ['↓', 'down'], ['→', 'right'], ['Pick', ' '], ['Hint', 'h'], ['New deal', 'n']], resumes: true },
};
