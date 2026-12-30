/** Minimal ambient declaration of the optional native `node-pty` module. */
declare module "node-pty" {
  export interface IDisposable {
    dispose(): void;
  }
  export interface IExitEvent {
    exitCode: number;
    signal?: number;
  }
  export interface IPtyForkOptions {
    name?: string;
    cols?: number;
    rows?: number;
    cwd?: string;
    env?: NodeJS.ProcessEnv;
  }
  export interface IPty {
    readonly pid: number;
    onData(listener: (data: string) => void): IDisposable;
    onExit(listener: (event: IExitEvent) => void): IDisposable;
    write(data: string): void;
    resize(cols: number, rows: number): void;
    kill(signal?: string): void;
    pause(): void;
    resume(): void;
  }
  export function spawn(
    file: string,
    args: string[] | string,
    options: IPtyForkOptions
  ): IPty;
}
