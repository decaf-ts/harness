export type DeliverableStatus = "present" | "changed" | "missing";

export interface DeliverableViewLike {
  id: string;
  reference: string;
  kind: string;
  title: string;
  path: string;
  status: DeliverableStatus;
  sessionId: string;
  createdAt: number;
  updatedAt: number;
  mimeType?: string;
  description?: string;
  sha256?: string;
  size?: number;
  mtimeMs?: number;
}

export interface DeliverableEventLike {
  seq: number;
  type: string;
  payload?: Record<string, any>;
  ts?: number;
}

const DELIVERABLE_STATUSES: readonly DeliverableStatus[] = ["present", "changed", "missing"];

export function isDeliverableView(value: unknown): value is DeliverableViewLike {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["id"] === "string" &&
    record["id"].length > 0 &&
    typeof record["path"] === "string" &&
    typeof record["title"] === "string" &&
    typeof record["status"] === "string" &&
    (DELIVERABLE_STATUSES as readonly string[]).includes(record["status"]) &&
    typeof record["sessionId"] === "string"
  );
}

function asRecord(value: unknown): Record<string, any> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, any>)
    : undefined;
}

export function deliverableFromEvent(event: DeliverableEventLike): DeliverableViewLike | null {
  if (!event || event.type !== "tool/result") return null;
  const payload = asRecord(event.payload);
  if (!payload) return null;
  const result = asRecord(payload["result"]);
  const candidates = [
    asRecord(result?.["meta"])?.["deliverable"],
    result?.["deliverable"],
    payload["deliverable"],
    asRecord(payload["meta"])?.["deliverable"],
  ];
  for (const candidate of candidates) {
    if (isDeliverableView(candidate)) return normaliseDeliverable(candidate);
  }
  return null;
}

function normaliseDeliverable(value: DeliverableViewLike): DeliverableViewLike {
  return {
    ...value,
    createdAt: Number.isFinite(value.createdAt) ? value.createdAt : 0,
    updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : Number.isFinite(value.createdAt) ? value.createdAt : 0,
  };
}

export function projectDeliverables(
  events: readonly DeliverableEventLike[],
): DeliverableViewLike[] {
  const ordered = [...events].sort((left, right) => left.seq - right.seq);
  const byId = new Map<string, DeliverableViewLike>();
  const order: string[] = [];
  for (const event of ordered) {
    const deliverable = deliverableFromEvent(event);
    if (!deliverable) continue;
    if (!byId.has(deliverable.id)) order.push(deliverable.id);
    byId.set(deliverable.id, deliverable);
  }
  return order.map((id) => byId.get(id) as DeliverableViewLike);
}

export function deliverableFileName(deliverable: DeliverableViewLike): string {
  const path = deliverable.path || deliverable.title || deliverable.id;
  const normalized = path.replace(/\\/g, "/");
  const segments = normalized.split("/");
  return segments[segments.length - 1] || deliverable.id;
}

export function deliverableExtension(deliverable: DeliverableViewLike): string {
  const name = deliverableFileName(deliverable);
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return "";
  return name.slice(dot + 1).toUpperCase();
}

export function isTextDeliverable(deliverable: DeliverableViewLike): boolean {
  const mime = (deliverable.mimeType || "").toLowerCase();
  if (mime.startsWith("text/")) return true;
  if (mime === "application/json" || mime === "application/xml" || mime === "application/javascript") {
    return true;
  }
  if (mime.length > 0) return false;
  const extension = deliverableExtension(deliverable).toLowerCase();
  return ["txt", "md", "markdown", "csv", "json", "xml", "js", "ts", "html", "css", "yml", "yaml", "log"].includes(extension);
}

export function deliverableStatusLabel(deliverable: DeliverableViewLike): string {
  switch (deliverable.status) {
    case "present":
      return "Present";
    case "changed":
      return "Changed";
    case "missing":
      return "Missing";
    default:
      return String(deliverable.status);
  }
}

export function formatDeliverableBytes(bytes: number | undefined): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
