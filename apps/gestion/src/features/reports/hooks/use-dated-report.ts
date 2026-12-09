import { useEffect, useState } from 'react';
import type { Workspace } from '@/features/workspace/hooks/use-workspace';
import { errorMessage } from '@/lib/format';

export function useDatedReport<T extends { date: string }>(
  { api, base, revision, offline }: Workspace,
  reportPath: 'cash-close' | 'service',
  day: string,
) {
  const [attempt, setAttempt] = useState(0);
  const [snapshot, setSnapshot] = useState<{
    url: string;
    key: string;
    report: T | null;
    error: string;
  } | null>(null);
  const url =
    base + '/reports/' + reportPath + '?date=' + encodeURIComponent(day);
  const key = url + '/' + revision + '/' + attempt;

  useEffect(() => {
    if (offline) return;
    const controller = new AbortController();
    api
      .request<T>(url, { signal: controller.signal })
      .then((report) => {
        if (report.date !== day)
          throw new Error(
            'El informe recibido no coincide con la fecha seleccionada. Vuelve a consultar el mismo día.',
          );
        if (!controller.signal.aborted)
          setSnapshot({ key, url, report, error: '' });
      })
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setSnapshot((previous) => ({
          key,
          url,
          report: previous?.url === url ? previous.report : null,
          error: errorMessage(failure),
        }));
      });
    return () => controller.abort();
  }, [api, day, url, key, offline]);

  return {
    report:
      snapshot?.url === url && snapshot.report?.date === day
        ? snapshot.report
        : null,
    error: snapshot?.key === key ? snapshot.error : '',
    loading: !offline && snapshot?.key !== key,
    retry: () => setAttempt((value) => value + 1),
  };
}
