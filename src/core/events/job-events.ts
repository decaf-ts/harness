import type { JobEventLike } from "../tools/builtin/job.service";

export const JOB_OUTPUT_EVENT = "job/output";
export const JOB_COMPLETION_EVENT = "job/completed";
export const JOB_LIFECYCLE_EVENT = "job/lifecycle";

export interface JobSseFrame {
  type: string;
  owner?: string;
  data: Record<string, unknown>;
}

export function jobEventOwner(event: JobEventLike): string | undefined {
  return event.type === "output" ? event.owner : event.job.owner;
}

export function toJobSseFrame(event: JobEventLike): JobSseFrame {
  if (event.type === "output") {
    const data: Record<string, unknown> = {
      jobId: event.id,
      total: event.total,
    };
    if (event.chunk !== undefined) {
      data.at = event.chunk.at;
      data.text = event.chunk.text;
      if (event.chunk.channel !== undefined) data.channel = event.chunk.channel;
    }
    return { type: JOB_OUTPUT_EVENT, owner: event.owner, data };
  }
  if (event.type === "settled") {
    const data: Record<string, unknown> = {
      jobId: event.job.id,
      kind: event.job.kind,
      label: event.job.label,
      status: event.job.status,
      startedAt: event.job.startedAt,
      total: event.job.output.total,
    };
    if (event.cause !== undefined) data.cause = event.cause;
    if (event.job.detail !== undefined) data.detail = event.job.detail;
    if (event.job.exitCode !== undefined) data.exitCode = event.job.exitCode;
    if (event.job.finishedAt !== undefined) {
      data.finishedAt = event.job.finishedAt;
    }
    return { type: JOB_COMPLETION_EVENT, owner: event.job.owner, data };
  }
  return {
    type: JOB_LIFECYCLE_EVENT,
    owner: event.job.owner,
    data: {
      event: event.type,
      jobId: event.job.id,
      kind: event.job.kind,
      label: event.job.label,
      status: event.job.status,
    },
  };
}
