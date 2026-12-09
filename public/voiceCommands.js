import { COMMAND_DEFAULTS as D } from './commandBus.js';

export const OBJECT_ALIASES = Object.freeze({
  sofa: 'sofa', couch: 'sofa', settee: 'sofa', soda: 'sofa', sofar: 'sofa',
  table: 'table', cable: 'table', stable: 'table',
  lamp: 'lamp', lamb: 'lamp', lap: 'lamp',
});
const NUMBER_WORDS = Object.freeze({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100,
  half: 0.5, quarter: 0.25,
});
const TENS = Object.freeze(['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']);
const ONES = Object.freeze(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']);

export const COLOR_HEX = Object.freeze({
  red: '#c94f4f', blue: '#326b96', green: '#50865b', yellow: '#e7bc46',
  white: '#eeeeee', black: '#303030', purple: '#8559a5', orange: '#d78338',
  brown: '#654321',
});

const DIRECTIONS = Object.freeze({
  left: 'left', right: 'right', write: 'right', rite: 'right',
  up: 'up', down: 'down',
  forward: 'forward', closer: 'forward', nearer: 'forward',
  backward: 'backward', back: 'backward', further: 'backward', farther: 'backward', away: 'backward',
});

export const EXAMPLE_COMMANDS = Object.freeze([
  'select sofa', 'select lamp', 'select table',
  'add sofa', 'add lamp', 'delete table',
  'move left two', 'move the lamp right 1.5', 'move closer',
  'rotate right 45', 'rotate 90 degrees', 'rotate left',
  'make bigger', 'make it 50 percent bigger', 'make smaller by 20 percent',
  'change color to purple',
  'deselect', 'delete selected', 'undo',
  'pause', 'resume',
]);

export function normalizeSpeech(text) {
  return String(text ?? '')
    .toLowerCase()
    .replace(/colour/g, 'color')
    .replace(/\bbackwards\b/g, 'backward')
    .replace(/\bforwards\b/g, 'forward')
    .replace(/(\d)\s*(?:\.|point)\s*(\d)/g, '$1pt$2')
    .replace(/(\d)\s*%/g, '$1 percent')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\b(?:hey|um|uh|please|could|would|you|can|kindly|the|a|an|this|that|object|shape|now|for|me|by|to|towards|toward|of)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function numberAt(words, i) {
  const word = words[i];
  if (word === undefined) return null;

  if (/^\d+pt\d+$/.test(word)) return { value: Number(word.replace('pt', '.')), length: 1 };
  if (/^\d+$/.test(word)) return { value: Number(word), length: 1 };

  const hundreds = word === 'hundred' ? 1
    : (ONES.includes(word) && words[i + 1] === 'hundred' ? NUMBER_WORDS[word] : 0);
  if (hundreds) {
    const used = word === 'hundred' ? 1 : 2;
    const tail = numberAt(words, i + used);
    const extra = tail && Number.isInteger(tail.value) && tail.value < 100 ? tail : null;
    return { value: hundreds * 100 + (extra ? extra.value : 0), length: used + (extra ? extra.length : 0) };
  }

  if (TENS.includes(word) && ONES.includes(words[i + 1])) {
    return { value: NUMBER_WORDS[word] + NUMBER_WORDS[words[i + 1]], length: 2 };
  }
  if (Object.hasOwn(NUMBER_WORDS, word)) return { value: NUMBER_WORDS[word], length: 1 };
  return null;
}

function extractTarget(words) {
  for (let i = 0; i < words.length; i++) {
    if (!Object.hasOwn(OBJECT_ALIASES, words[i])) continue;

    const type = OBJECT_ALIASES[words[i]];
    let end = i + 1;
    let number = 1;
    const next = numberAt(words, i + 1);

    if (next && Number.isInteger(next.value) && next.value >= 1 && next.value <= 9 && next.length === 1) {
      number = next.value;
      end = i + 2;
    }

    return { type, name: number > 1 ? `${type}_${number}` : type, start: i, end };
  }

  return null;
}

function findAmount(words) {
  for (let i = 0; i < words.length; i++) {
    const found = numberAt(words, i);
    if (found) return found.value;
  }
  return null;
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export function parseVoiceCommand(input) {
  const text = normalizeSpeech(input);
  if (!text) return null;

  const words = text.split(' ');
  const target = extractTarget(words);
  const rest = target ? [...words.slice(0, target.start), ...words.slice(target.end)] : words;
  const withTarget = target ? { target: target.name } : {};

  if (/^(undo|go back|revert|undo last|undo change|undo that)$/.test(text)) return { action: 'undo' };
  if (/^(deselect|select none|select nothing|unselect|clear selection|deselect all)$/.test(text)) return { action: 'deselect' };
  if (/^(pause|pause gestures|pause tracking|stop gestures|freeze)$/.test(text)) return { action: 'pause' };
  if (/^(resume|resume gestures|resume tracking|continue|unpause|start gestures)$/.test(text)) return { action: 'resume' };

  if (/^(?:add|create|insert|spawn|put|place|show|make new|create new|add new)\b/.test(text) && target) {
    return { action: 'add', target: target.type };
  }

  if (/^(?:delete|remove|erase|hide|discard|get rid of)\b/.test(text)) {
    if (target) return { action: 'delete', target: target.name };
    if (/\b(?:selected|current)\b/.test(text)) return { action: 'delete', target: null };
    return null;
  }

  if (/^(?:select|choose|pick|focus|highlight|click on|switch to)\b/.test(text) && target) {
    return { action: 'select', target: target.name };
  }

  if (/^(?:make|scale|increase|decrease|resize|enlarge|shrink)\b/.test(text)) {
    const bigger = /\b(?:bigger|larger|increase|enlarge|grow|up)\b/.test(text);
    const smaller = /\b(?:smaller|decrease|shrink|reduce|down)\b/.test(text);

    if (bigger || smaller) {
      const amount = findAmount(rest.filter((w) => w !== 'make'));
      const percent = /\bpercent\b/.test(text) && amount !== null;

      let factor = bigger ? D.scaleUpFactor : D.scaleDownFactor;
      if (percent) {
        const p = clamp(amount, 1, 300) / 100;
        factor = bigger ? 1 + p : Math.max(0.1, 1 - p);
      }
      return { action: 'scale', factor, ...withTarget };
    }
    if (/\b(?:double|twice)\b/.test(text)) return { action: 'scale', factor: 2, ...withTarget };
  }

  if (/^(?:change|set|paint|recolor|color|turn)\b/.test(text)) {
    const color = words.find((word) => Object.hasOwn(COLOR_HEX, word));
    if (color) {
      return { action: 'recolor', color, hex: COLOR_HEX[color], ...withTarget };
    }
  }

  if (/^(?:move|shift|slide|go|nudge|push|pull)\b/.test(text)) {
    const word = rest.find((x) => Object.hasOwn(DIRECTIONS, x));
    if (word) {
      const amount = findAmount(rest);
      return {
        action: 'move',
        direction: DIRECTIONS[word],
        amount: amount === null ? D.moveAmount : clamp(amount, 0.1, 8),
        ...withTarget,
      };
    }
  }

  if (/^(?:rotate|spin|turn)\b/.test(text)) {
    const direction = rest.find((x) =>
      ['left', 'right', 'clockwise', 'counterclockwise', 'anticlockwise', 'write', 'rite'].includes(x));
    const amount = findAmount(rest);
    if (direction || amount !== null) {
      const left = direction === 'left' || direction === 'counterclockwise' || direction === 'anticlockwise';
      return {
        action: 'rotate',
        axis: 'y',
        direction: left ? 'left' : 'right',
        angle: amount === null ? D.rotateDegrees : clamp(amount, 1, 360),
        ...withTarget,
      };
    }
  }

  return null;
}

export function createDuplicateFilter(windowMs = 1000) {
  let lastKey = '';
  let lastTime = 0;

  return (command) => {
    const key = JSON.stringify(command);
    const now = Date.now();
    if (key === lastKey && now - lastTime < windowMs) return true;
    lastKey = key;
    lastTime = now;
    return false;
  };
}
