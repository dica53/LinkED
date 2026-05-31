declare module 'osc' {
  class UDPPort {
    constructor(options?: {
      localAddress?: string;
      localPort?: number;
      metadata?: boolean;
      [key: string]: unknown;
    });
    on(event: 'message', listener: (message: { address: string; args: Array<{ value: unknown }> }) => void): this;
    on(event: 'ready', listener: () => void): this;
    on(event: 'error', listener: (error: Error) => void): this;
    on(event: string, listener: (...args: unknown[]) => void): this;
    open(): void;
    close(): void;
  }

  const osc: {
    UDPPort: typeof UDPPort;
  };

  export default osc;
}
