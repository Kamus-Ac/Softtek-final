import { ServiceIcon } from './ServiceIcon';
export function ServiceVisualLegend() {
  return (
    <div className="service-visual-legend" aria-label="Guía visual de acciones">
      {(
        [
          ['welcome', 'Tomar pedido'],
          ['pending', 'Esperando comida'],
          ['ready', 'Llevar pedido'],
          ['clearing', 'Recoger platos'],
          ['dining', 'Comiendo · observado'],
          ['finishing', 'Terminando · observado'],
          ['bill', 'Revisar cuenta'],
        ] as const
      ).map(([kind, label]) => (
        <span key={kind} className={'signal-' + kind}>
          <span className="service-legend-icon">
            <ServiceIcon kind={kind} />
          </span>
          <span>{label}</span>
        </span>
      ))}
    </div>
  );
}
