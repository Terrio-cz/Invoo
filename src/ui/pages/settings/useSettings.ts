import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { CatalogItem, Invoice, Party } from '../../../domain/invoice';
import { isCompleteSupplier } from '../../../domain/invoiceValidation';
import { type InvoiceAppearance } from '../../../domain/invoiceAppearance';
import { logoUrl, saveSupplierLogo } from '../../../domain/logos';
import { createBlankInvoice } from '../../../domain/newInvoice';
import { hasSentence } from '../../../domain/sentenceDraft';
import { emptyProfile, savedProfile, snapshotOf, type SupplierProfile } from '../../../domain/supplierProfile';
import type { AppData } from '../../../storage/appData';
import { backupFileName, downloadBackup, readBackup } from '../../../storage/backupFile';
import { newRowId, todayIso } from '../../clock';
import { useToast } from '../../components/Toast';
import { isStoring } from '../../isStoring';
import { LOGO_ERRORS, readLogoFile } from '../../logoFile';
import { NEW_INVOICE_DRAFT, raisedInvoices } from '../../raisedInvoices';
import { guardLeave, navigate } from '../../router';
import { useLoadHold } from '../../linkedFileContext';
import { useStore } from '../../StoreProvider';
import { notStored } from '../../texts';
import { useAresLookup } from '../../useAresLookup';

/** The profile without its logo id: the logo is edited apart from the form and compared as an image. */
const withoutLogoId = (profile: SupplierProfile) =>
  JSON.stringify({ ...profile, appearance: { ...profile.appearance, logoId: null } });

interface PendingRestore {
  fileName: string;
  data: AppData;
}

/** Everything the sections of Settings read and change: the form of the profile and the restore that waits. */
export function useSettings() {
  const store = useStore();
  const { data, dispatch, loadDraft, saveDraft, canWrite, newer } = store;
  const toast = useToast();
  const storing = isStoring(store);
  const saved = savedProfile(data) ?? emptyProfile();
  const savedLogo = logoUrl(data.logos, saved.appearance.logoId);
  const [form, setForm] = useState<SupplierProfile>(saved);
  const [logo, setLogo] = useState(savedLogo);
  const [followed, setFollowed] = useState({ profile: saved, logo: savedLogo });
  const [logoError, setLogoError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingRestore | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const ares = useAresLookup();
  /** Where the user was heading when the unsaved changes held them. */
  const [held, setHeld] = useState<{ go: () => void } | null>(null);
  /** How often a save was refused: each time the page goes to the reason. */
  const [refusals, setRefusals] = useState(0);
  /** The customer a new invoice was asked for while another one is under way. */
  const [asked, setAsked] = useState<Party | null>(null);
  const draftQuestion = useRef<HTMLDivElement>(null);
  const [draftWaits] = useState(() => loadDraft() !== null);

  const patch = (changes: Partial<SupplierProfile>) => setForm((current) => ({ ...current, ...changes }));
  // A change by the user is newer than a lookup still running, so it drops the lookup.
  const patchParty = (changes: Partial<Party>) => {
    ares.reset();
    setForm((current) => ({ ...current, party: { ...current.party, ...changes } }));
  };
  const lookUpSupplier = () =>
    ares.start(form.party.ico, { showsDic: form.vatPayer, fill: (party) => patch({ party }) });
  const patchAppearance = (changes: Partial<InvoiceAppearance>) =>
    setForm((current) => ({ ...current, appearance: { ...current.appearance, ...changes } }));
  const formHolds = (profile: SupplierProfile, itsLogo: string | null) =>
    withoutLogoId(form) === withoutLogoId(profile) && logo === itsLogo;
  const dirty = !formHolds(saved, savedLogo);
  // The stored details were replaced under the page (linked file, another tab): an untouched form follows them.
  if (withoutLogoId(followed.profile) !== withoutLogoId(saved) || followed.logo !== savedLogo) {
    if (formHolds(followed.profile, followed.logo)) {
      setForm(saved);
      setLogo(savedLogo);
    }
    setFollowed({ profile: saved, logo: savedLogo });
  }
  // A restore waiting for its answer was read from the data as it is now, too.
  useLoadHold(dirty || pending !== null);

  useEffect(() => {
    if (!dirty) return;
    return guardLeave((go) => {
      setHeld({ go });
      return true;
    });
  }, [dirty]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  // After the render that closed the question: the dialog has given its focus back by then.
  useEffect(() => {
    if (refusals === 0) return;
    logoInput.current?.focus({ preventScroll: true });
    logoInput.current?.closest('.appearance__logo')?.scrollIntoView({ block: 'center' });
  }, [refusals]);

  const pickLogo = async (file: File | undefined) => {
    if (!file) return;
    try {
      setLogo(await readLogoFile(file));
      setLogoError(null);
    } catch (error) {
      setLogoError(error instanceof Error ? error.message : LOGO_ERRORS.unreadable);
    } finally {
      if (logoInput.current) logoInput.current.value = '';
    }
  };

  const refuse = (reason: string) => {
    setLogoError(reason);
    setRefusals((count) => count + 1);
  };

  /** False when nothing was saved and the reason stands on the page. */
  const save = (): boolean => {
    try {
      // The same check the store makes: a logo it cannot keep is reported here instead of a save that does nothing.
      saveSupplierLogo(data, form, logo);
    } catch (error) {
      refuse(error instanceof Error ? error.message : LOGO_ERRORS.unreadable);
      return false;
    }
    const done = dispatch({ type: 'supplier/save', supplier: form, logo });
    if (done.result === 'rejected') {
      // Another tab took the last free logo slot after this page checked.
      refuse(done.reason);
    } else if (done.result === 'stored') {
      toast('Údaje jsou uložené. Použijí se na nových fakturách, vystavené zůstávají beze změny.', 'happy');
    } else {
      toast(notStored('údaje platí'));
    }
    return done.result !== 'rejected';
  };

  const stay = () => setHeld(null);
  const discardAndGo = () => {
    // Rendered before going on: what comes next must find the page with nothing unsaved.
    flushSync(() => {
      ares.reset();
      setForm(saved);
      setLogo(savedLogo);
      setHeld(null);
    });
    held?.go();
  };
  const saveAndGo = () => {
    let done = false;
    flushSync(() => {
      setHeld(null);
      done = save();
    });
    if (done) held?.go();
  };

  const exportBackup = () => {
    const today = todayIso();
    downloadBackup({ ...data, lastBackupAt: today }, today);
    dispatch({ type: 'backup/exported', at: today });
    toast(`Záloha se stahuje jako ${backupFileName(today)}.`, 'happy');
  };

  const clearFile = () => {
    if (fileInput.current) fileInput.current.value = '';
  };

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPending({ fileName: file.name, data: await readBackup(file) });
    } catch (error) {
      setPending(null);
      clearFile();
      toast(error instanceof Error ? error.message : 'Soubor se nepodařilo přečíst.');
    }
  };

  const confirmRestore = () => {
    if (!pending) return;
    ares.reset();
    // A confirmed restore also resumes saving that was off: the restored data replaces the unreadable data.
    const stored = dispatch({ type: 'backup/restore', data: pending.data }).result === 'stored';
    const restored = savedProfile(pending.data) ?? emptyProfile();
    setForm(restored);
    setLogo(logoUrl(pending.data.logos, restored.appearance.logoId));
    setLogoError(null);
    if (stored) toast(`Data jsou obnovená ze souboru ${pending.fileName}.`, 'happy');
    else toast(notStored(`data ze souboru ${pending.fileName} zůstanou`));
    setPending(null);
    clearFile();
  };

  const writeDraftFor = (draft: Invoice, customer: Party) => {
    saveDraft({ ...draft, customer: { ...customer } });
    navigate({ name: 'nova' });
  };
  const blankDraft = () => {
    // The mark of raised VAT rates belongs to the draft that is being replaced.
    raisedInvoices.delete(NEW_INVOICE_DRAFT);
    return createBlankInvoice(data, todayIso(), newRowId);
  };
  // Read through a ref: after "Uložit údaje" they must see the data as saved, not as it was at the press.
  const starts = useRef<Record<'keeping' | 'anew', (customer: Party) => void>>({ keeping: () => {}, anew: () => {} });
  const unsaved = useRef(dirty);
  useLayoutEffect(() => {
    unsaved.current = dirty;
    starts.current = {
      keeping: (customer) => {
        const draft = loadDraft();
        if (draft && hasSentence(draft)) setAsked({ ...customer });
        else writeDraftFor(draft ?? blankDraft(), customer);
      },
      anew: (customer) => writeDraftFor(blankDraft(), customer),
    };
  });
  useEffect(() => draftQuestion.current?.focus(), [asked]);
  /** Unsaved changes are answered first: nothing is written into the draft before the page may be left. */
  const onceLeft = useCallback((go: () => void) => {
    if (unsaved.current) setHeld({ go });
    else go();
  }, []);
  // The long lists of saved records take these: new functions at every key typed would redraw them.
  const newInvoiceFor = useCallback((customer: Party) => onceLeft(() => starts.current.keeping(customer)), [onceLeft]);
  const newInvoiceAnew = (customer: Party) => onceLeft(() => starts.current.anew(customer));
  const openDraft = () => navigate({ name: 'nova' });

  const deleteCustomer = useCallback(
    (customer: Party) => {
      if (!window.confirm(`Smazat uloženého odběratele ${customer.name}? Vystavené faktury zůstanou.`)) return;
      dispatch({ type: 'customer/delete', customer });
    },
    [dispatch],
  );

  const deleteItem = useCallback(
    (item: CatalogItem) => {
      if (!window.confirm(`Smazat uloženou položku ${item.description}? Vystavené faktury zůstanou.`)) return;
      dispatch({ type: 'catalog/delete', description: item.description });
    },
    [dispatch],
  );

  const removeLogo = () => {
    setLogo(null);
    setLogoError(null);
  };
  const cancelRestore = () => {
    setPending(null);
    clearFile();
  };

  const invoiceWaits = draftWaits && isCompleteSupplier(snapshotOf(saved));

  return {
    data,
    storing,
    canWrite,
    newer,
    form,
    logo,
    logoError,
    logoInput,
    fileInput,
    pending,
    dirty,
    leaving: held !== null,
    stay,
    discardAndGo,
    saveAndGo,
    invoiceWaits,
    barShown: dirty || invoiceWaits,
    ares,
    patch,
    patchParty,
    patchAppearance,
    lookUpSupplier,
    pickLogo,
    removeLogo,
    save,
    exportBackup,
    pickFile,
    confirmRestore,
    cancelRestore,
    newInvoiceFor,
    newInvoiceAnew,
    openDraft,
    asked,
    draftQuestion,
    draftCustomer: asked ? (loadDraft()?.customer.name.trim() ?? '') : '',
    deleteCustomer,
    deleteItem,
  };
}

export type SettingsState = ReturnType<typeof useSettings>;
