/// <reference lib="es2020" />

declare namespace Deno {
  namespace env {
    function get(key: string): string | undefined;
  }
  function serve(
    handler: (req: Request) => Response | Promise<Response>,
  ): Promise<void>;
  function serve(
    options: { port?: number; hostname?: string },
    handler: (req: Request) => Response | Promise<Response>,
  ): Promise<void>;
}

declare const Deno: typeof Deno;
