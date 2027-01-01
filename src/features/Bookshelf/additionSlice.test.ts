import type { UnknownAction } from "@reduxjs/toolkit";
import { describe, expect, it } from "vitest";
import { bookAdditionProgressed } from "../../store/actions";
import { createBasePreloadedState } from "../../test/utils";
import additionReducer, { selectBookAdditionProgress } from "./additionSlice";
import { addBooksToBookshelf } from "./slice";

describe("bookAddition slice", () => {
  const arg = (count: number) => ({
    collectionId: null,
    seriesId: null,
    paths: Array.from({ length: count }, (_, i) => `/${i}.zip`),
  });
  const start = (id: string, count: number) => addBooksToBookshelf.pending(id, arg(count));
  const progress = (requestId: string, done: number) => bookAdditionProgressed({ requestId, done });
  const finish = (id: string, count: number) =>
    addBooksToBookshelf.fulfilled({ added: count, alreadyThere: 0, failures: [] }, id, arg(count));
  const fail = (id: string, count: number) =>
    addBooksToBookshelf.rejected(new Error("database"), id, arg(count));
  /** The state after the actions, as the rest of the app reads it. */
  const stateAfter = (...actions: UnknownAction[]) => ({
    ...createBasePreloadedState(),
    bookAddition: actions.reduce(additionReducer, additionReducer(undefined, { type: "init" })),
  });

  it("is null while nothing is added", () => {
    expect(selectBookAdditionProgress(stateAfter())).toBeNull();
  });

  it("counts each path once", () => {
    const paths = ["/a.zip", "/b.zip", "/a.zip"];
    const state = stateAfter(addBooksToBookshelf.pending("a", { ...arg(0), paths }));
    expect(selectBookAdditionProgress(state)).toEqual({ done: 0, total: 2 });
  });

  it("ignores a smaller number that arrives late", () => {
    const state = stateAfter(start("a", 3), progress("a", 2), progress("a", 1));
    expect(selectBookAdditionProgress(state)).toEqual({ done: 2, total: 3 });
  });

  it("ignores a number for an addition that is over", () => {
    const state = stateAfter(start("a", 3), finish("a", 3), progress("a", 3));
    expect(selectBookAdditionProgress(state)).toBeNull();
  });

  it("sums the running additions and never goes back when one ends", () => {
    const both = [start("a", 5), start("b", 3), progress("a", 5), progress("b", 1)];
    expect(selectBookAdditionProgress(stateAfter(...both))).toEqual({ done: 6, total: 8 });
    expect(selectBookAdditionProgress(stateAfter(...both, finish("a", 5)))).toEqual({
      done: 6,
      total: 8,
    });
    expect(
      selectBookAdditionProgress(stateAfter(...both, finish("a", 5), finish("b", 3))),
    ).toBeNull();
  });

  it("ends an addition that failed as a whole", () => {
    expect(selectBookAdditionProgress(stateAfter(start("a", 5), fail("a", 5)))).toBeNull();
    const state = stateAfter(
      start("a", 5),
      start("b", 3),
      progress("a", 2),
      progress("b", 1),
      fail("a", 5),
    );
    expect(selectBookAdditionProgress(state)).toEqual({ done: 6, total: 8 });
  });

  it("returns the same object while nothing changed", () => {
    const state = stateAfter(start("a", 3));
    expect(selectBookAdditionProgress({ ...state })).toBe(selectBookAdditionProgress(state));
  });
});
