import Link from 'next/link';
export default function NotFound() {
  return (
    <section className="card">
      <h1>Página no encontrada</h1>
      <p>El restaurante o la dirección solicitada no existe.</p>
      <Link href="/">Volver al directorio</Link>
    </section>
  );
}
