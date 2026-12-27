export class Emitter<M> {
  private map = new Map<keyof M, Set<(p: never) => void>>();
  on<K extends keyof M>(k: K, f: (p: M[K]) => void) {
    let s = this.map.get(k);
    if (!s) this.map.set(k, (s = new Set()));
    s.add(f as (p: never) => void);
    return () => s.delete(f as (p: never) => void);
  }
  emit<K extends keyof M>(k: K, p: M[K]) { this.map.get(k)?.forEach((f) => (f as (p: M[K]) => void)(p)); }
  clear() { this.map.clear(); }
}
