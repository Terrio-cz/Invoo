/** Sets the page title, which browsers give the PDF as its name, until printing ends. */
export function setPrintTitle(title: string): void {
  const previous = document.title;
  document.title = title;
  window.addEventListener(
    'afterprint',
    () => {
      // A page change meanwhile has set its own title already.
      if (document.title === title) document.title = previous;
    },
    { once: true },
  );
}
