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
  const previews = useMemo(
    () => certificateImages.map((image) => URL.createObjectURL(image.blob)),
    [certificateImages],
  );
  useEffect(() => () => previews.forEach(URL.revokeObjectURL), [previews]);

  async function addCertificateImages(files?: FileList | null) {
    if (!files?.length) return;
    setUploading(true);
    setUploadError('');
    try {
      let slot = Math.max(0, ...certificateImages.map((image) => image.slot)) + 1;
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) throw new Error('Choose image files for QIC certificates.');
        const blob = await compressImage(file, 2200, 0.85);
        await putFile({
          inspectionId: draft.id,
          kind: 'certificate',
          slot: slot++,
          blob,
          capturedAt: new Date().toISOString(),
        });
      }
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      try {
        await reload();
      } catch (e) {
        setUploadError((current) => current || (e as Error).message);
      }
      setUploading(false);
      if (cameraInput.current) cameraInput.current.value = '';
      if (galleryInput.current) galleryInput.current.value = '';
    }
  }

  async function removeCertificateImage(key: string) {
    setUploadError('');
    try {
      await deleteFile(key);
      await reload();
    } catch (e) {
      setUploadError((e as Error).message);
    }
  }

  return (
    <>
      <Card>
        <div className="mb-2 font-semibold">Upload QIC certificate images ({certificateImages.length})</div>
        <p className="mb-3 text-xs text-slate-500">Add one image for each QIC certificate. Take a photo or choose multiple images from the gallery. Images are saved with the inspection and synced to the dashboard.</p>
        <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => void addCertificateImages(e.target.files)} />
        <input ref={galleryInput} type="file" accept="image/*" multiple className="hidden" onChange={(e) => void addCertificateImages(e.target.files)} />
        <div className="flex flex-wrap gap-2">
          <SoftBtn onClick={() => cameraInput.current?.click()} disabled={uploading}>{uploading ? 'Saving…' : 'Take certificate photo'}</SoftBtn>
          <SoftBtn onClick={() => galleryInput.current?.click()} disabled={uploading}>Choose certificate images</SoftBtn>
        </div>
        {uploadError && <Banner tone="danger">{uploadError}</Banner>}
        {certificateImages.length
          ? certificateImages.map((image, index) => (
            <div key={image.key} className="mt-3">
              <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                <span>Certificate {index + 1} saved on this device</span>
                <button
                  type="button"
                  className="min-h-11 px-2 font-semibold text-red-700"
                  disabled={uploading}
                  onClick={() => void removeCertificateImage(image.key)}
                >
                  Remove
                </button>
              </div>
              <img src={previews[index]} alt={`Uploaded QIC certificate ${index + 1}`} className="max-h-80 w-full rounded-xl border border-line object-contain" />
            </div>
          ))
          : <Banner tone="warn">Upload or take at least one certificate image to continue.</Banner>}
      </Card>
      <Actions onBack={back} onNext={next} canNext={certificateImages.length > 0 && !uploading} />
    </>
  );
}
