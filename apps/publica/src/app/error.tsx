'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="card">
      <h1>No se pudo abrir esta página</h1>
      <p role="alert">Comprueba que la API esté activa.</p>
      <button onClick={reset}>Reintentar</button>
    </section>
  );
}
