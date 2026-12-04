/**
 * The command handle's notice: one notification for each commit however many components ask, told at once where the
 * wrapper takes no part, and `sameData` for the values a host passes as new literals.
 */
import { describe, expect, it } from "@jest/globals";
import { createCommandNotice, sameData, type TilingCommandNotice } from "../engine/command-notice";

function watched(): { readonly notice: TilingCommandNotice; readonly calls: () => number } {
  const notice: TilingCommandNotice = createCommandNotice();
  let calls = 0;
  notice.subscribe((): void => {
    calls += 1;
  });
  return { notice, calls: (): number => calls };
}

describe("a commit is told once", (): void => {
  it("the inner renderer alone is told at once, once", (): void => {
    const { notice, calls } = watched();
    notice.begin(false);
    notice.ask(false);
    notice.ask(false);
    expect({ calls: calls(), version: notice.version() }).toEqual({ calls: 1, version: 1 });
  });

  it("with the wrapper in the commit, the inner ask waits for the settle, and the wrapper's ask joins it", (): void => {
    const { notice, calls } = watched();
    notice.begin(false);
    notice.begin(true);
    notice.ask(false);
    expect(calls()).toBe(0);
    notice.ask(true);
    notice.settle();
    expect({ calls: calls(), version: notice.version() }).toEqual({ calls: 1, version: 1 });
  });

  it("a settle with nothing asked tells no one", (): void => {
    const { notice, calls } = watched();
    notice.begin(true);
    notice.settle();
    expect({ calls: calls(), version: notice.version() }).toEqual({ calls: 0, version: 0 });
  });

  it("an ask that was not settled does not carry into the next commit", (): void => {
    const { notice, calls } = watched();
    notice.begin(true);
    notice.ask(false);
    notice.begin(true);
    notice.settle();
    expect(calls()).toBe(0);
  });

  it("effects that run again in the same commit tell once", (): void => {
    const { notice, calls } = watched();
    notice.begin(true);
    notice.ask(true);
    notice.settle();
    notice.ask(true);
    notice.settle();
    expect(calls()).toBe(1);
    notice.begin(true);
    notice.ask(true);
    notice.settle();
    expect(calls()).toBe(2);
  });

  it("a commit of the inner renderer alone after a commit with the wrapper is told at once", (): void => {
    const { notice, calls } = watched();
    notice.begin(false);
    notice.begin(true);
    notice.ask(true);
    notice.settle();
    notice.begin(false);
    notice.ask(false);
    expect({ calls: calls(), version: notice.version() }).toEqual({ calls: 2, version: 2 });
  });

  it("listeners are copied before they are told, and an unsubscribed one hears nothing", (): void => {
    const notice: TilingCommandNotice = createCommandNotice();
    const heard: string[] = [];
    const unsubscribeFirst: () => void = notice.subscribe((): void => {
      heard.push("first");
      unsubscribeFirst();
      notice.subscribe((): void => {
        heard.push("late");
      });
    });
    notice.subscribe((): void => {
      heard.push("second");
    });
    notice.begin(false);
    notice.ask(false);
    expect(heard).toEqual(["first", "second"]);
    notice.begin(false);
    notice.ask(false);
    expect(heard).toEqual(["first", "second", "second", "late"]);
  });
});

describe("sameData", (): void => {
  it("compares plain values, arrays and objects by value", (): void => {
    expect(sameData({ a: 1, b: { c: [1, 2] } }, { b: { c: [1, 2] }, a: 1 })).toBe(true);
    expect(sameData(["x", "y"], ["x", "y"])).toBe(true);
    expect(sameData(undefined, undefined)).toBe(true);
  });

  it("tells a different value, key, length, order or kind", (): void => {
    expect(sameData({ a: 1 }, { a: 2 })).toBe(false);
    expect(sameData({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(sameData({ a: undefined }, { b: undefined })).toBe(false);
    expect(sameData(["x"], ["x", "y"])).toBe(false);
    expect(sameData(["x", "y"], ["y", "x"])).toBe(false);
    expect(sameData([], {})).toBe(false);
    expect(sameData(null, {})).toBe(false);
    expect(sameData(1, "1")).toBe(false);
  });
});
