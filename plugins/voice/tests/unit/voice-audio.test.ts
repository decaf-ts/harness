import { describe, expect } from "vitest";
import { cutAtPauses, dropSilenceArtifact, joinPieces, type AudioPiece } from "../../src/shared/audio/index.js";

const RATE = 16_000;

/** Loud samples that differ from place to place, so a lost or moved sample shows. */
const speech = (seconds: number) =>
  Int16Array.from({ length: Math.round(seconds * RATE) }, (_, i) => (i % 2 ? 1 : -1) * (3000 + (i % 997)));

/** The pieces put together again, without their overlaps. */
const rebuilt = (pieces: AudioPiece[]) =>
  pieces.flatMap((piece) => Array.from(piece.samples.subarray((piece.overlapMs * RATE) / 1000)));

const joined = (...texts: [string, number][]) =>
  joinPieces(texts.map(([text, overlapMs]) => ({ text, overlapMs })));

describe("the cut and the join of a long recording", () => {
  it("C19 cuts in the quietest moment", () => {
    expect(cutAtPauses(new Int16Array())).toEqual([]);
    expect(cutAtPauses(speech(20))).toHaveLength(1);
    expect(cutAtPauses(speech(20.1))).toHaveLength(2);

    const long = speech(600);
    const pieces = cutAtPauses(long);
    expect(pieces.every((piece) => piece.samples.length <= 20 * RATE)).toBe(true);
    expect(Buffer.from(Int16Array.from(rebuilt(pieces)).buffer).equals(Buffer.from(long.buffer))).toBe(true);
    // Each piece is a copy, so its buffer holds nothing else.
    expect(pieces[0].samples.buffer.byteLength).toBe(pieces[0].samples.byteLength);

    const paused = speech(30);
    paused.fill(0, 17.3 * RATE, 17.4 * RATE);
    const [first, second] = cutAtPauses(paused);
    expect(first.samples.length).toBe(17.35 * RATE);
    expect(second.overlapMs).toBe(0);
    expect(second.samples.length).toBe(paused.length - first.samples.length);
  });

  it("C20 removes the words said twice", () => {
    const recording = speech(30);
    const [first, second] = cutAtPauses(recording);
    expect(second.overlapMs).toBe(1000);
    expect(second.samples.subarray(0, RATE)).toEqual(first.samples.subarray(-RATE));

    expect(joined(["eu quero abrir", 0], ["abrir a porta", 1000])).toBe("eu quero abrir a porta");
    expect(joined(["eu quero abrir.", 0], ["Abrir a porta", 1000])).toBe("eu quero abrir a porta");
    expect(joined(["eu quero abrir.", 0], ["abrir a porta", 0])).toBe("eu quero abrir. abrir a porta");
    // Nothing new after the repetition: the full stop stays.
    expect(joined(["eu quero abrir.", 0], ["abrir", 1000])).toBe("eu quero abrir.");
    // One short word is not proof of a repetition.
    expect(joined(["vou a", 0], ["a casa", 1000])).toBe("vou a a casa");
  });

  it("C21 joins the pieces in order", () => {
    expect(joined(["a", 0], ["", 0], ["b", 0])).toBe("a b");
    expect(joined([" um  dois ", 0], ["tres", 0])).toBe("um dois tres");
    expect(joinPieces([])).toBe("");
    expect(joined(["abre a porta", 0], ["", 1000], ["porta da frente", 1000])).toBe("abre a porta porta da frente");
  });

  it("C22 drops what is invented in silence", () => {
    const phrases = [
      "thank you", "thank you so much", "thank you for watching", "thanks for watching", "thank you very much",
      "see you", "see you in the next video", "see you in the next lecture",
      "legendas pela comunidade amara.org", "amara.org", "subtitles by the amara.org community",
      "ouvindo", "uh", "um", "hmm", "mmm", "mhm",
    ];
    for (const phrase of [...phrases, "Thank you for watching.", "[Music]", "(applause)", "...", "<|0.00|>", "  "]) {
      expect([phrase, dropSilenceArtifact(phrase)]).toEqual([phrase, ""]);
    }
    for (const said of ["tchau", "bye", "thank you for the report", "um carro"]) {
      expect(dropSilenceArtifact(said)).toBe(said);
    }
  });
});
