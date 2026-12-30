import type { InstructionFile, InstructionPrecedence } from "./types";

export const INSTRUCTION_PRECEDENCE: readonly InstructionPrecedence[] = [
  "user-global",
  "project-root",
  "project-ancestor",
  "project-cwd",
];

const PRECEDENCE_RANK: Record<InstructionPrecedence, number> = {
  "user-global": 0,
  "project-root": 1,
  "project-ancestor": 2,
  "project-cwd": 3,
};

export const INSTRUCTION_SECTION_ORDER_BASE = 60;
export const INSTRUCTION_SECTION_ORDER_STEP = 1;

export function precedenceRank(precedence: InstructionPrecedence): number {
  return PRECEDENCE_RANK[precedence] ?? Number.MAX_SAFE_INTEGER;
}

export interface InstructionOrderKey {
  precedence: InstructionPrecedence;
  depth: number;
  candidate: number;
  displayPath: string;
}

export function compareInstructionOrder(
  left: InstructionOrderKey,
  right: InstructionOrderKey
): number {
  const rank = precedenceRank(left.precedence) - precedenceRank(right.precedence);
  if (rank !== 0) return rank;
  if (left.depth !== right.depth) return left.depth - right.depth;
  if (left.candidate !== right.candidate) return left.candidate - right.candidate;
  return left.displayPath.localeCompare(right.displayPath);
}

export function orderInstructionFiles(
  files: readonly InstructionFile[]
): InstructionFile[] {
  return [...files].sort(compareInstructionOrder);
}
