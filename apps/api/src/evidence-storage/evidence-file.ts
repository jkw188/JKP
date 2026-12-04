import { BadRequestException, PayloadTooLargeException, UnsupportedMediaTypeException } from '@nestjs/common';
import { extname } from 'node:path';
import { evidenceFileLimit, evidenceFileTypes } from '@jkp/contracts';

export type UploadedEvidenceFile = { originalname: string; buffer: Buffer<ArrayBuffer> };
type FileExtension = keyof typeof evidenceFileTypes;

const pngHeader = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex');
const jpegHeader = Buffer.from('ffd8ff', 'hex');
const jpegEnd = Buffer.from('ffd9', 'hex');

const signatures: Record<FileExtension, (buffer: Buffer) => boolean> = {
  '.pdf': buffer => /^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(buffer.subarray(0, 10).toString('latin1'))
    && /%%EOF[\x00\t\r\n\f ]*$/.test(buffer.subarray(-1024).toString('latin1')),
  '.png': buffer => buffer.length >= 45 && buffer.subarray(0, pngHeader.length).equals(pngHeader)
    && buffer.subarray(-pngEnd.length).equals(pngEnd),
  '.jpg': isJpeg,
  '.jpeg': isJpeg,
};

function isJpeg(buffer: Buffer) {
  return buffer.length > 5 && buffer.subarray(0, jpegHeader.length).equals(jpegHeader)
    && buffer.subarray(-jpegEnd.length).equals(jpegEnd);
}

function utf8FileName(originalName: string) {
  // Multipart clients send UTF-8 filenames, which Busboy decodes as Latin-1 by default.
  if (/[^\u0000-\u00ff]/u.test(originalName)) return originalName;
  const bytes = Buffer.from(originalName, 'latin1');
  const decoded = bytes.toString('utf8');
  return Buffer.from(decoded, 'utf8').equals(bytes) ? decoded : originalName;
}

export function validateEvidenceFile(file?: UploadedEvidenceFile) {
  if (!file?.buffer.length) {
    throw new BadRequestException({ statusCode: 400, field: 'file', message: 'Chọn tệp minh chứng có nội dung.' });
  }
  const sizeBytes = file.buffer.length;
  if (sizeBytes > evidenceFileLimit) throw new PayloadTooLargeException('Tệp minh chứng tối đa 10 MiB.');

  const fileName = utf8FileName(file.originalname).normalize('NFC');
  if (!fileName.trim() || [...fileName].length > 255 || /[/\\\p{Cc}]/u.test(fileName)) {
    throw new BadRequestException({ statusCode: 400, field: 'file', message: 'Tên tệp không hợp lệ hoặc dài quá 255 ký tự.' });
  }
  const extension = extname(fileName).toLowerCase();
  if (!Object.hasOwn(signatures, extension) || !signatures[extension as FileExtension](file.buffer)) {
    throw new UnsupportedMediaTypeException('Chọn tệp PDF, PNG hoặc JPEG có nội dung khớp phần mở rộng.');
  }
  return { fileName, sizeBytes, mimeType: evidenceFileTypes[extension as FileExtension], content: file.buffer };
}
