import type { Metadata } from 'next';
import Landing from './landing';

export const metadata: Metadata = {
  title: 'Para restaurantes',
  description:
    'Zomak para negocios: visión con IA, gestión centralizada y plataforma pública de reservas.',
};

export default function BusinessPage() {
  return <Landing />;
}
