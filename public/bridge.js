// Bridge between the Talk & Gesture controls and the embedded 3D editor.
//
// Right hand: aim with the palm, pinch to select and grab, move to drag.
//   left/right = X, hand toward/away from the webcam = depth (Z), up/down = height (Y).
// Pinch on empty space (a quick tap) deselects. A quick pinch over Add, Delete
// or Undo presses that button. There is no double pinch.
const frame = document.getElementById('editor-frame');
const mount = document.getElementById('threejs-mount');

// ---- Tuning ----
const ROT_STEP = 0.04;
const ROT_DEGREES = 15;
const ORBIT_SPEED = 3;
const MAX_STEPS = 3;
const CURSOR_MARGIN = 0.12;
const TAP_MAX_MS = 700;
const TAP_MAX_TRAVEL = 0.05;   // cursor travel (0-1) still counted as a tap
const RING_MIN = 16;   // ring size in px when fully pinched
const RING_MAX = 46;   // ring size in px with an open hand
const DIR = { left: 'left', right: 'right', away: 'backward', toward: 'forward' };
// The finger cursor may only press these editor buttons.
const UI_SELECTOR = '[data-add], #delete-object, #undo-action';

// ---- Cursor ----
const style = document.createElement('style');
style.textContent = `
#gesture-cursor{position:absolute;left:0;top:0;width:var(--ring,40px);height:var(--ring,40px);border-radius:50%;
  border:2px solid #5CE1E6;background:rgba(92,225,230,.08);box-shadow:0 0 14px rgba(92,225,230,.5);
  transform:translate(-50%,-50%);pointer-events:none;z-index:5;display:none;
  transition:width .08s,height .08s,border-color .15s,background .15s,box-shadow .15s}
#gesture-cursor::after{content:'';position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;
  border-radius:50%;background:#5CE1E6;transition:background .15s}
#gesture-cursor.over{border-color:#E6ECF7;box-shadow:0 0 16px rgba(230,236,247,.6)}
#gesture-cursor.over::after{background:#E6ECF7}
#gesture-cursor.down{background:rgba(92,225,230,.25);border-color:#22c55e;box-shadow:0 0 18px rgba(34,197,94,.7)}
#gesture-cursor.down::after{background:#22c55e}
`;
document.head.appendChild(style);

const cursor = document.createElement('div');
cursor.id = 'gesture-cursor';
if (mount) mount.appendChild(cursor);

// The ring tightens as the pinch ratio drops.
window.addEventListener('editor:pinch', (event) => {
  const ratio = event.detail ? event.detail.ratio : null;
  if (ratio == null || !Number.isFinite(ratio)) {
    cursor.style.setProperty('--ring', `${(RING_MIN + RING_MAX) / 2}px`);
    return;
  }
  const t = Math.max(0, Math.min(1, (ratio - 0.25) / 0.65));
  cursor.style.setProperty('--ring', `${Math.round(RING_MIN + t * (RING_MAX - RING_MIN))}px`);
});

// ---- Helpers ----
const clamp01 = (n) => Math.max(0, Math.min(1, n));

function toEditorSpace(x, y) {
  const span = 1 - 2 * CURSOR_MARGIN;
  return { nx: clamp01((x - CURSOR_MARGIN) / span), ny: clamp01((y - CURSOR_MARGIN) / span) };
}

function editorCall(name, ...args) {
  const w = frame && frame.contentWindow;
  if (!w || typeof w[name] !== 'function') return undefined;
  return w[name](...args);
}

function feedback(message, success = true) {
  window.dispatchEvent(new CustomEvent('editor:scene-feedback', { detail: { message, success } }));
}

function send(cmd) {
  const w = frame && frame.contentWindow;
  if (!w || typeof w.executeCommand !== 'function') {
    feedback('3D editor not ready', false);
    return false;
  }
  w.executeCommand(cmd);
  return true;
}

function selectTarget(c) {
  if (c.target) send({ action: 'select', target: c.target });
}

function prettyName(name) {
  return String(name).replace(/_(\d+)$/, ' $1').replace(/^./, (ch) => ch.toUpperCase());
}

// ---- Editor buttons under the cursor (only Add, Delete selected, Undo) ----
let uiHover = null;

function ensureFrameStyle(doc) {
  if (doc.getElementById('gesture-ui-style')) return;
  const s = doc.createElement('style');
  s.id = 'gesture-ui-style';
  s.textContent = '.gesture-hover{outline:2px solid #5CE1E6 !important;outline-offset:2px;filter:brightness(1.4)}';
  doc.head.appendChild(s);
}

function uiTargetAt(nx, ny) {
  try {
    const doc = frame.contentDocument;
    if (!doc) return null;
    ensureFrameStyle(doc);
    const el = doc.elementFromPoint(nx * frame.clientWidth, ny * frame.clientHeight);
    const btn = el && el.closest ? el.closest(UI_SELECTOR) : null;
    return btn && !btn.disabled ? btn : null;
  } catch (error) {
    return null;
  }
}

function setUiHover(btn) {
  if (btn === uiHover) return;
  if (uiHover) uiHover.classList.remove('gesture-hover');
  uiHover = btn;
  if (btn) btn.classList.add('gesture-hover');
}

// ---- Selection status ----
let selected = null;
let paused = false;

window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin) return;
  const data = event.data;
  if (!data || data.type !== 'editor-selection') return;
  selected = data.name || null;
  if (selected) {
    cursor.classList.remove('over');
    feedback(`Selected ${prettyName(selected)}. Pinch it and move your hand to reposition it.`);
  } else {
    feedback('Nothing selected.');
  }
});

// ---- Pause: lets the arm rest while the microphone stays on ----
function setPaused(value) {
  paused = value;
  if (paused) {
    abortGrab();
    cursor.style.display = 'none';
    setUiHover(null);
    editorCall('clearHover');
    feedback('Gestures paused. Say "resume" to continue.');
  } else {
    feedback('Gestures resumed.');
  }
}

// ---- Cursor and hover ----
let lastCursor = { nx: 0.5, ny: 0.5 };

window.addEventListener('editor:pointer', (event) => {
  const p = event.detail;
  if (paused || !p || !p.visible) {
    cursor.style.display = 'none';
    cursor.classList.remove('over', 'down');
    setUiHover(null);
    editorCall('clearHover');
    return;
  }

  const { nx, ny } = toEditorSpace(p.x, p.y);
  lastCursor = { nx, ny };

  const rect = frame.getBoundingClientRect();
  const mountRect = mount.getBoundingClientRect();
  cursor.style.display = 'block';
  cursor.style.left = `${rect.left - mountRect.left + nx * rect.width}px`;
  cursor.style.top = `${rect.top - mountRect.top + ny * rect.height}px`;

  if (grabInfo) return;   // while pinching, the grabbed object is the focus

  const btn = uiTargetAt(nx, ny);
  setUiHover(btn);

  if (btn) {
    cursor.classList.add('over');
    editorCall('clearHover');
  } else {
    const hovered = editorCall('setHover', nx, ny);
    cursor.classList.toggle('over', Boolean(hovered));
  }
});

// ---- Gesture state ----
let grabInfo = null;
let rotX = 0;

function stepAxis(acc, step, onStep) {
  let n = 0;
  while (Math.abs(acc) >= step && n < MAX_STEPS) {
    const sign = Math.sign(acc);
    onStep(sign);
    acc -= sign * step;
    n++;
  }
  return acc;
}

function pressButton(btn) {
  const label = (btn.textContent || '').trim().replace(/^\+\s*/, '');
  btn.click();
  feedback(btn.dataset && btn.dataset.add ? `${label} added.` : `${label} done.`);
}

function abortGrab() {
  if (grabInfo && grabInfo.mode === 'object') editorCall('gestureDragEnd');
  grabInfo = null;
  cursor.classList.remove('down');
}

// Three-axis movement from the pinched hand (see pointer.js).
window.addEventListener('editor:drag3d', (event) => {
  if (paused || !grabInfo || grabInfo.mode !== 'object') return;
  const d = event.detail;
  editorCall('gestureDragTo', d.right, d.up, d.away);
});

window.addEventListener('editor:command', (e) => {
  const c = e.detail;
  switch (c.action) {
    // ---- Voice, typed and menu commands ----
    case 'add':
      if (c.target && send({ action: 'add', type: c.target })) feedback(`Added ${prettyName(c.target)}`);
      break;
    case 'select':
      selectTarget(c);
      break;
    case 'delete':
      selectTarget(c);
      send({ action: 'delete' });
      feedback('Deleted');
      break;
    case 'move':
      selectTarget(c);
      send({ action: 'move', direction: c.direction, amount: c.amount });
      break;
    case 'rotate': {
      selectTarget(c);
      const angle = Number.isFinite(c.angle) ? c.angle : ROT_DEGREES;
      send({ action: 'rotate', amount: c.direction === 'left' ? angle : -angle });
      break;
    }
    case 'scale':
      selectTarget(c);
      send({ action: 'scale', amount: c.factor });
      break;
    case 'recolor':
      selectTarget(c);
      send({ action: 'color', color: c.color });
      break;
    case 'undo':
      send({ action: 'undo' });
      break;
    case 'deselect':
      editorCall('gestureDeselect');
      break;
    case 'pause':
      setPaused(true);
      break;
    case 'resume':
      setPaused(false);
      break;

    // ---- Right hand: pinch to select and move, tap to press or deselect ----
    case 'grab': {
      if (paused) break;
      const { nx, ny } = toEditorSpace(c.x, c.y);
      grabInfo = { t: performance.now(), nx, ny, mode: 'empty', name: null, btn: null };
      cursor.classList.add('down');

      const btn = uiTargetAt(nx, ny);
      if (btn) {
        grabInfo.mode = 'ui';
        grabInfo.btn = btn;
        break;
      }

      const name = editorCall('gesturePickAt', nx, ny);
      if (name) {
        grabInfo.mode = 'object';
        grabInfo.name = name;
        editorCall('gestureDragStart', name);
      }
      break;
    }
    case 'drag':
      // Movement arrives as 'editor:drag3d' events, which include depth and height.
      break;
    case 'release': {
      cursor.classList.remove('down');
      const info = grabInfo;
      grabInfo = null;
      if (!info) break;

      if (info.mode === 'object') {
        const result = editorCall('gestureDragEnd');
        if (result && result.message) feedback(result.message, result.ok !== false);
        break;
      }

      const deliberate = c.reason === 'pinch_end' || c.reason === 'open_palm';
      const quick = performance.now() - info.t <= TAP_MAX_MS;
      const travel = Math.hypot(lastCursor.nx - info.nx, lastCursor.ny - info.ny);
      if (!deliberate || !quick || travel > TAP_MAX_TRAVEL) break;

      if (info.mode === 'ui') {
        if (uiTargetAt(lastCursor.nx, lastCursor.ny) === info.btn) pressButton(info.btn);
      } else if (selected) {
        editorCall('gestureDeselect');
      }
      break;
    }

    // ---- Left hand: fist rotates the object, or orbits the view when nothing is selected ----
    case 'rotation-start':
      rotX = 0;
      break;
    case 'rotate-gesture':
      if (paused) break;
      if (selected) {
        rotX += c.dx;
        rotX = stepAxis(rotX, ROT_STEP, (s) =>
          send({ action: 'rotate', amount: s > 0 ? -ROT_DEGREES : ROT_DEGREES }));
      } else {
        editorCall('orbitBy', c.dx * ORBIT_SPEED, c.dy * ORBIT_SPEED);
      }
      break;
    case 'rotation-end':
      rotX = 0;
      break;

    // ---- Both open palms: zoom the view ----
    case 'zoom':
      if (!paused) editorCall('zoomBy', c.factor);
      break;

    // ---- Thumbs up: restore the object to where it was when selected ----
    case 'revert':
      if (paused) break;
      if (!selected) {
        feedback('No object selected.');
      } else if (editorCall('revertSelected')) {
        feedback(`${prettyName(selected)} restored to its original position.`);
      }
      break;

    default:
      break;
  }
});
