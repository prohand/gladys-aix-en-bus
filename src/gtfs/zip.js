// -----------------------------------------------------------------------------
// Minimal ZIP reader for the GTFS archive.
//
// A GTFS feed is a ZIP of CSV files. Node ships zlib (raw DEFLATE) but no ZIP
// container parser, and the integration keeps the SDK as its only runtime
// dependency: this reads the central directory, then inflates the requested
// entries. Enough for a GTFS (stored or deflated entries, no ZIP64, no
// encryption), which is all the publishers produce.
// -----------------------------------------------------------------------------

import { inflateRawSync } from 'node:zlib';

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;
const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;

function findEndOfCentralDirectory(buffer) {
  // The record is 22 bytes, followed by a comment of up to 65535 bytes.
  const stop = Math.max(0, buffer.length - 22 - 0xffff);
  for (let offset = buffer.length - 22; offset >= stop; offset -= 1) {
    if (buffer.readUInt32LE(offset) === END_OF_CENTRAL_DIRECTORY) {
      return offset;
    }
  }
  throw new Error('Not a ZIP archive (no end of central directory)');
}

/**
 * Extract entries of a ZIP archive.
 * @param {Buffer} buffer the whole archive
 * @param {(name: string) => boolean} [wanted] keep only the entries it accepts
 * @returns {Map<string, Buffer>} entry name (without directory) → content
 */
export function readZip(buffer, wanted = () => true) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) {
    throw new Error('Not a ZIP archive (too short)');
  }
  const eocd = findEndOfCentralDirectory(buffer);
  const entryCount = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const files = new Map();

  for (let i = 0; i < entryCount; i += 1) {
    if (buffer.readUInt32LE(offset) !== CENTRAL_DIRECTORY_ENTRY) {
      throw new Error('Corrupted ZIP archive (central directory)');
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localHeader = buffer.readUInt32LE(offset + 42);
    const fullName = buffer.toString('utf8', offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;

    // Some publishers zip a folder: keep the bare file name.
    const name = fullName.split('/').pop();
    if (!name || !wanted(name)) {
      continue;
    }
    if (buffer.readUInt32LE(localHeader) !== LOCAL_FILE_HEADER) {
      throw new Error(`Corrupted ZIP archive (local header of ${name})`);
    }
    const dataStart =
      localHeader +
      30 +
      buffer.readUInt16LE(localHeader + 26) +
      buffer.readUInt16LE(localHeader + 28);
    const data = buffer.subarray(dataStart, dataStart + compressedSize);
    if (method === METHOD_STORED) {
      files.set(name, Buffer.from(data));
    } else if (method === METHOD_DEFLATE) {
      files.set(name, inflateRawSync(data));
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${name}`);
    }
  }
  return files;
}
