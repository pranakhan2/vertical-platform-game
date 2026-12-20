/**
 * EventBus and Registry tests.
 */
import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import { Registry } from '../src/core/Registry';

interface TestEvents {
  ping: { n: number };
}

describe('EventBus', () => {
  it('delivers, unsubscribes and supports once', () => {
    const bus = new EventBus<TestEvents>();
    const seen: number[] = [];
    const off = bus.on('ping', (e) => seen.push(e.n));
    bus.once('ping', (e) => seen.push(e.n * 10));
    bus.emit('ping', { n: 1 });
    bus.emit('ping', { n: 2 });
    off();
    bus.emit('ping', { n: 3 });
    expect(seen).toEqual([1, 10, 2]);
  });

  it('isolates a throwing listener from the others', () => {
    const bus = new EventBus<TestEvents>();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const after = vi.fn();
    bus.on('ping', () => {
      throw new Error('boom');
    });
    bus.on('ping', after);
    bus.emit('ping', { n: 1 });
    expect(after).toHaveBeenCalledOnce();
    spy.mockRestore();
  });
});

describe('Registry', () => {
  it('keeps order and rejects duplicate ids', () => {
    const registry = new Registry<{ id: string }>('thing');
    registry.register({ id: 'a' });
    registry.register({ id: 'b' });
    expect(registry.all().map((x) => x.id)).toEqual(['a', 'b']);
    expect(() => registry.register({ id: 'a' })).toThrow(/Duplicate thing/);
    expect(() => registry.require('zzz')).toThrow(/Unknown thing/);
  });
});
