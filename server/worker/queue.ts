import { all, get, istDate, nowIso, run } from "../db";
import { env } from "../env";
import { processJob } from "./pipeline";

const queue: string[] = [];
let active = 0;
const known = new Set<string>();

export function enqueueJob(jobId: string) {
  if (known.has(jobId)) return;
  known.add(jobId);
  queue.push(jobId);
  void pump();
}

async function pump() {
  while (active < env.renderConcurrency && queue.length) {
    const jobId = queue.shift()!;
    active++;
    void (async () => {
      try {
        await processJob(jobId);
      } catch (err: any) {
        // Never leave a job silently stuck.
        run(
          "UPDATE editing_jobs SET status = 'failed', error_message = ?, updated_at = ? WHERE id = ? AND status NOT IN ('completed','failed','awaiting_setup')",
          [String(err?.message ?? "Unexpected worker error").slice(0, 400), nowIso(), jobId],
        );
      } finally {
        known.delete(jobId);
        active--;
        void pump();
      }
    })();
  }
}

/** Picks up jobs left behind by a restart. Interrupted renders are safely requeued. */
export function resumePendingJobs() {
  const interrupted = run(
    `UPDATE editing_jobs SET status = 'queued', progress = 0, updated_at = ?
     WHERE status IN ('analyzing', 'planning', 'rendering')`,
    [nowIso()],
  );
  const pending = all<{ id: string }>(
    "SELECT id FROM editing_jobs WHERE status = 'queued' ORDER BY created_at ASC LIMIT 50",
  );
  pending.forEach((j) => enqueueJob(j.id));
  return { requeued: pending.length, interrupted: Number(interrupted.changes) };
}

export function queueStats() {
  return {
    queued: queue.length,
    active,
    concurrency: env.renderConcurrency,
    ist_date: istDate(),
  };
}

export function retryJob(jobId: string) {
  const job = get<{ status: string }>("SELECT status FROM editing_jobs WHERE id = ?", [jobId]);
  if (!job) return false;
  run("UPDATE editing_jobs SET status = 'queued', progress = 0, error_message = NULL, setup_requirement = NULL, updated_at = ? WHERE id = ?", [
    nowIso(),
    jobId,
  ]);
  enqueueJob(jobId);
  return true;
}
