'use client';
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="card">
      <h1>No se pudo abrir esta página</h1>
      <p role="alert">Intenta de nuevo en unos instantes.</p>
      <button onClick={reset}>Reintentar</button>
    </section>
  );
}
