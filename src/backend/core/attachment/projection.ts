import type { Attachment } from "./models";
import type { AttachmentView } from "./types";

export function attachmentContentUrl(id: string): string {
  return `/attachments/${encodeURIComponent(id)}/content`;
}

export function projectAttachment(attachment: Attachment): AttachmentView {
  return {
    id: attachment.id,
    filename: attachment.filename,
    contentType: attachment.contentType,
    size: attachment.size,
    sha256: attachment.sha256,
    createdAt: attachment.createdAt ?? 0,
    url: attachmentContentUrl(attachment.id),
  };
}
