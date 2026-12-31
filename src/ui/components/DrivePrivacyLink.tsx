/** The page about privacy. It opens beside the app, so that nothing typed is lost. */
export function DrivePrivacyLink({ text = 'Co se kam posílá' }: { text?: string }) {
  return (
    <a className="drive-privacy" href="./soukromi.html" target="_blank" rel="noopener">
      {text}
    </a>
  );
}
