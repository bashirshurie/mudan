import { z } from 'zod';
import { constraint, hints, Intent } from './intent';

export const model = 'gemini-3.5-flash-lite';
export type Options = { key?: string; model?: string; enabled: boolean; verified: boolean; assetPrefix: string };
export function configured(o: Options) {
    return Boolean(o.enabled && o.verified && o.model === model && o.key?.trim());
}
const goal = z.enum(['compare', 'value', 'premium', 'recent', 'unclear']);
const output = z.strictObject({ goal });
type Outcome =
    | { reason: 'live'; goal: z.infer<typeof goal>; tokens: number }
    | {
          reason:
              | 'auth'
              | 'quota'
              | 'model'
              | 'server'
              | 'refusal'
              | 'invalid'
              | 'timeout'
              | 'network'
              | 'local'
              | 'private';
      };
export function signals(intent: Intent, so: boolean) {
    const f = constraint.safeParse(intent.filters);
    if (!intent.safe || !f.success || f.data.term || intent.unknown.length || intent.ambiguous) return;
    if (f.data.sort || intent.cue !== 'browse' || intent.detail || !intent.hint) return;
    // The model only needs a fixed phrase and locale. All catalog constraints stay local.
    return {
        language: so ? 'so' : 'en',
        preference: z.enum(hints).parse(intent.hint),
    };
}
export async function generate(
    options: Options,
    intent: Intent,
    so: boolean,
    send: typeof fetch = fetch,
): Promise<Outcome> {
    if (!configured(options)) return { reason: 'local' };
    const approved = signals(intent, so);
    if (!approved) return { reason: 'private' };
    const signal = AbortSignal.timeout(12000);
    try {
        const response = await send(
            'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
            {
                method: 'POST',
                redirect: 'error',
                signal,
                credentials: 'omit',
                headers: { 'Content-Type': 'application/json', 'x-goog-api-key': options.key! },
                body: JSON.stringify({
                    contents: [
                        {
                            role: 'user',
                            parts: [
                                {
                                    text:
                                        'Classify this English or Somali shopping phrase. Choose compare for weighing two options or a difference in prices, value for affordability, premium for a splurge, recent for new arrivals, or unclear if uncertain. Return only JSON.\n' +
                                        JSON.stringify(approved),
                                },
                            ],
                        },
                    ],
                    generationConfig: {
                        maxOutputTokens: 256,
                        responseMimeType: 'application/json',
                        responseJsonSchema: {
                            type: 'object',
                            properties: { goal: { type: 'string', enum: goal.options } },
                            required: ['goal'],
                            additionalProperties: false,
                        },
                    },
                }),
            },
        );
        if (!response.ok) {
            await response.body?.cancel();
            return {
                reason:
                    response.status === 429
                        ? 'quota'
                        : [400, 401, 403].includes(response.status)
                          ? 'auth'
                          : response.status === 404
                            ? 'model'
                            : 'server',
            };
        }
        const raw = await response.text();
        if (raw.length > 32768) return { reason: 'invalid' };
        try {
            const data = JSON.parse(raw);
            const candidate = data?.candidates?.[0];
            if (
                data?.promptFeedback?.blockReason ||
                (candidate?.finishReason && candidate.finishReason !== 'STOP')
            )
                return { reason: 'refusal' };
            if (data?.candidates?.length !== 1 || candidate?.finishReason !== 'STOP')
                return { reason: 'invalid' };
            const answer = candidate.content.parts.filter((p: { thought?: boolean }) => !p.thought);
            if (answer.length !== 1 || typeof answer[0].text !== 'string' || answer[0].text.length > 128)
                return { reason: 'invalid' };
            const result = output.parse(JSON.parse(answer[0].text));
            const tokens = z.int().min(0).max(10000).catch(0).parse(data.usageMetadata?.totalTokenCount);
            return { reason: 'live', goal: result.goal, tokens };
        } catch {
            return { reason: 'invalid' };
        }
    } catch (e) {
        return {
            reason:
                signal.aborted || (e instanceof Error && ['AbortError', 'TimeoutError'].includes(e.name))
                    ? 'timeout'
                    : 'network',
        };
    }
}
