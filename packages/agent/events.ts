import type { AgentEvent, AgentState } from './protocol.ts';

const heartbeat = 5000;

export function agentEvents() {
  const subscribers = new Set<ReadableStreamDefaultController<Uint8Array>>();
  const encoder = new TextEncoder();
  const encode = (event: AgentEvent) => encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
  let timer: ReturnType<typeof setInterval> | undefined;
  function remove(controller: ReadableStreamDefaultController<Uint8Array>) {
    subscribers.delete(controller);
    if (!subscribers.size) {
      clearInterval(timer);
      timer = undefined;
    }
  }
  function broadcast(chunk: Uint8Array) {
    for (const controller of subscribers) {
      try {
        controller.enqueue(chunk);
      } catch {
        remove(controller);
      }
    }
  }
  function publish(event: AgentEvent) {
    if (subscribers.size) {
      broadcast(encode(event));
    }
  }
  return {
    publish,
    subscribe({ state, expire }: { state: AgentState; expire: () => void }) {
      let subscription: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          subscription = controller;
          controller.enqueue(encode({ type: 'state', state }));
          if (!state.status) {
            controller.close();
            return;
          }
          subscribers.add(controller);
          timer ??= setInterval(() => {
            expire();
            broadcast(encoder.encode(': heartbeat\n\n'));
          }, heartbeat);
        },
        cancel() {
          remove(subscription);
        },
      });
      return new Response(body, {
        headers: {
          'content-type': 'text/event-stream',
          'cache-control': 'no-store, no-transform',
          'x-accel-buffering': 'no',
        },
      });
    },
    finish(state: () => AgentState) {
      if (!subscribers.size) {
        return;
      }
      try {
        publish({ type: 'state', state: state() });
      } finally {
        for (const controller of subscribers) {
          remove(controller);
          controller.close();
        }
      }
    },
  };
}
