import React, { useEffect, useState } from 'react';
import { FileText, Loader2, Camera, FileCheck2, ExternalLink } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext.tsx';

export interface KycUploadedFileMeta {
  id: string;
  kind: 'identity-document' | 'passport-photo';
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface KycFilePreviewProps {
  applicationId: string;
  file: KycUploadedFileMeta;
  compact?: boolean;
}

export const KycFilePreview: React.FC<KycFilePreviewProps> = ({
  applicationId,
  file,
  compact = false,
}) => {
  const { apiClient } = useCustomerAuth();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let currentUrl: string | null = null;
    setLoading(true);
    setFailed(false);

    apiClient
      .fetchKycFileBlob(applicationId, file.kind)
      .then((blob) => {
        if (!active) return;
        currentUrl = URL.createObjectURL(blob);
        setBlobUrl(currentUrl);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [apiClient, applicationId, file.id, file.kind]);

  const isImage = file.mimeType.startsWith('image/');
  const isPassport = file.kind === 'passport-photo';

  return (
    <div className="border border-slate-200 rounded-xl bg-slate-50/70 overflow-hidden">
      <div
        className={`flex items-center justify-center bg-slate-100/80 ${
          compact ? (isPassport ? 'h-32' : 'h-32') : isPassport ? 'h-44' : 'h-40'
        }`}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
        ) : failed || !blobUrl ? (
          <div className="flex flex-col items-center gap-1 text-slate-400 text-[11px] px-3 text-center">
            {isPassport ? <Camera className="w-5 h-5" /> : <FileCheck2 className="w-5 h-5" />}
            <span>Preview unavailable</span>
          </div>
        ) : isImage ? (
          <img
            src={blobUrl}
            alt={isPassport ? 'Uploaded passport-size photo' : 'Uploaded identity document'}
            className={`w-full h-full ${isPassport ? 'object-cover object-top' : 'object-contain bg-white'}`}
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-slate-600 px-3 text-center">
            <FileText className="w-7 h-7 text-emerald-800" />
            <span className="text-[11px] font-medium">PDF Document</span>
          </div>
        )}
      </div>

      <div className="px-3 py-2 bg-white border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
        <div className="min-w-0">
          <p className="font-medium text-slate-900 truncate">{file.originalName}</p>
          <p className="text-slate-500 tabular-nums">
            {isPassport ? 'Passport photo' : 'Identity document'} · {formatFileSize(file.sizeBytes)}
          </p>
        </div>
        {blobUrl && (
          <a
            href={blobUrl}
            download={file.originalName}
            className="inline-flex items-center gap-1 text-emerald-900 hover:underline font-medium shrink-0"
          >
            <span>Download</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );
};
