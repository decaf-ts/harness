/**
 * @module shared/workflowForm
 * @description The single rule deciding whether a workflow block carries a written answer form.
 * @summary Framework-free: the server validation and executor and the studio-workflows screens call it so
 * they agree on `config.schema` being present and non-blank.
 */
/**
 * @description Whether a block has a written answer form in `config.schema`
 * @summary Only an `llm` or `agent` block has a form; any value other than absent, null or a blank
 * string counts as written, so validation can report a schema that is not text.
 * @param {{ kind?: string; config?: Record<string, unknown> | null } | undefined} block - the block to read.
 * @return {boolean} `true` when `config.schema` is written.
 * @function hasAnswerForm
 * @category Workflow
 * @memberOf module:shared/workflowForm
 */
export function hasAnswerForm(
  block:
    | { kind?: string; config?: Record<string, unknown> | null }
    | undefined
): boolean {
  if (!block || (block.kind !== "llm" && block.kind !== "agent")) return false;
  const schema = (block.config ?? {})["schema"];
  return (
    schema !== undefined &&
    schema !== null &&
    !(typeof schema === "string" && !schema.trim().length)
  );
}
