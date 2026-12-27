import type { DirEntry, DirListing } from "../domain/entities";

/**
 * Decodes the listing of a directory.
 * It starts with one byte, 1 when images lie directly in the directory, followed by a serialized
 * sequence of directory entries. Each entry is encoded with the following structure:
 * - isDirectory: 1 byte (1 for directory, 0 for file)
 * - nameLen: 4 bytes (length of the name string)
 * - name: nameLen bytes (UTF-8 encoded name string)
 * - lastModified: 8 bytes (milliseconds since the UNIX epoch, big-endian unsigned)
 *
 * @param data - The ArrayBuffer containing the serialized listing.
 * @returns The decoded listing; an incomplete entry at the end is dropped.
 */
export const decodeDirListing = (data: ArrayBuffer): DirListing => {
  const buffer = data instanceof Uint8Array ? data : new Uint8Array(data);
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const decoder = new TextDecoder();

  const entries: DirEntry[] = [];
  let offset = 1;

  while (offset + 5 <= buffer.length) {
    // isDirectory (1 byte)
    const isDirectory = view.getUint8(offset) === 1;
    offset += 1;

    // name (nameLen: 4 bytes + name data)
    const nameLen = view.getUint32(offset);
    offset += 4;

    if (offset + nameLen > buffer.length) {
      break;
    }

    const name = decoder.decode(buffer.subarray(offset, offset + nameLen));
    offset += nameLen;

    // lastModified (8 bytes)
    if (offset + 8 > buffer.length) {
      break;
    }
    const timestamp = view.getBigUint64(offset);
    // Carry the raw timestamp (ms); formatting/sorting is left to the consumer.
    const lastModified = Number(timestamp);
    offset += 8;

    entries.push({ isDirectory, name, lastModified });
  }
  return { hasPages: buffer[0] === 1, entries };
};
