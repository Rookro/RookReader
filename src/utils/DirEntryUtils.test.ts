import { describe, expect, it } from "vitest";
import fixture from "../test/fixtures/binaryPayloads.json";
import { decodeDirListing } from "./DirEntryUtils";

const { bytes, ...listing } = fixture.dirEntries;

describe("decodeDirListing", () => {
  it("reads the shared fixture's listing", () => {
    expect(decodeDirListing(Uint8Array.from(bytes).buffer)).toEqual(listing);
  });

  it("reads a folder that lists nothing, with and without images", () => {
    expect(decodeDirListing(Uint8Array.from([1]).buffer)).toEqual({ hasPages: true, entries: [] });
    expect(decodeDirListing(Uint8Array.from([0]).buffer)).toEqual({ hasPages: false, entries: [] });
  });

  it("takes an empty answer for an empty folder", () => {
    expect(decodeDirListing(new ArrayBuffer(0))).toEqual({ hasPages: false, entries: [] });
  });

  it("drops an incomplete entry at the end", () => {
    expect(decodeDirListing(Uint8Array.from(bytes.slice(0, -1)).buffer)).toEqual({
      hasPages: true,
      entries: listing.entries.slice(0, 1),
    });
  });
});
