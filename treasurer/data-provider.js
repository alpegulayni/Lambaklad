/* GFMS persistence boundary. UI code must use this provider instead of browser storage or fetch directly. */
(() => {
  const KEY = 'gufa_treasurer_local_v1';

  const localProvider = {
    async load(seed) {
      try {
        const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
        return { ...structuredClone(seed), ...saved };
      } catch (error) {
        console.warn('GFMS local data could not be parsed; starting with an empty dataset.', error);
        return structuredClone(seed);
      }
    },
    async save(data) {
      localStorage.setItem(KEY, JSON.stringify(data));
    }
  };

  // Future migration: implement the same async load(seed)/save(data) contract
  // with authenticated API calls. Keep the UI and business rules provider-agnostic.
  const apiProvider = {
    async load() {
      throw new Error('The GFMS API provider is not configured yet.');
    },
    async save() {
      throw new Error('The GFMS API provider is not configured yet.');
    }
  };

  const providerName = String(window.GFMS_DATA_PROVIDER || 'local').toLowerCase();
  const providers = { local: localProvider, api: apiProvider };
  const provider = providers[providerName];
  if (!provider) throw new Error('Unknown GFMS data provider: ' + providerName);

  window.GUFATreasurerData = Object.freeze({
    provider: providerName,
    load: seed => provider.load(seed),
    save: data => provider.save(data)
  });
})();
