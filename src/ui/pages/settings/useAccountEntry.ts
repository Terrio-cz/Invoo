import { useEffect, useMemo, useRef, useState } from 'react';
import { readBankAccount } from '../../../czech/bankAccountText';
import { emptyProfile, savedProfile } from '../../../domain/supplierProfile';
import { useToast } from '../../components/Toast';
import { accountNote } from './accountNote';
import { maySave, partsText, sameParts, typedParts, type AccountParts } from './accountEntry';
import type { SettingsState } from './useSettings';

/** The text as written, kept beside the parts it gave the form. */
interface TypedAccount {
  text: string;
  parts: AccountParts;
  /** The user has finished the text, so a problem in it may be shown. */
  judged: boolean;
}

/**
 * The one field of the account over the form of Settings. Saving is refused while the account cannot be read, so the
 * page must use the settings returned here, not the ones passed in.
 */
export function useAccountEntry(settings: SettingsState) {
  const { data, form, patch, stay } = settings;
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const stored = useMemo(() => savedProfile(data) ?? emptyProfile(), [data]);
  const [typed, setTyped] = useState<TypedAccount | null>(null);
  /** How often a save was refused: each time the page goes to the field. */
  const [refusals, setRefusals] = useState(0);

  // A discard, a restore or newer data replaced the form: what was typed before no longer belongs to it.
  const current = typed && sameParts(typed.parts, form) ? typed : null;

  // After the render that closed the question: the dialog has given its focus back by then.
  useEffect(() => {
    if (refusals === 0) return;
    input.current?.focus({ preventScroll: true });
    input.current?.scrollIntoView({ block: 'center' });
  }, [refusals]);

  const change = (text: string, inputType = '') => {
    const parts = typedParts(text, stored);
    const wrong = readBankAccount(text).state === 'problem';
    const brought = inputType.startsWith('insertFrom');
    setTyped({ text, parts, judged: wrong && (brought || current?.judged === true) });
    patch(parts);
  };
  const judge = () => {
    if (current && readBankAccount(current.text).state === 'problem') setTyped({ ...current, judged: true });
  };

  /** True when the account stands in the way; the page then says so and goes to the field. */
  const refused = (): boolean => {
    if (maySave(form, stored)) return false;
    judge();
    stay();
    toast('Údaje se neuložily. Nejdřív oprav číslo účtu, nebo ho smaž.');
    setRefusals((count) => count + 1);
    return true;
  };

  return {
    settings: {
      ...settings,
      save: () => !refused() && settings.save(),
      saveAndGo: () => {
        if (!refused()) settings.saveAndGo();
      },
    },
    account: {
      input,
      text: current?.text ?? partsText(form),
      note: accountNote(form, stored, current?.judged ?? true),
      change,
      judge,
    },
  };
}

export type AccountEntry = ReturnType<typeof useAccountEntry>['account'];
