import { useId, useRef, useState, type ChangeEvent } from 'react';
import { ImageUp, X } from 'lucide-react';
import { menuPhotoSrc } from '@/features/page-builder/utils/restaurant-widget-preview';
import { errorMessage } from '@/lib/format';
import { Notice } from './Feedback';

const publicOrigin =
  process.env.NEXT_PUBLIC_PUBLIC_ORIGIN || 'http://127.0.0.1:5175';
const MAX_SIDE = 1600;
const MAX_BYTES = 1_900_000;

/** Las rutas (/platillos/…, /media/…) se sirven desde la web pública. */
export const photoPreviewSrc = (url?: string) => {
  const photo = menuPhotoSrc(url);
  return photo?.startsWith('/') ? publicOrigin + photo : photo;
};

function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, quality),
  );
}

/**
 * Reduce la foto a 1600 px por lado y la convierte a WebP (o JPEG si el
 * navegador no codifica WebP) para que pese menos de 1.9 MB, el límite de la API.
 */
export async function compressPhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(
      'No se pudo leer la imagen. Usa un archivo JPG, PNG o WebP.',
    );
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.55]) {
    let blob = await encode(canvas, 'image/webp', quality);
    if (blob?.type !== 'image/webp')
      blob = await encode(canvas, 'image/jpeg', quality);
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error('La foto es demasiado pesada. Prueba con una más pequeña.');
}

/**
 * Campo de foto: subir un archivo (se guarda en la API) o pegar una URL
 * https://… o una ruta de la web pública. El valor viaja en el formulario
 * con `name`, igual que antes.
 */
export function ImageField({
  label,
  name = 'imageUrl',
  defaultValue = '',
  placeholder,
  title,
  upload,
}: {
  label: string;
  name?: string;
  defaultValue?: string;
  placeholder: string;
  title: string;
  /** Sin esta función (p. ej. restaurante aún sin crear) solo se acepta URL. */
  upload?: (photo: Blob) => Promise<string>;
}) {
  const [value, setValue] = useState(defaultValue);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const urlId = useId();
  const preview = photoPreviewSrc(value);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !upload) return;
    setError('');
    setUploading(true);
    try {
      setValue(await upload(await compressPhoto(file)));
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="grid content-start gap-2">
      <label htmlFor={urlId}>{label}</label>
      <div className="flex items-center gap-3">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- foto externa o de la API, sin optimizar
          <img
            src={preview}
            alt=""
            className="size-16 shrink-0 rounded-lg object-cover"
          />
        ) : (
          <span
            className="grid size-16 shrink-0 place-items-center rounded-lg border border-dashed border-current opacity-50"
            aria-hidden="true"
          >
            <ImageUp className="size-5" />
          </span>
        )}
        <div className="flex flex-wrap gap-2">
          {upload && (
            <button
              type="button"
              className="header-control bg-control hover:bg-selected"
              onClick={() => fileInput.current?.click()}
              disabled={uploading}
            >
              {uploading
                ? 'Subiendo foto…'
                : preview
                  ? 'Cambiar foto'
                  : 'Subir foto'}
            </button>
          )}
          {value && (
            <button
              type="button"
              className="header-control bg-control hover:bg-selected"
              onClick={() => setValue('')}
              disabled={uploading}
              aria-label="Quitar foto"
              title="Quitar foto"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
        {upload && (
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(event) => void choose(event)}
            aria-label={label + ': archivo'}
          />
        )}
      </div>
      <input
        id={urlId}
        name={name}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={upload ? 'O pega un enlace: ' + placeholder : placeholder}
        pattern="https://\S+|/\w\S*"
        maxLength={500}
        title={title}
        readOnly={uploading}
      />
      {error && (
        <Notice tone="error" title="No se pudo subir la foto">
          {error}
        </Notice>
      )}
    </div>
  );
}
