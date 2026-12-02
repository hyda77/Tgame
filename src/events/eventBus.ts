// 이벤트 시스템: "무슨 일이 생겼다"는 신호를 보내고, 듣고 싶은 쪽이 각자 반응한다.
// 새 기능(업적, 대사, 사기 변화 등)은 신호를 듣기만 하면 되고 기존 코드를 고치지 않는다.

export type Listener<P> = (payload: P) => void;

export class EventBus<E extends object> {
  private listeners: { [K in keyof E]?: Listener<E[K]>[] } = {};

  /** 신호를 듣기 시작한다. 돌려받은 함수를 부르면 듣기를 멈춘다. */
  on<K extends keyof E>(name: K, fn: Listener<E[K]>): () => void {
    (this.listeners[name] ??= []).push(fn);
    return () => {
      this.listeners[name] = (this.listeners[name] ?? []).filter((f) => f !== fn);
    };
  }

  emit<K extends keyof E>(name: K, payload: E[K]): void {
    for (const fn of this.listeners[name] ?? []) fn(payload);
  }
}
