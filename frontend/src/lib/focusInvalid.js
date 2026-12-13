/** After a failed submit, move focus (and the view) to the first field marked invalid. */
export function focusFirstInvalid(form) {
  requestAnimationFrame(() => {
    const field = form?.querySelector('[aria-invalid="true"]');
    if (!field) return;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center' });
  });
}
