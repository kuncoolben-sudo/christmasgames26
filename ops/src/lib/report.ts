/* eslint-disable no-console */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * A tiny test reporter for the ops scripts. A scenario is a group of steps; a failed step ends its group (the steps
 * after it would only report the same fault again) and the next group still runs, so one run shows everything that
 * is broken. Measurements are kept next to the steps and written to a JSON file for the Phase 6 report.
 */

export interface StepRecord {
  group: string;
  name: string;
  ok: boolean;
  ms: number;
  error?: string;
}

export class StepFailed extends Error {
  constructor(
    readonly step: string,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'StepFailed';
  }
}

export class Report {
  readonly steps: StepRecord[] = [];
  readonly measurements: Record<string, unknown> = {};
  private group = '';
  private readonly startedAt = Date.now();

  constructor(readonly title: string) {}

  section(name: string): void {
    this.group = name;
    console.log(`\n▸ ${name}`);
  }

  async step<T>(name: string, fn: () => Promise<T> | T): Promise<T> {
    const started = performance.now();
    try {
      const value = await fn();
      const ms = Math.round(performance.now() - started);
      this.steps.push({ group: this.group, name, ok: true, ms });
      console.log(`  ✓ ${name} (${ms} ms)`);
      return value;
    } catch (error) {
      const ms = Math.round(performance.now() - started);
      const message = error instanceof Error ? error.message : String(error);
      this.steps.push({ group: this.group, name, ok: false, ms, error: message });
      console.log(`  ✗ ${name} (${ms} ms)`);
      for (const line of message.split('\n').slice(0, 12)) console.log(`      ${line}`);
      throw new StepFailed(name, error);
    }
  }

  /** Runs a scenario; a failure inside it is recorded and does not stop the next scenario. */
  async scenario(name: string, fn: () => Promise<void>): Promise<void> {
    this.section(name);
    try {
      await fn();
    } catch (error) {
      if (!(error instanceof StepFailed)) {
        const message = error instanceof Error ? error.message : String(error);
        this.steps.push({
          group: this.group,
          name: '(scenario)',
          ok: false,
          ms: 0,
          error: message,
        });
        console.log(`  ✗ ${name} crashed: ${message}`);
      }
    }
  }

  /** Records a number or an object worth quoting in the report. */
  measure(key: string, value: unknown): void {
    this.measurements[key] = value;
    console.log(`  · ${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`);
  }

  get failures(): StepRecord[] {
    return this.steps.filter((s) => !s.ok);
  }

  /** Prints the verdict and returns the process exit code. */
  finish(file?: string): number {
    const failed = this.failures;
    const seconds = ((Date.now() - this.startedAt) / 1000).toFixed(1);
    console.log(
      `\n${this.title}: ${this.steps.length - failed.length}/${this.steps.length} steps passed in ${seconds} s`,
    );
    for (const f of failed)
      console.log(`  ✗ [${f.group}] ${f.name}: ${f.error ?? ''}`.split('\n')[0]);
    if (file) {
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(
        file,
        JSON.stringify(
          {
            title: this.title,
            finishedAt: new Date().toISOString(),
            steps: this.steps,
            measurements: this.measurements,
          },
          null,
          2,
        ) + '\n',
      );
      console.log(`report: ${file}`);
    }
    return failed.length === 0 ? 0 : 1;
  }
}
