export type RepoRadioErrorCode =
  | "NOT_A_REPOSITORY"
  | "EMPTY_REPOSITORY"
  | "GIT_NOT_FOUND"
  | "GIT_FAILED"
  | "CLONE_FAILED"
  | "INVALID_OPTION"
  | "INVALID_REPORT"
  | "BUILD_MISSING"
  | "IO_FAILED";

export class RepoRadioError extends Error {
  readonly code: RepoRadioErrorCode;
  readonly exitCode: number;
  readonly hint?: string;

  constructor(code: RepoRadioErrorCode, message: string, options: { hint?: string; exitCode?: number } = {}) {
    super(message);
    this.name = "RepoRadioError";
    this.code = code;
    this.exitCode = options.exitCode ?? 1;
    this.hint = options.hint;
  }
}
