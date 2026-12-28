/**
 * Mouse, pen and touch as one pointer in world units.
 * A mouse is present while it hovers; a finger only while it touches.
 */
export class Pointer {
  constructor(element) {
    this.x = 0;
    this.y = 0;
    this.present = false;
    this.down = false;
    this.scale = 1;
    this.jumped = true; // true when the next position is not a movement
    this.presses = [];
    this.activeId = null;

    const move = (e) => {
      if (this.activeId !== null && e.pointerId !== this.activeId) return;
      const box = element.getBoundingClientRect();
      this.x = (e.clientX - box.left) / this.scale;
      this.y = (e.clientY - box.top) / this.scale;
      if (!this.present) this.jumped = true;
      this.present = true;
    };
    const release = (e) => {
      if (e.pointerId !== this.activeId) return;
      this.activeId = null;
      this.down = false;
      if (e.pointerType !== 'mouse') this.present = false;
    };

    element.addEventListener('pointermove', move);
    element.addEventListener('pointerdown', (e) => {
      if (this.activeId !== null || e.button !== 0) return;
      move(e);
      this.activeId = e.pointerId;
      this.down = true;
      this.presses.push({ x: this.x, y: this.y, touch: e.pointerType !== 'mouse' });
      element.setPointerCapture(e.pointerId);
    });
    element.addEventListener('pointerup', release);
    element.addEventListener('pointercancel', release);
    element.addEventListener('lostpointercapture', release);
    element.addEventListener('pointerleave', () => {
      if (!this.down) this.present = false;
    });
  }

  takePresses() {
    return this.presses.splice(0);
  }
}
