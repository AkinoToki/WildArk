// Cooperative generators yield between bounded pieces of CPU work. An atomic
// Rapier mount cannot be interrupted, so charge its full cost before resuming
// scenery. Reset once per accepted rAF, never on a second visit in that frame.
export class FrameWorkBudget {
  private spent = 0;
  private foreground = 0;

  constructor(readonly milliseconds = 6, readonly reserved = 2,
              private readonly clock = () => performance.now()) {}

  beginFrame() { this.spent = this.foreground = 0; }

  remaining(priority: 'near' | 'background') {
    const reserve = priority==='near' ? 0 : Math.max(0,this.reserved-this.foreground);
    return Math.max(0,this.milliseconds-this.spent-reserve);
  }

  // Critical floor support is never deferred, even on a cold teleport.
  measure<T>(priority: 'near' | 'background', work: () => T): T {
    const start=this.clock();
    try { return work(); }
    finally {
      const cost=Math.max(0,this.clock()-start);
      this.spent+=cost;
      if(priority==='near') this.foreground+=cost;
    }
  }
}

/** Offline checks, cold starts and urgent jobs use the exact same assembler. */
export function finishAssembly<T>(job: Generator<void,T>) {
  let step=job.next();
  while(!step.done) step=job.next();
  return step.value;
}
