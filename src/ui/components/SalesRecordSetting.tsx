import { useState } from 'react';
import { salesRecordsApply } from '../../domain/salesRecords';
import { browserStorage } from '../browserStorage';
import { todayIso } from '../clock';
import { readSalesRecordAnswer, saveSalesRecordAnswer } from '../salesRecordAnswer';
import { IconCheck } from './Icons';
import { SalesRecordAdvice } from './SalesRecordAdvice';
import { Toggle } from './Toggle';

/** Changes the answer given on the list; saved at once, apart from the form around it. */
export function SalesRecordSetting() {
  const { storage } = browserStorage();
  const [onSite, setOnSite] = useState(() => {
    const answer = readSalesRecordAnswer(storage);
    return answer === 'onSite' || answer === 'read';
  });
  if (!salesRecordsApply(todayIso())) return null;

  const change = (checked: boolean) => {
    saveSalesRecordAnswer(storage, checked ? 'read' : 'remote');
    setOnSite(checked);
  };

  return (
    <section className="block" aria-labelledby="sales-record-setting-title">
      <h2 id="sales-record-setting-title">
        <IconCheck />
        Evidence tržeb (EET)
      </h2>
      <Toggle checked={onSite} onChange={change} label="Zákazníci mi platí i na místě" />
      {onSite ? <SalesRecordAdvice heading="h3" /> : null}
    </section>
  );
}
