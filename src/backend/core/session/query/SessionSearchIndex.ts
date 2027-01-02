import type { SessionEventSearchDocument } from "./interfaces";

export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}_]+/gu) ?? [];
}

/**
 * @description Bounded in-memory token index for session event text
 * @summary Maps a session to token -> event seqs. It is a pure cache: it can be
 * rebuilt from the log at any time and never is the source of truth. Events
 * are append-only, so adding a document is the only mutation needed to keep a
 * built index consistent.
 * @class SessionSearchIndex
 * @category Session
 */
export class SessionSearchIndex {
  private readonly byToken = new Map<string, Map<string, Set<number>>>();
  private readonly bySeq = new Map<string, Map<number, string[]>>();

  rebuild(
    sessionId: string,
    documents: readonly SessionEventSearchDocument[]
  ): void {
    this.clearSession(sessionId);
    for (const document of documents) this.add(document);
  }

  add(document: SessionEventSearchDocument): void {
    const tokens = tokenize(document.text);
    if (tokens.length === 0) return;
    const unique = [...new Set(tokens)];
    let tokenMap = this.byToken.get(document.sessionId);
    if (!tokenMap) {
      tokenMap = new Map();
      this.byToken.set(document.sessionId, tokenMap);
    }
    for (const token of unique) {
      let seqs = tokenMap.get(token);
      if (!seqs) {
        seqs = new Set();
        tokenMap.set(token, seqs);
      }
      seqs.add(document.seq);
    }
    let seqMap = this.bySeq.get(document.sessionId);
    if (!seqMap) {
      seqMap = new Map();
      this.bySeq.set(document.sessionId, seqMap);
    }
    seqMap.set(document.seq, unique);
  }

  query(sessionId: string, query: string): Set<number> {
    const tokens = tokenize(query);
    if (tokens.length === 0) return new Set();
    const tokenMap = this.byToken.get(sessionId);
    if (!tokenMap) return new Set();
    let matched: Set<number> | undefined;
    for (const token of tokens) {
      const seqs = tokenMap.get(token);
      if (!seqs || seqs.size === 0) return new Set();
      if (matched === undefined) {
        matched = new Set(seqs);
      } else {
        matched = new Set([...matched].filter((seq) => seqs.has(seq)));
      }
      if (matched.size === 0) return matched;
    }
    return matched ?? new Set();
  }

  tokensOf(sessionId: string, seq: number): string[] {
    return [...(this.bySeq.get(sessionId)?.get(seq) ?? [])];
  }

  clearSession(sessionId: string): void {
    this.byToken.delete(sessionId);
    this.bySeq.delete(sessionId);
  }

  clear(): void {
    this.byToken.clear();
    this.bySeq.clear();
  }
}

export function countTokenHits(
  index: SessionSearchIndex,
  sessionId: string,
  document: SessionEventSearchDocument,
  queryTokens: readonly string[]
): number {
  const documentTokens = new Set(index.tokensOf(sessionId, document.seq));
  let hits = 0;
  for (const token of queryTokens) {
    if (documentTokens.has(token)) hits += 1;
  }
  return hits;
}
