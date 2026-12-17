type Destination = 'field' | 'lake' | 'astra';

// From the meadow this gives a continuous ascent past the SKY deck, while
// leaving room below the altitude cap for flight assisted by a thermal.
const fullSeconds = 2.6;

export class FlightDrive {
  private destination: Destination = 'field';
  private lakeOnline = false;
  private remaining = fullSeconds;

  get unlocked() { return this.destination !== 'lake' || this.lakeOnline; }
  get limited() { return this.destination === 'field'; }
  get charge() { return this.remaining / fullSeconds; }

  configure(destination: Destination, lakeOnline: boolean): void {
    if (this.destination !== destination) this.refill();
    this.destination = destination;
    this.lakeOnline = lakeOnline;
  }

  refill(): void {
    this.remaining = fullSeconds;
  }

  /** Return the powered fraction of this tick. Hovering and descending stay
   * available with an empty drive. Toggling the staff never refills it. */
  advance(dt: number, climbing: boolean, inUpdraft: boolean, wind: number): number {
    if (!this.unlocked) return 0;
    if (!this.limited || inUpdraft || wind > .65) {
      this.refill();
      return climbing ? 1 : 0;
    }
    if (!climbing || dt <= 0 || this.remaining <= 0) return 0;
    const used = Math.min(this.remaining, dt);
    this.remaining -= used;
    if (this.remaining < 1e-8) this.remaining = 0;
    return used / dt;
  }
}
