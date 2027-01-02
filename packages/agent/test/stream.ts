export function stream({ reasoningTokens, ...item }: Record<string, unknown>) {
  const inputTokens = 10;
  const textTokens = 5;
  const usage =
    typeof reasoningTokens === 'number'
      ? {
          input_tokens: inputTokens,
          output_tokens: reasoningTokens + textTokens,
          total_tokens: inputTokens + reasoningTokens + textTokens,
          output_tokens_details: { reasoning_tokens: reasoningTokens },
        }
      : undefined;
  const events = [
    { type: 'response.output_item.added', output_index: 0, item: { ...item, arguments: '' } },
    ...(item.type === 'message'
      ? [{ type: 'response.output_text.delta', item_id: item.id, delta: 'Done' }]
      : []),
    { type: 'response.output_item.done', output_index: 0, item },
    { type: 'response.completed', response: { usage } },
  ];
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''), {
    headers: { 'content-type': 'text/event-stream' },
  });
}
