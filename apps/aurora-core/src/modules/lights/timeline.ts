export interface TimelineCommand<L> {
  readonly startTime: number;
  readonly lanes: readonly L[];
}

export default class Timeline<L, C extends TimelineCommand<L>> {
  private readonly nrLanes: number;

  /**
   * Construct a new timeline object, assumes the commands array is sorted.
   * @param commands
   */
  constructor(public readonly commands: C[]) {
    this.nrLanes = new Set(commands.flatMap((c) => c.lanes)).size;
  }

  /**
   * Returns for each lane the last command that used it before or on the timestamp.
   * @param timestamp
   */
  public ownersAt(timestamp: number): Map<L, C> {
    const owners = new Map<L, C>();
    for (let i = this.indexAfter(timestamp) - 1; i >= 0 && owners.size < this.nrLanes; i--) {
      const cmd = this.commands[i];
      cmd.lanes.forEach((l) => {
        if (!owners.has(l)) owners.set(l, cmd);
      });
    }
    return owners;
  }

  /**
   * Finds the index of the next command after timestamp t using binary search.
   * @param t
   */
  public indexAfter(t: number): number {
    let low = 0;
    let high = this.commands.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (this.commands[middle].startTime <= t) low = middle + 1;
      else high = middle;
    }
    return low;
  }
}
