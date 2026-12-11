import type { Restaurant } from '@/types/domain';
import { Field } from '@/components/ui/Controls';
import { ImageField } from '@/components/ui/ImageField';
export function RestaurantIdentityFields({
  profile = {},
  uploadPhoto,
}: {
  profile?: Partial<Restaurant>;
  /** Solo con el restaurante ya creado: sube la foto y devuelve su URL. */
  uploadPhoto?: (photo: Blob) => Promise<string>;
}) {
  return (
    <>
      <Field label="Nombre" name="name" defaultValue={profile.name} required />
      <Field
        label="Dirección pública (slug)"
        name="slug"
        defaultValue={profile.slug}
        pattern="[a-z0-9-]{3,60}"
        required
      />
      <Field label="Ciudad" name="city" defaultValue={profile.city} required />
      <Field
        label="Tipo de cocina"
        name="cuisine"
        defaultValue={profile.cuisine || 'Mexicana'}
        required
      />
      <Field label="Dirección" name="address" defaultValue={profile.address} />
      <Field
        label="Descripción"
        name="description"
        defaultValue={profile.description}
      />
      <ImageField
        label="Foto de portada en Zomak-Go"
        defaultValue={profile.imageUrl ?? ''}
        placeholder="https://… o /restaurantes/mi-restaurante.webp"
        title="Sube una foto, o pega un enlace https:// o una ruta de la web pública como /restaurantes/mi-restaurante.webp. Déjalo vacío para usar el color y la inicial."
        upload={uploadPhoto}
      />
    </>
  );
}

export function RestaurantOperationFields({
  profile = {},
}: {
  profile?: Partial<Restaurant>;
}) {
  return (
    <>
      <Field
        label="Apertura"
        name="openingTime"
        type="time"
        defaultValue={profile.openingTime || '09:00'}
        required
      />
      <Field
        label="Cierre"
        name="closingTime"
        type="time"
        defaultValue={profile.closingTime || '23:00'}
        required
      />
      <Field
        label="Umbral sin atención (segundos)"
        name="thresholdSeconds"
        type="number"
        defaultValue={profile.thresholdSeconds || 900}
        min="15"
        max="3600"
        required
      />
    </>
  );
}

export function ProfileFields({ profile }: { profile?: Partial<Restaurant> }) {
  return (
    <>
      <RestaurantIdentityFields profile={profile} />
      <RestaurantOperationFields profile={profile} />
    </>
  );
}
