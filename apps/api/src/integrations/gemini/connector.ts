import { GoogleGenAI } from '@google/genai';
import type {
  AiProviderConnector,
  ConnectorContext,
  StructuredGenerationRequest,
  ToolLoopRequest,
  ToolLoopResult,
} from '../core/types.js';

export const DEFAULT_GEMINI_FAST_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_GEMINI_REASONING_MODEL = 'gemini-4-hydrogen';

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced?.[1]?.trim() ?? trimmed;
}

export class GeminiConnector implements AiProviderConnector {
  readonly id = 'gemini';
  readonly name = 'Google Gemini AI';
  readonly kind = 'ai_provider' as const;
  readonly capabilities = ['ai.structured', 'ai.chat'] as const;

  private resolveModel(ctx: ConnectorContext, tier: 'fast' | 'reasoning'): string {
    if (tier === 'reasoning') {
      return (ctx.config.reasoningModel as string | undefined) || DEFAULT_GEMINI_REASONING_MODEL;
    }
    return (ctx.config.fastModel as string | undefined) || DEFAULT_GEMINI_FAST_MODEL;
  }

  async healthCheck(ctx: ConnectorContext): Promise<{ ok: boolean; message?: string }> {
    const apiKey = ctx.credentials.apiKey;
    if (!apiKey) return { ok: false, message: 'Missing Gemini API key' };

    try {
      const ai = new GoogleGenAI({ apiKey });
      const model = this.resolveModel(ctx, 'fast');
      const interaction = await ai.interactions.create({
        model,
        input: 'Respond with the word OK.',
        store: false,
      });

      const text = interaction.output_text?.trim() ?? '';
      return {
        ok: text.length > 0,
        message: `Connected (${model})`,
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Unable to reach Gemini API',
      };
    }
  }

  async generateStructured<T>(
    ctx: ConnectorContext,
    req: StructuredGenerationRequest<T>
  ): Promise<T> {
    const apiKey = ctx.credentials.apiKey;
    if (!apiKey) {
      throw new Error('Gemini API key is missing');
    }

    const ai = new GoogleGenAI({ apiKey });
    const model = this.resolveModel(ctx, req.tier);

    const interaction = await ai.interactions.create({
      model,
      system_instruction: req.systemInstruction,
      input: req.input,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: req.jsonSchema,
      },
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      throw new Error(`Gemini (${model}) returned an empty structured response`);
    }

    const parsedJson = JSON.parse(extractJsonText(rawText));
    return req.zodSchema.parse(parsedJson);
  }

  async runToolLoop(ctx: ConnectorContext, req: ToolLoopRequest): Promise<ToolLoopResult> {
    const apiKey = ctx.credentials.apiKey;
    if (!apiKey) {
      throw new Error('Gemini API key is missing');
    }

    const ai = new GoogleGenAI({ apiKey });
    const model = this.resolveModel(ctx, req.tier);
    const maxRounds = req.maxRounds ?? 5;
    const toolByName = new Map(req.tools.map((t) => [t.name, t]));
    const toolSpecs = req.tools.map((t) => ({
      type: 'function' as const,
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    }));

    // Stateless tool-calling transcript (store: false)
    const steps: Array<Record<string, unknown>> = [
      {
        type: 'user_input',
        content: [{ type: 'text', text: req.userPrompt }],
      },
    ];

    const toolsUsed: string[] = [];

    for (let round = 0; round < maxRounds; round += 1) {
      const interaction = await ai.interactions.create({
        model,
        system_instruction: req.systemInstruction,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        input: steps as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        tools: toolSpecs as any,
        store: false,
      });

      const returnedSteps = (interaction.steps ?? []) as Array<Record<string, unknown>>;
      const functionCalls = returnedSteps.filter((s) => s.type === 'function_call');

      if (functionCalls.length === 0) {
        return {
          text: interaction.output_text?.trim() || 'I could not generate an answer from the data.',
          toolsUsed,
        };
      }

      // Append model's function_call (and any thought) steps before providing function_result steps
      for (const s of returnedSteps) {
        if (s.type === 'function_call' || s.type === 'thought') {
          steps.push(s);
        }
      }

      for (const fc of functionCalls) {
        const name = String(fc.name ?? '');
        const callId = String(fc.id ?? '');
        const args =
          fc.arguments && typeof fc.arguments === 'object'
            ? (fc.arguments as Record<string, unknown>)
            : {};

        const tool = toolByName.get(name);
        if (!tool) {
          steps.push({
            type: 'function_result',
            call_id: callId,
            name,
            is_error: true,
            result: JSON.stringify({ error: `Unknown tool: ${name}` }),
          });
          continue;
        }

        if (!toolsUsed.includes(name)) toolsUsed.push(name);

        try {
          const result = await tool.execute(args);
          steps.push({
            type: 'function_result',
            call_id: callId,
            name,
            result: JSON.stringify(result),
          });
        } catch (err) {
          steps.push({
            type: 'function_result',
            call_id: callId,
            name,
            is_error: true,
            result: JSON.stringify({
              error: err instanceof Error ? err.message : 'Tool execution error',
            }),
          });
        }
      }
    }

    // Final synthesis pass without tools if loop hit maxRounds
    const finalInteraction = await ai.interactions.create({
      model,
      system_instruction: req.systemInstruction,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      input: steps as any,
      store: false,
    });

    return {
      text: finalInteraction.output_text?.trim() || 'Reached query limit before completing answer.',
      toolsUsed,
    };
  }
}
