import { useEffect, useMemo, useRef, useState } from 'react';
import { Actions, Banner, Card, SoftBtn } from '../../../components/ui';
import { compressImage } from '../../../lib/gps';
import { deleteFile, putFile } from '../../../lib/db';
import type { StepProps } from '../stepProps';
import { useFiles } from '../useFiles';

export default function CertCheck({ draft, next, back }: StepProps) {
  const { files: certificateImages, reload } = useFiles(draft.id, 'certificate');
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const certificateImage = certificateImages[0];
  const preview = useMemo(
    () => certificateImage ? URL.createObjectURL(certificateImage.blob) : '',
    [certificateImage?.blob],
  );
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function addCertificateImage(file?: File) {
    if (!file) return;
    setUploading(true);
    setUploadError('');
    try {
      if (!file.type.startsWith('image/')) throw new Error('Choose an image file for the QIC certificate.');
      const blob = await compressImage(file, 2200, 0.85);
      await putFile({
        inspectionId: draft.id,
        kind: 'certificate',
        slot: 1,
        blob,
        capturedAt: new Date().toISOString(),
      });
      await reload();
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      setUploading(false);
      if (cameraInput.current) cameraInput.current.value = '';
      if (galleryInput.current) galleryInput.current.value = '';
    }
  }

  async function removeCertificateImage() {
    if (!certificateImage) return;
    setUploadError('');
    try {
      await deleteFile(certificateImage.key);
      await reload();
    } catch (e) {
      setUploadError((e as Error).message);
    }
  }

  return (
    <>
      <Card>
        <div className="mb-2 font-semibold">Upload QIC certificate image</div>
        <p className="mb-3 text-xs text-slate-500">Take a photo or choose an image from the gallery. The image is saved with the inspection and synced to the dashboard.</p>
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void addCertificateImage(e.target.files?.[0])} />
        <input ref={galleryInput} type="file" accept="image/*" className="hidden" onChange={(e) => void addCertificateImage(e.target.files?.[0])} />
        <div className="flex flex-wrap gap-2">
          <SoftBtn onClick={() => cameraInput.current?.click()} disabled={uploading}>{uploading ? 'Saving…' : 'Take certificate photo'}</SoftBtn>
          <SoftBtn onClick={() => galleryInput.current?.click()} disabled={uploading}>Choose from gallery</SoftBtn>
        </div>
        {uploadError && <Banner tone="danger">{uploadError}</Banner>}
        {certificateImage ? (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
              <span>Certificate image saved on this device</span>
              <button
                type="button"
                className="min-h-11 px-2 font-semibold text-red-700"
                disabled={uploading}
                onClick={() => void removeCertificateImage()}
              >
                Remove
              </button>
            </div>
            {preview && <img src={preview} alt="Uploaded QIC certificate" className="max-h-80 w-full rounded-xl border border-line object-contain" />}
          </div>
        ) : (
          <Banner tone="warn">Upload or take a certificate image to continue.</Banner>
        )}
      </Card>
      <Actions onBack={back} onNext={next} canNext={!!certificateImage && !uploading} />
    </>
  );
}
