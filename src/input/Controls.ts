/** Device-independent intent. Desktop and touch both write here; the player only reads this. */
export class Controls {
  /** Strafe and forward, each -1..1, already limited to a unit circle. */
  moveX = 0;
  moveY = 0;
  sprint = false;
  private lookX = 0;
  private lookY = 0;
  private actionQueued = false;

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
  /** The one contextual button: vault, barge or break free. */
  pressAction(): void {
    this.actionQueued = true;
  }
  takeAction(): boolean {
    const v = this.actionQueued;
    this.actionQueued = false;
    return v;
  }
  clear(): void {
    this.moveX = this.moveY = this.lookX = this.lookY = 0;
    this.sprint = this.actionQueued = false;
  }
}
