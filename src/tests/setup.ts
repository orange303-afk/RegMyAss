import 'fake-indexeddb/auto';

// Global mock for chrome APIs in tests
if (typeof globalThis.chrome === 'undefined') {
  const listeners: Record<string, Function[]> = {};

  (globalThis as any).chrome = {
    runtime: {
      sendMessage: vi.fn().mockResolvedValue({}),
      onMessage: {
        addListener: vi.fn((cb) => {
          listeners['onMessage'] = listeners['onMessage'] || [];
          listeners['onMessage'].push(cb);
        }),
        removeListener: vi.fn(),
      },
      getURL: vi.fn((path: string) => `chrome-extension://mock-id/${path}`),
      lastError: null,
    },
    tabs: {
      query: vi.fn().mockResolvedValue([{ id: 1, url: 'https://example.com' }]),
      get: vi.fn().mockResolvedValue({ id: 1, url: 'https://example.com' }),
      create: vi.fn().mockResolvedValue({ id: 2 }),
      update: vi.fn().mockResolvedValue({ id: 1 }),
      sendMessage: vi.fn().mockResolvedValue({}),
      onUpdated: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
      onRemoved: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    storage: {
      local: {
        get: vi.fn().mockResolvedValue({}),
        set: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined),
        clear: vi.fn().mockResolvedValue(undefined),
      },
      sync: {
        get: vi.fn().mockResolvedValue({}),
        set: vi.fn().mockResolvedValue(undefined),
      },
      session: {
        get: vi.fn().mockResolvedValue({}),
        set: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined),
        clear: vi.fn().mockResolvedValue(undefined),
      },
    },
    alarms: {
      create: vi.fn().mockResolvedValue(undefined),
      clear: vi.fn().mockResolvedValue(true),
      onAlarm: {
        addListener: vi.fn(),
        removeListener: vi.fn(),
      },
    },
    notifications: {
      create: vi.fn().mockResolvedValue('notif-1'),
    },
    webNavigation: {
      getAllFrames: vi.fn().mockResolvedValue([{ frameId: 0 }]),
      getFrame: vi.fn().mockResolvedValue({ frameId: 0, documentId: 'doc-1' }),
    },
    scripting: {
      executeScript: vi.fn().mockResolvedValue([]),
    },
  };
}
