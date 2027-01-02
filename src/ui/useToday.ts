import { useCallback, useEffect, useState } from 'react';
import { todayIso } from './clock';

/** Today, for a page that stays open: `refresh`, and a return to the tab, render it again on a new day. */
export function useToday(): { today: string; refresh: () => void } {
  const [, setDay] = useState(todayIso);
  const refresh = useCallback(() => setDay(todayIso()), []);
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onReturn);
    return () => document.removeEventListener('visibilitychange', onReturn);
  }, [refresh]);
  return { today: todayIso(), refresh };
}
