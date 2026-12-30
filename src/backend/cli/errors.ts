import { HarnessError } from "../../shared/errors";

export class CliError extends HarnessError {
  constructor(
    message: string | Error | unknown,
    name = "CliError",
    code = 1
  ) {
    super(message, name, code);
  }
}

export function asCliError(
  error: unknown,
  message: string,
  name = "CliError",
  code = 1
): CliError {
  if (error instanceof CliError) return error;
  const detail = error instanceof Error ? error.message : String(error);
  return new CliError(`${message}: ${detail}`, name, code);
}
