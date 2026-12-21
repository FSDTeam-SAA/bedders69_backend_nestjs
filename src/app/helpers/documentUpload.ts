import { HttpException, HttpStatus } from '@nestjs/common';
import { memoryStorage } from 'multer';
import { fileUpload } from './fileUploder';

/** CVs, certificates and registration papers: PDF, Word or an image, up to 10 MB. */
export const DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
];
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

export const documentUploadConfig = {
  storage: memoryStorage(),
  limits: { fileSize: MAX_DOCUMENT_BYTES, files: 10 },
  fileFilter: (
    _req: unknown,
    file: Express.Multer.File,
    cb: (error: Error | null, accept: boolean) => void,
  ) => {
    if (DOCUMENT_MIME_TYPES.includes(file.mimetype)) return cb(null, true);
    cb(
      new HttpException(
        `${file.originalname}: only PDF, Word, JPG, PNG or WEBP files are allowed`,
        HttpStatus.BAD_REQUEST,
      ),
      false,
    );
  },
};

export interface StoredDocument {
  name: string;
  url: string;
  publicId: string;
  mimeType: string;
  size: number;
  uploadedAt: Date;
}

/** Stores the file unchanged (raw for non-images, so PDFs/Word stay downloadable). */
export async function storeDocument(
  file: Express.Multer.File,
): Promise<StoredDocument> {
  const isImage = file.mimetype.startsWith('image/');
  const uploaded = await fileUpload.uploadToCloudinary(file, !isImage);
  return {
    name: file.originalname,
    url: uploaded.url,
    publicId: uploaded.public_id,
    mimeType: file.mimetype,
    size: file.size,
    uploadedAt: new Date(),
  };
}
