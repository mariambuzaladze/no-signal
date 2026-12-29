/** What the player wants, whatever the device. The view writes it, the simulation reads it. */
export class HorrorControls {
  /** Strafe and forward, each -1..1, already limited to a unit circle. */
  moveX = 0;
  moveY = 0;
  run = false;
  interact = false;
  aim = false;
  private lookX = 0;
  private lookY = 0;
  private readonly pressed = new Set<Press>();

  addLook(yaw: number, pitch: number): void {
    this.lookX += yaw;
    this.lookY += pitch;
  }
  takeLook(): { yaw: number; pitch: number } {
    const out = { yaw: this.lookX, pitch: this.lookY };
    this.lookX = this.lookY = 0;
    return out;
  }
  press(what: Press): void {
    this.pressed.add(what);
  }
  /** True once per press. */
  take(what: Press): boolean {
    return this.pressed.delete(what);
  }
  clear(): void {
    this.moveX = this.moveY = this.lookX = this.lookY = 0;
    this.run = this.interact = this.aim = false;
    this.pressed.clear();
  }
}
export type Press = 'light' | 'throw' | 'fire' | 'tear';
