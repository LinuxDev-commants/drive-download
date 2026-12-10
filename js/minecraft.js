(() => {
  const dialog = document.querySelector("#detailsDialog");
  const open = document.querySelector("#openDetails");
  const close = document.querySelector("#closeDetails");

  open?.addEventListener("click", () => {
    if (dialog && !dialog.open) dialog.showModal();
  });

  close?.addEventListener("click", () => dialog?.close());

  dialog?.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
})();
