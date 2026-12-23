/**
 * @module harness/core/gpu/detect
 * @description Reads what the programs of the machine say about its graphics card
 * @summary Ported from the DSH (`tools/voice/host/gpu`).
 */
import type { GpuCard, GpuVariant } from "./types";

/**
 * @description The drivers a card takes, the preferred one first
 * @param {GpuCard | null} card - the card of the machine.
 * @return {GpuVariant[]} empty without a card.
 * @function gpuVariants
 */
export function gpuVariants(card: GpuCard | null | undefined): GpuVariant[] {
  if (!card) return [];
  return card.vendor === "nvidia" && card.computeCapability >= 6.1 ? ["cuda", "vulkan"] : ["vulkan"];
}

/**
 * @description Reads `nvidia-smi --query-gpu=name,compute_cap --format=csv,noheader`
 * @param {string} output - what the program printed.
 * @return {GpuCard | null} the weakest card listed, or `null`.
 * @function parseNvidiaSmi
 */
export function parseNvidiaSmi(output: string): GpuCard | null {
  const cards = output.split(/\r?\n/).flatMap((line) => {
    const [name = "", capability = ""] = line.split(",").map((part) => part.trim());
    const computeCapability = Number(capability);
    return name && capability && Number.isFinite(computeCapability)
      ? [{ vendor: "nvidia" as const, name, computeCapability }]
      : [];
  });
  return cards.sort((left, right) => left.computeCapability - right.computeCapability)[0] ?? null;
}

/**
 * @description Reads `lspci -mm` for an AMD or Intel card
 * @param {string} output - what the program printed.
 * @return {GpuCard | null} the first one, or `null`.
 * @function parseLspci
 */
export function parseLspci(output: string): GpuCard | null {
  const line = output
    .split(/\r?\n/)
    .find((row) => /VGA compatible controller|3D controller/i.test(row) && /AMD|ATI\b|Intel/i.test(row));
  if (!line) return null;
  // The class and the maker are quoted too; the name of the device is the third quoted field.
  const quoted = [...line.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
  return { vendor: /AMD|ATI\b/i.test(line) ? "amd" : "intel", name: quoted[2] ?? line };
}
