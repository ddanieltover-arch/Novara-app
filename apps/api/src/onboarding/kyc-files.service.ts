import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onboardingStore } from './onboarding-store.service.ts';

export type KycFileKind = 'identity-document' | 'passport-photo';

export interface KycFileMetadata {
  id: string;
  kind: KycFileKind;
  originalName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  sizeBytes: number;
  storedName: string;
  uploadedAt: string;
}

export interface KycFilePublicMetadata {
  id: string;
  kind: KycFileKind;
  originalName: string;
  mimeType: KycFileMetadata['mimeType'];
  sizeBytes: number;
  uploadedAt: string;
}

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const UPLOAD_DIR = path.resolve(process.cwd(), '.novara-private', 'kyc-uploads');

const EXT_BY_MIME: Record<KycFileMetadata['mimeType'], string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const ALLOWED_MIMES_BY_KIND: Record<KycFileKind, ReadonlyArray<KycFileMetadata['mimeType']>> = {
  'identity-document': ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  'passport-photo': ['image/jpeg', 'image/png', 'image/webp'],
};

const STAFF_ROLES = new Set(['SUPER_ADMIN', 'COMPLIANCE_OFFICER', 'SUPPORT', 'READ_ONLY_AUDITOR']);
const EDIT_STAFF_ROLES = new Set(['SUPER_ADMIN', 'COMPLIANCE_OFFICER']);

function detectMimeByMagicBytes(buf: Buffer): KycFileMetadata['mimeType'] | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.length >= 5 && buf.toString('ascii', 0, 5) === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

function sanitizeDisplayName(rawName: string | undefined, fallback: string): string {
  if (!rawName) return fallback;
  let decoded = rawName;
  try {
    decoded = decodeURIComponent(rawName);
  } catch {
    decoded = rawName;
  }
  const base = decoded.replace(/[/\\]/g, '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!base) return fallback;
  return base.slice(0, 120);
}

function resolveSafeFilePath(storedName: string): string {
  if (!/^[a-f0-9-]+\.(jpg|png|webp|pdf)$/i.test(storedName)) {
    const err: any = new Error('Invalid stored file identifier.');
    err.status = 400;
    throw err;
  }
  const resolved = path.resolve(UPLOAD_DIR, storedName);
  if (!resolved.startsWith(UPLOAD_DIR + path.sep)) {
    const err: any = new Error('Invalid file path.');
    err.status = 400;
    throw err;
  }
  return resolved;
}

function toPublicMetadata(meta: KycFileMetadata): KycFilePublicMetadata {
  return {
    id: meta.id,
    kind: meta.kind,
    originalName: meta.originalName,
    mimeType: meta.mimeType,
    sizeBytes: meta.sizeBytes,
    uploadedAt: meta.uploadedAt,
  };
}

function getKycFilesMap(profileDraft: unknown): Partial<Record<KycFileKind, KycFileMetadata>> {
  if (!profileDraft || typeof profileDraft !== 'object') return {};
  const raw = (profileDraft as Record<string, unknown>).kycFiles;
  if (!raw || typeof raw !== 'object') return {};
  return raw as Partial<Record<KycFileKind, KycFileMetadata>>;
}

export function isValidKycFileKind(value: string): value is KycFileKind {
  return value === 'identity-document' || value === 'passport-photo';
}

export class KycFilesService {
  private async ensureUploadDir(): Promise<void> {
    await fs.mkdir(UPLOAD_DIR, { recursive: true, mode: 0o700 });
  }

  public async saveFile(params: {
    applicationId: string;
    kind: KycFileKind;
    buffer: Buffer;
    declaredMimeType?: string;
    originalName?: string;
    requestingUserId: string;
    requestingRole: string;
  }): Promise<KycFilePublicMetadata> {
    const app = onboardingStore.findApplicationById(params.applicationId);
    if (!app) {
      const err: any = new Error(`Application ${params.applicationId} not found.`);
      err.status = 404;
      throw err;
    }

    const isOwner = app.userId === params.requestingUserId;
    const isEditorStaff = EDIT_STAFF_ROLES.has(params.requestingRole);
    if (!isOwner && !isEditorStaff) {
      const err: any = new Error('Access denied: You are not authorized to upload files for this application.');
      err.status = 403;
      throw err;
    }

    if (['APPROVED', 'REJECTED'].includes(app.status)) {
      const err: any = new Error(`Cannot modify verification files for an application in status '${app.status}'.`);
      err.status = 400;
      throw err;
    }

    if (!Buffer.isBuffer(params.buffer) || params.buffer.length === 0) {
      const err: any = new Error('No file content received. Please choose a valid file.');
      err.status = 400;
      throw err;
    }

    if (params.buffer.length > MAX_FILE_SIZE_BYTES) {
      const err: any = new Error('File is too large. Maximum allowed size is 5 MB.');
      err.status = 413;
      throw err;
    }

    const detectedMime = detectMimeByMagicBytes(params.buffer);
    if (!detectedMime) {
      const err: any = new Error(
        params.kind === 'passport-photo'
          ? 'Unsupported file format. Upload a JPG, PNG, or WebP photo.'
          : 'Unsupported file format. Upload a JPG, PNG, WebP image, or PDF document.',
      );
      err.status = 400;
      throw err;
    }

    const allowed = ALLOWED_MIMES_BY_KIND[params.kind];
    if (!allowed.includes(detectedMime)) {
      const err: any = new Error(
        params.kind === 'passport-photo'
          ? 'Passport-size photo must be a JPG, PNG, or WebP image.'
          : 'Identity document must be a JPG, PNG, WebP image, or PDF file.',
      );
      err.status = 400;
      throw err;
    }

    if (params.declaredMimeType) {
      const normalizedDeclared = params.declaredMimeType.split(';')[0].trim().toLowerCase();
      if (normalizedDeclared !== detectedMime && !(normalizedDeclared === 'image/jpg' && detectedMime === 'image/jpeg')) {
        const err: any = new Error('File content does not match the declared file type.');
        err.status = 400;
        throw err;
      }
    }

    await this.ensureUploadDir();

    const ext = EXT_BY_MIME[detectedMime];
    const id = crypto.randomUUID();
    const storedName = `${id}${ext}`;
    const fullPath = resolveSafeFilePath(storedName);
    await fs.writeFile(fullPath, params.buffer, { mode: 0o600 });

    const existingDraft = (app.profileDraft && typeof app.profileDraft === 'object'
      ? { ...(app.profileDraft as Record<string, unknown>) }
      : {}) as Record<string, unknown>;
    const existingFiles = { ...getKycFilesMap(existingDraft) };
    const previousFile = existingFiles[params.kind];

    const fallbackName = params.kind === 'passport-photo' ? `passport-photo${ext}` : `identity-document${ext}`;
    const metadata: KycFileMetadata = {
      id,
      kind: params.kind,
      originalName: sanitizeDisplayName(params.originalName, fallbackName),
      mimeType: detectedMime,
      sizeBytes: params.buffer.length,
      storedName,
      uploadedAt: new Date().toISOString(),
    };

    existingFiles[params.kind] = metadata;
    existingDraft.kycFiles = existingFiles;

    onboardingStore.updateApplication(params.applicationId, {
      profileDraft: existingDraft as any,
      status: app.status === 'DRAFT' ? 'IN_PROGRESS' : app.status,
    });

    if (previousFile?.storedName && previousFile.storedName !== storedName) {
      try {
        await fs.unlink(resolveSafeFilePath(previousFile.storedName));
      } catch {
        // Ignore if already removed
      }
    }

    return toPublicMetadata(metadata);
  }

  public async readFile(params: {
    applicationId: string;
    kind: KycFileKind;
    requestingUserId: string;
    requestingRole: string;
  }): Promise<{ buffer: Buffer; metadata: KycFilePublicMetadata }> {
    const app = onboardingStore.findApplicationById(params.applicationId);
    if (!app) {
      const err: any = new Error(`Application ${params.applicationId} not found.`);
      err.status = 404;
      throw err;
    }

    const isOwner = app.userId === params.requestingUserId;
    const isStaff = STAFF_ROLES.has(params.requestingRole);
    if (!isOwner && !isStaff) {
      const err: any = new Error('Access denied: You are not authorized to view files for this application.');
      err.status = 403;
      throw err;
    }

    const files = getKycFilesMap(app.profileDraft);
    const meta = files[params.kind];
    if (!meta) {
      const err: any = new Error('File not found.');
      err.status = 404;
      throw err;
    }

    const fullPath = resolveSafeFilePath(meta.storedName);
    let buffer: Buffer;
    try {
      buffer = await fs.readFile(fullPath);
    } catch {
      const err: any = new Error('Stored file is no longer available. Please upload it again.');
      err.status = 404;
      throw err;
    }

    return { buffer, metadata: toPublicMetadata(meta) };
  }

  public async deleteFile(params: {
    applicationId: string;
    kind: KycFileKind;
    requestingUserId: string;
    requestingRole: string;
  }): Promise<void> {
    const app = onboardingStore.findApplicationById(params.applicationId);
    if (!app) {
      const err: any = new Error(`Application ${params.applicationId} not found.`);
      err.status = 404;
      throw err;
    }

    const isOwner = app.userId === params.requestingUserId;
    const isEditorStaff = EDIT_STAFF_ROLES.has(params.requestingRole);
    if (!isOwner && !isEditorStaff) {
      const err: any = new Error('Access denied: You are not authorized to remove files for this application.');
      err.status = 403;
      throw err;
    }

    if (['APPROVED', 'REJECTED'].includes(app.status)) {
      const err: any = new Error(`Cannot modify verification files for an application in status '${app.status}'.`);
      err.status = 400;
      throw err;
    }

    const existingDraft = (app.profileDraft && typeof app.profileDraft === 'object'
      ? { ...(app.profileDraft as Record<string, unknown>) }
      : {}) as Record<string, unknown>;
    const existingFiles = { ...getKycFilesMap(existingDraft) };
    const previousFile = existingFiles[params.kind];

    if (previousFile) {
      delete existingFiles[params.kind];
      existingDraft.kycFiles = existingFiles;
      onboardingStore.updateApplication(params.applicationId, {
        profileDraft: existingDraft as any,
      });

      try {
        await fs.unlink(resolveSafeFilePath(previousFile.storedName));
      } catch {
        // Ignore if already removed
      }
    }
  }
}

export const kycFilesService = new KycFilesService();
