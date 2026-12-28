/** Device-independent intent. Desktop and touch both write here; the player only reads this. */
export class Controls {
  /** Strafe and forward, each -1..1, already limited to a unit circle. */
  moveX = 0;
  moveY = 0;
  sprint = false;
  private lookX = 0;
  private lookY = 0;
  private shoveQueued = false;
  private interactQueued = false;

  /** Radians. */
  addLook(yaw: number, pitch: number): void {
    this.lookX += yaw;
    this.lookY += pitch;
  }
  takeLook(): { yaw: number; pitch: number } {
    const out = { yaw: this.lookX, pitch: this.lookY };
    this.lookX = this.lookY = 0;
    return out;
  }
  pressShove(): void {
    this.shoveQueued = true;
  }
  pressInteract(): void {
    this.interactQueued = true;
  }
  takeShove(): boolean {
    const v = this.shoveQueued;
    this.shoveQueued = false;
    return v;
  }
  takeInteract(): boolean {
    const v = this.interactQueued;
    this.interactQueued = false;
    return v;
  }
  clear(): void {
    this.moveX = this.moveY = this.lookX = this.lookY = 0;
    this.sprint = this.shoveQueued = this.interactQueued = false;
  }
}
