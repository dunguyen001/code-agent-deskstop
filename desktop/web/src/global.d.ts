export {};

declare global {
  interface Window {
    agent: {
      startSession: () => Promise<string>;
      chat: (payload: any) => Promise<any>;
      approve: (payload: any) => Promise<any>;
      continue: (payload: any) => Promise<any>;
      interrupt: (payload: any) => Promise<any>;
      clear: (payload: any) => Promise<any>;
      onEvent: (handler: (evt: { type: string; data: any }) => void) => () => void;
    };
  }
}

