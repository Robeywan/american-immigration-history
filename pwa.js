(() => {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;

  const installButton = document.querySelector('#install-app');
  const installGuide = document.querySelector('#install-guide');
  const standalone = window.matchMedia('(display-mode: standalone)');
  let installPrompt;
  let installed = false;

  function updateInstallButton() {
    installButton.hidden = installed || standalone.matches || navigator.standalone === true;
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    updateInstallButton();
  });

  window.addEventListener('appinstalled', () => {
    installed = true;
    installPrompt = undefined;
    updateInstallButton();
  });

  installButton.addEventListener('click', async () => {
    if (!installPrompt) {
      installGuide.showModal();
      return;
    }

    const prompt = installPrompt;
    installPrompt = undefined;
    try {
      await prompt.prompt();
      installed = (await prompt.userChoice).outcome === 'accepted';
      updateInstallButton();
    } catch {
      installGuide.showModal();
    }
  });

  standalone.addEventListener('change', updateInstallButton);
  updateInstallButton();

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch((error) => {
      console.warn('Could not enable offline browsing.', error);
    });
  });
})();
