import { open } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// macOS ditto can wrap the entry count at 65,536 without writing a ZIP64
// directory record. Keep the original entry bytes and macOS metadata.
export async function repairZip64(path) {
  const file = await open(path, 'r+');
  try {
    const { size } = await file.stat();
    const tail = Buffer.alloc(Math.min(size, 65_557 + 20));
    await file.read(tail, 0, tail.length, size - tail.length);
    let end = tail.length - 22;
    for (; end >= 0; end--) {
      if (tail.readUInt32LE(end) === 0x06054b50 && end + 22 + tail.readUInt16LE(end + 20) === tail.length) break;
    }
    if (end < 0) throw new Error('ZIP end record is missing');
    if (end >= 20 && tail.readUInt32LE(end - 20) === 0x07064b50) return false;

    const offset = tail.readUInt32LE(end + 16);
    const length = tail.readUInt32LE(end + 12);
    const endOffset = size - tail.length + end;
    if (tail.readUInt16LE(end + 4) || tail.readUInt16LE(end + 6) || offset + length !== endOffset) {
      throw new Error('ZIP central directory layout is unsupported');
    }
    const directory = Buffer.alloc(length);
    const { bytesRead } = await file.read(directory, 0, length, offset);
    if (bytesRead !== length) throw new Error('ZIP central directory was truncated');
    let entries = 0;
    for (let index = 0; index < length; entries++) {
      if (index + 46 > length || directory.readUInt32LE(index) !== 0x02014b50) {
        throw new Error('Invalid ZIP directory entry');
      }
      index += 46 + directory.readUInt16LE(index + 28) + directory.readUInt16LE(index + 30) + directory.readUInt16LE(index + 32);
      if (index > length) throw new Error('ZIP directory entry exceeds the archive');
    }
    if (entries < 65_535) {
      if (entries !== tail.readUInt16LE(end + 10)) throw new Error('ZIP archive entry count did not match');
      return false;
    }

    const extended = Buffer.alloc(76);
    extended.writeUInt32LE(0x06064b50);
    extended.writeBigUInt64LE(44n, 4);
    extended.writeUInt16LE(45, 12);
    extended.writeUInt16LE(45, 14);
    extended.writeBigUInt64LE(BigInt(entries), 24);
    extended.writeBigUInt64LE(BigInt(entries), 32);
    extended.writeBigUInt64LE(BigInt(length), 40);
    extended.writeBigUInt64LE(BigInt(offset), 48);
    extended.writeUInt32LE(0x07064b50, 56);
    extended.writeBigUInt64LE(BigInt(endOffset), 64);
    extended.writeUInt32LE(1, 72);

    const endRecord = tail.subarray(end);
    endRecord.writeUInt16LE(0xffff, 8);
    endRecord.writeUInt16LE(0xffff, 10);
    await file.write(Buffer.concat([extended, endRecord]), 0, extended.length + endRecord.length, endOffset);
    return true;
  } finally {
    await file.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error('Pass the archive path');
  console.log(await repairZip64(process.argv[2]) ? 'ZIP64 directory written' : 'ZIP directory verified');
}
