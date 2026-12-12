import { readFileSync } from 'node:fs';

/**
 * CPU time and memory of a process, read from /proc (Linux — which is what Render runs). Used by the load test to say
 * what the game server itself costs, not what the test script costs.
 */

export interface ProcessSample {
  /** Milliseconds since the sampler started. */
  at: number;
  /** User + system CPU time used so far, in milliseconds. */
  cpuMs: number;
  /** Resident set size, MiB. */
  rssMiB: number;
}

const CLOCK_TICKS_PER_SECOND = 100; // `getconf CLK_TCK` is 100 on every Linux Render and CI image

/** `null` when /proc is not there (macOS, Windows) or the process is gone. */
export function sampleProcess(pid: number, startedAt: number): ProcessSample | null {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    // the command name is in parentheses and may contain spaces: split after the LAST ")"
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    const utime = Number(fields[11]); // field 14 of the file, 12th after the name
    const stime = Number(fields[12]);
    const status = readFileSync(`/proc/${pid}/status`, 'utf8');
    const rssKiB = Number(/^VmRSS:\s+(\d+)\s+kB/m.exec(status)?.[1]);
    if (!Number.isFinite(utime) || !Number.isFinite(stime) || !Number.isFinite(rssKiB)) return null;
    return {
      at: Date.now() - startedAt,
      cpuMs: ((utime + stime) / CLOCK_TICKS_PER_SECOND) * 1000,
      rssMiB: rssKiB / 1024,
    };
  } catch {
    return null;
  }
}

export interface ProcessReport {
  samples: number;
  /** Average CPU use over the run as a share of ONE core (100 = one core fully busy). */
  cpuPercentOfOneCore: number;
  /** Busiest sampling interval, same unit. */
  cpuPeakPercentOfOneCore: number;
  rssStartMiB: number;
  rssPeakMiB: number;
  rssEndMiB: number;
}

/** Samples a process every `intervalMs` until `stop()`; the report says what the whole stretch cost. */
export class ProcessWatcher {
  private readonly samples: ProcessSample[] = [];
  private timer: NodeJS.Timeout | null = null;
  private readonly startedAt = Date.now();

  constructor(
    private readonly pid: number,
    private readonly intervalMs = 250,
  ) {}

  start(): void {
    this.take();
    this.timer = setInterval(() => this.take(), this.intervalMs);
    this.timer.unref();
  }

  stop(): ProcessReport | null {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.take();
    return this.report();
  }

  private take(): void {
    const sample = sampleProcess(this.pid, this.startedAt);
    if (sample) this.samples.push(sample);
  }

  private report(): ProcessReport | null {
    const first = this.samples[0];
    const last = this.samples.at(-1);
    if (!first || !last || this.samples.length < 2) return null;
    const wall = Math.max(1, last.at - first.at);
    let peak = 0;
    for (let i = 1; i < this.samples.length; i += 1) {
      const a = this.samples[i - 1];
      const b = this.samples[i];
      if (!a || !b || b.at <= a.at) continue;
      peak = Math.max(peak, ((b.cpuMs - a.cpuMs) / (b.at - a.at)) * 100);
    }
    return {
      samples: this.samples.length,
      cpuPercentOfOneCore: ((last.cpuMs - first.cpuMs) / wall) * 100,
      cpuPeakPercentOfOneCore: peak,
      rssStartMiB: first.rssMiB,
      rssPeakMiB: Math.max(...this.samples.map((s) => s.rssMiB)),
      rssEndMiB: last.rssMiB,
    };
  }
}
