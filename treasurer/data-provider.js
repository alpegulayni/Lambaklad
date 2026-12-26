/* GFMS persistence boundary. UI code must use this provider instead of browser storage or fetch directly. */
(() => {
  const KEY = 'gufa_treasurer_local_v1';
  function storage() {
    try {
      const value = window.localStorage;
      if (!value) throw new Error('Browser storage is unavailable.');
      return value;
    } catch (error) {
      throw new Error('This browser is blocking local storage. Use a normal browser tab and allow website data storage.', { cause: error });
    }
  }
  const localProvider = {
    async load(seed) {
      const store = storage();
      let raw;
      try { raw = store.getItem(KEY); }
      catch (error) { throw new Error('GFMS could not read saved data from this browser. Your existing data has not been changed.', { cause: error }); }
      if (raw === null) return structuredClone(seed);
      let saved;
      try { saved = JSON.parse(raw); }
      catch (error) { throw new Error('Saved GFMS data is damaged or unreadable. The original stored value was preserved; do not enter new records until it is recovered.', { cause: error }); }
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('Saved GFMS data has an invalid format. The original stored value was preserved.');
      const data = { ...structuredClone(seed), ...saved };
      for (const key of Object.keys(seed)) {
        if (!Array.isArray(data[key])) throw new Error('Saved GFMS data is missing a valid "' + key + '" list. The original stored value was preserved.');
      }
      return data;
    },
    async save(data) {
      const store = storage();
      try {
        const serialized = JSON.stringify(data);
        store.setItem(KEY, serialized);
        if (store.getItem(KEY) !== serialized) throw new Error('Storage verification did not match.');
      } catch (error) {
        throw new Error('GFMS could not save your changes to this browser. Storage may be full or restricted. Export a backup when available and avoid closing this page until the issue is resolved.', { cause: error });
      }
    }
  };
  const apiProvider = {
    async load() { throw new Error('The GFMS API provider is not configured yet.'); },
    async save() { throw new Error('The GFMS API provider is not configured yet.'); }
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
