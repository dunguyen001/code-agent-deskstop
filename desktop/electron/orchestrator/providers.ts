import OpenAI from "openai";

type ChatMessage = {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  name?: string;
  tool_calls?: any;
  tool_call_id?: string;
};

export type StreamChunk =
  | { type: "delta"; content: string }
  | {
      type: "done";
      message: string;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };

export interface AIProvider {
  readonly name: string;
  streamChat(params: {
    model: string;
    messages: ChatMessage[];
    temperature?: number;
    tools?: any[];
    toolRegistry?: Record<string, (args: any) => Promise<any>>;
    shouldApprove?: (name: string, args: any) => Promise<boolean>;
  }): AsyncGenerator<StreamChunk, void, unknown>;
}

export class OpenAICompatibleProvider implements AIProvider {
  readonly name: string;
  private client: OpenAI;

  constructor(opts: { name: string; baseUrl: string; apiKey?: string }) {
    this.name = opts.name;
    // console.log(`Using AI provider: ${opts.apiKey} (${opts.baseUrl})`);
    this.client = new OpenAI({ apiKey: opts.apiKey, baseURL: opts.baseUrl });
  }

  async *streamChat(params: {
    model: string;
    messages: ChatMessage[];
    temperature?: number;
    tools?: any[];
    toolRegistry?: Record<string, (args: any) => Promise<any>>;
    shouldApprove?: (name: string, args: any) => Promise<boolean>;
  }): AsyncGenerator<StreamChunk> {
    // Tool-aware loop (non-streamed for function-calls, streamed for final text)
    const msgs: ChatMessage[] = [...params.messages];
    let finalMessage = '';

    while (true) {
      const resp = await this.client.chat.completions.create({
        model: params.model,
        temperature: params.temperature ?? 0.2,
        messages: msgs as any,
        tools: params.tools as any,
        stream: false,
      });

      const choice = resp.choices?.[0];
      const msg: any = choice?.message ?? {};
      const toolCalls = msg.tool_calls ?? [];

      if (toolCalls.length > 0 && params.toolRegistry) {
        // Append assistant message with tool calls
        msgs.push({ role: 'assistant', content: msg.content ?? '', tool_calls: toolCalls });

        for (const tc of toolCalls) {
          const name: string = tc.function?.name;
          const argsStr: string = tc.function?.arguments ?? '{}';
          let args: any = {};
          try { args = JSON.parse(argsStr); } catch { args = { __raw: argsStr }; }

          let approved = true;
          if (params.shouldApprove) {
            approved = await params.shouldApprove(name, args);
          }
          if (!approved) {
            const denial = { success: false, error: 'User denied change' };
            msgs.push({ role: 'tool', content: JSON.stringify(denial), tool_call_id: tc.id });
            continue;
          }

          const fn = params.toolRegistry[name];
          let result: any;
          if (!fn) {
            result = { success: false, error: `Unknown tool: ${name}` };
          } else {
            try {
              result = await fn(args);
            } catch (e: any) {
              result = { success: false, error: String(e?.message ?? e) };
            }
          }

          msgs.push({ role: 'tool', content: JSON.stringify(result), tool_call_id: tc.id });
        }
        // Continue loop to let the model produce a final answer based on tool results
        continue;
      }

      // No tool calls, deliver content (stream it in small chunks)
      finalMessage = msg.content ?? '';
      if (finalMessage) {
        // Chunk to ~500 chars per delta for UI feedback
        const size = 500;
        for (let i = 0; i < finalMessage.length; i += size) {
          const chunk = finalMessage.slice(i, i + size);
          yield { type: 'delta', content: chunk };
        }
      }
      yield { type: 'done', message: finalMessage };
      break;
    }
  }
}

export function makeProviderFromEnv(): {
  provider: AIProvider;
  model: string;
} | null {
  const providerName = process.env.AI_PROVIDER || "openai";
  const model =
    process.env.AI_MODEL ||
    (providerName === "groq" ? "llama-3.1-70b-versatile" : "gpt-4o-mini");
  let baseUrl = process.env.AI_BASE_URL;
  let apiKey = process.env.AI_API_KEY;

  if (!baseUrl) {
    if (providerName === "openai") baseUrl = "https://api.openai.com/v1";
    else if (providerName === "groq")
      baseUrl = "https://api.groq.com/openai/v1";
    else if (providerName === "lmstudio") baseUrl = "http://localhost:1234/v1";
    else baseUrl = "https://api.openai.com/v1";
  }

  const provider = new OpenAICompatibleProvider({
    name: providerName,
    baseUrl,
    apiKey,
  });
  return { provider, model };
}
