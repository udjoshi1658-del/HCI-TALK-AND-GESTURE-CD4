// Right-hand pinch grabs and moves; left-hand fist rotates the selected object.
// The cursor follows the palm centre, so pinching does not move it.
// While pinched, the hand also reports 3-axis movement (see emit3d):
//   left/right and up/down from the palm position, corrected for hand size,
//   and toward/away from the webcam from how large the hand looks.
export const POINTER_SETTINGS = {
  smoothing: 0.42,
  idleSmoothing: 0.10,
  idleRadius: 0.012,
  dragDeadband: 0.009,
  deadzone: 0.0025,
  sensitivity: 1,
  trackingGraceMs: 450,
  maxFrameStep: 0.075,
  reach: 1.5,             // small hand movements cover the whole cursor area
  xyGain: 2.7,            // scene units per palm-size of sideways or vertical movement
  depthGain: 10,          // scene units for a full change in hand size
  lateralDeadzone: 0.08,  // palm-sizes ignored around the pinch start
  depthDeadzone: 0.04,    // relative size change ignored around the pinch start
  sizeSmoothing: 0.3,
  handSmoothing: 0.5,
};
const clamp = (n,a,b) => Math.max(a, Math.min(b,n));
const softDead = (v, dead) => {
  const a = Math.abs(v);
  return a <= dead ? 0 : Math.sign(v) * (a - dead);
};
const palmCenter = (lm) => {
  const ids = [0,5,9,13,17];
  return { x: 1 - ids.reduce((s,i)=>s+lm[i].x,0)/ids.length,
           y: ids.reduce((s,i)=>s+lm[i].y,0)/ids.length };
};

// Palm size is measured in image-height units. It uses palm width and palm length
// together, so turning the hand sideways does not look like moving away.
export function handMetrics(lm, aspect = 4/3) {
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
  const center = palmCenter(lm);
  return { cx: center.x, cy: center.y, size: Math.max(0.02, Math.hypot(d(5, 17), d(0, 9))) };
}

function videoAspect() {
  if (typeof document === 'undefined') return 4 / 3;
  const video = document.getElementById('video');
  return video && video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 4 / 3;
}

export class GesturePointer {
  constructor(callbacks = {}, settings = {}) {
    this.onPointer = callbacks.onPointer || (()=>{});
    this.onGrab = callbacks.onGrab || (()=>{});
    this.onDrag = callbacks.onDrag || (()=>{});
    this.onDrag3d = callbacks.onDrag3d || (()=>{});
    this.onRelease = callbacks.onRelease || (()=>{});
    this.onRotateStart = callbacks.onRotateStart || (()=>{});
    this.onRotate = callbacks.onRotate || (()=>{});
    this.onRotateEnd = callbacks.onRotateEnd || (()=>{});
    this.settings = {...POINTER_SETTINGS,...settings};
    this.reset();
  }
  reset() {
    if (this.grabbing) this.onRelease({ reason: 'reset' });
    if (this.rotating) this.onRotateEnd({ reason: 'reset' });
    this.smooth = null;
    this.lastDrag = null;
    this.dragAnchor = null;
    this.dragCommitted = null;
    this.lastSeen = null;
    this.grabbing = false;
    this.rotating = false;
    this.rotationSmooth = null;
    this.lastRotation = null;
    this.rotationLastSeen = null;
    this.pointerVisible = false;
    this.sizeSmooth = null;
    this.handSmooth = null;
    this.base3d = null;
    this.onPointer({ x:0, y:0, visible:false });
  }
  smoothTo(old, target) {
    if (!old) return {...target};
    const maxStep = this.settings.maxFrameStep;
    const dx = target.x-old.x, dy = target.y-old.y;
    const magnitude = Math.hypot(dx,dy);
    const factor = magnitude > maxStep ? maxStep/magnitude : 1;
    const alpha = magnitude < this.settings.idleRadius ? this.settings.idleSmoothing : this.settings.smoothing;
    return {x: clamp(old.x + dx * factor * alpha,0,1),
            y: clamp(old.y + dy * factor * alpha,0,1)};
  }
  // Smoothed hand size and size-corrected position, in palm-size units.
  trackHand(lm) {
    const m = handMetrics(lm, videoAspect());
    const s = this.settings;
    this.sizeSmooth = this.sizeSmooth == null
      ? m.size : this.sizeSmooth + s.sizeSmoothing * (m.size - this.sizeSmooth);
    const lateral = {
      x: (m.cx - 0.5) * videoAspect() / this.sizeSmooth,
      y: (m.cy - 0.5) / this.sizeSmooth,
    };
    this.handSmooth = this.handSmooth == null
      ? lateral
      : {
        x: this.handSmooth.x + s.handSmoothing * (lateral.x - this.handSmooth.x),
        y: this.handSmooth.y + s.handSmoothing * (lateral.y - this.handSmooth.y),
      };
  }
  emit3d(payload) {
    this.onDrag3d(payload);
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(new CustomEvent('editor:drag3d', { detail: payload }));
    }
  }
  update(lm, gesture, now = performance.now()) {
    if (!lm) {
      if (this.lastSeen !== null && now-this.lastSeen > this.settings.trackingGraceMs) {
        if (this.grabbing) this.release('hand_lost');
        this.smooth = null;
        this.lastDrag = null;
        this.sizeSmooth = null;
        this.handSmooth = null;
      }
      if (this.pointerVisible) {
        this.pointerVisible = false;
        this.onPointer({x:0,y:0,visible:false});
      }
      return;
    }
    this.lastSeen = now;
    this.trackHand(lm);
    // Cursor: palm centre, mirrored to match the preview, stretched by `reach`.
    const center = palmCenter(lm);
    const reach = this.settings.reach;
    const target = {
      x: clamp(0.5 + (center.x - 0.5) * reach, 0, 1),
      y: clamp(0.5 + (center.y - 0.5) * reach, 0, 1),
    };
    this.smooth = this.smoothTo(this.smooth,target);
    this.pointerVisible = true;
    this.onPointer({...this.smooth,visible:true});

    if (gesture === 'pinch') {
      if (!this.grabbing) {
        this.grabbing = true;
        this.lastDrag = {...this.smooth};
        this.dragAnchor = {...this.smooth};
        this.dragCommitted = {...this.smooth};
        this.base3d = { x: this.handSmooth.x, y: this.handSmooth.y, size: this.sizeSmooth };
        this.onGrab({...this.smooth});
      } else {
        const dx = this.smooth.x-this.dragCommitted.x;
        const dy = this.smooth.y-this.dragCommitted.y;
        if (Math.hypot(dx,dy) >= this.settings.dragDeadband) {
          this.dragCommitted = {...this.smooth};
          this.onDrag({ ...this.smooth, dx: dx*this.settings.sensitivity,
            dy: dy*this.settings.sensitivity,
            totalDx: (this.smooth.x-this.dragAnchor.x)*this.settings.sensitivity,
            totalDy: (this.smooth.y-this.dragAnchor.y)*this.settings.sensitivity });
        }
        if (this.base3d) {
          const s = this.settings;
          const gain = s.sensitivity;
          this.emit3d({
            right: softDead(this.handSmooth.x - this.base3d.x, s.lateralDeadzone) * s.xyGain * gain,
            up: -softDead(this.handSmooth.y - this.base3d.y, s.lateralDeadzone) * s.xyGain * gain,
            // Hand closer to the webcam (bigger) = object moves away into the scene.
            away: softDead(1 - this.base3d.size / this.sizeSmooth, s.depthDeadzone) * s.depthGain * gain,
          });
        }
      }
    } else if (this.grabbing) {
      // GestureRecognizer already debounced release across multiple frames.
      this.release(gesture === 'open_palm' ? 'open_palm' : 'pinch_end');
    }
  }
  release(reason) {
    if (!this.grabbing) return;
    this.grabbing = false;
    this.lastDrag = null;
    this.dragAnchor = null;
    this.dragCommitted = null;
    this.base3d = null;
    this.onRelease({reason});
  }
  updateRotation(lm, gesture, now = performance.now()) {
    if (!lm) {
      if (this.rotationLastSeen !== null &&
          now-this.rotationLastSeen > this.settings.trackingGraceMs) {
        this.endRotation('hand_lost');
        this.rotationSmooth = null;
        this.lastRotation = null;
      }
      return;
    }
    this.rotationLastSeen = now;
    if (gesture !== 'fist') {
      this.endRotation('fist_opened');
      this.rotationSmooth = null;
      return;
    }
    this.rotationSmooth = this.smoothTo(this.rotationSmooth,palmCenter(lm));
    if (!this.rotating) {
      this.rotating = true;
      this.lastRotation = {...this.rotationSmooth};
      this.onRotateStart();
      return;
    }
    const dx = this.rotationSmooth.x-this.lastRotation.x;
    const dy = this.rotationSmooth.y-this.lastRotation.y;
    if (Math.hypot(dx,dy)>=this.settings.deadzone) {
      this.lastRotation = {...this.rotationSmooth};
      this.onRotate({dx:dx*this.settings.sensitivity,dy:dy*this.settings.sensitivity});
    }
  }
  endRotation(reason) {
    if (!this.rotating) return;
    this.rotating = false;
    this.lastRotation = null;
    this.onRotateEnd({reason});
  }
}
