import fs from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require(path.join(rootDir, 'node_modules', 'typescript'));

// Estado mutable compartido entre tests y los mocks virtuales
globalThis.__APK_TEST_HARNESS__ = {
  platformOS: 'android',
  shareCalls: [],
  linkingCalls: [],
  isConnected: true,
  isInternetReachable: true,
  asyncStorage: new Map(),
  supabaseFromHandler: null,
  supabaseRpcHandler: null,
  sessionToken: 'test-jwt-token',
  sessionUserId: 'user-A',
};

function resolveCandidateFile(basePath) {
  const candidates = [
    basePath,
    `${basePath}.ts`,
    `${basePath}.tsx`,
    `${basePath}.js`,
    `${basePath}.mjs`,
    path.join(basePath, 'index.ts'),
    path.join(basePath, 'index.tsx'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return pathToFileURL(candidate).href;
    }
  }
  return null;
}

const MOCK_URLS = {
  'react-native': 'mock:react-native',
  '@react-native-community/netinfo': 'mock:netinfo',
  '@react-native-async-storage/async-storage': 'mock:async-storage',
  '@/services/supabase': 'mock:supabase',
  'expo-crypto': 'mock:expo-crypto',
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (MOCK_URLS[specifier]) {
      return { url: MOCK_URLS[specifier], shortCircuit: true };
    }

    if (
      (specifier === './supabase' || specifier === './supabase.ts') &&
      context.parentURL?.includes('/services/')
    ) {
      return { url: 'mock:supabase', shortCircuit: true };
    }

    if (specifier.startsWith('@/')) {
      const target = path.join(rootDir, specifier.slice(2));
      const resolved = resolveCandidateFile(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }

    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file://')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const target = path.resolve(parentDir, specifier);
      const resolved = resolveCandidateFile(target);
      if (resolved) {
        return { url: resolved, shortCircuit: true };
      }
    }

    return nextResolve(specifier, context);
  },

  load(url, context, nextLoad) {
    if (url === 'mock:react-native') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export const Platform = {
            get OS() { return globalThis.__APK_TEST_HARNESS__.platformOS; },
          };
          export const Share = {
            async share(payload) {
              globalThis.__APK_TEST_HARNESS__.shareCalls.push(payload);
              return { action: 'sharedAction' };
            },
          };
          export const Linking = {
            async canOpenURL() { return true; },
            async openURL(targetUrl) {
              globalThis.__APK_TEST_HARNESS__.linkingCalls.push(targetUrl);
            },
          };
        `,
      };
    }

    if (url === 'mock:netinfo') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export default {
            async fetch() {
              const h = globalThis.__APK_TEST_HARNESS__;
              return { isConnected: h.isConnected, isInternetReachable: h.isInternetReachable };
            },
          };
        `,
      };
    }

    if (url === 'mock:async-storage') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          export default {
            async getItem(k) {
              const map = globalThis.__APK_TEST_HARNESS__.asyncStorage;
              return map.has(k) ? map.get(k) : null;
            },
            async setItem(k, v) {
              globalThis.__APK_TEST_HARNESS__.asyncStorage.set(k, String(v));
            },
            async removeItem(k) {
              globalThis.__APK_TEST_HARNESS__.asyncStorage.delete(k);
            },
          };
        `,
      };
    }

    if (url === 'mock:supabase') {
      return {
        format: 'module',
        shortCircuit: true,
        source: `
          function createQueryBuilder(table) {
            const state = { table, op: 'select', filters: [], orders: [], range: null, limit: null, count: null, payload: null };
            const builder = {
              select(cols, opts) { state.selectCols = cols; state.count = opts?.count ?? null; return builder; },
              insert(payload) { state.op = 'insert'; state.payload = payload; return builder; },
              update(payload) { state.op = 'update'; state.payload = payload; return builder; },
              eq(col, val) { state.filters.push({ type: 'eq', col, val }); return builder; },
              is(col, val) { state.filters.push({ type: 'is', col, val }); return builder; },
              in(col, val) { state.filters.push({ type: 'in', col, val }); return builder; },
              ilike(col, val) { state.filters.push({ type: 'ilike', col, val }); return builder; },
              or(expr) { state.filters.push({ type: 'or', expr }); return builder; },
              gte(col, val) { state.filters.push({ type: 'gte', col, val }); return builder; },
              lte(col, val) { state.filters.push({ type: 'lte', col, val }); return builder; },
              order(col, opts) { state.orders.push({ col, opts }); return builder; },
              range(from, to) { state.range = { from, to }; return builder; },
              limit(n) { state.limit = n; return builder; },
              single() { state.single = true; return builder; },
              maybeSingle() { state.maybeSingle = true; return builder; },
              then(resolve, reject) {
                const handler = globalThis.__APK_TEST_HARNESS__.supabaseFromHandler;
                Promise.resolve(handler ? handler(state) : { data: [], error: null, count: 0 })
                  .then(resolve, reject);
              },
            };
            return builder;
          }

          export const supabase = {
            from(table) { return createQueryBuilder(table); },
            async rpc(name, args) {
              const handler = globalThis.__APK_TEST_HARNESS__.supabaseRpcHandler;
              return handler ? handler(name, args) : { data: null, error: null };
            },
            auth: {
              async getSession() {
                const h = globalThis.__APK_TEST_HARNESS__;
                return {
                  data: {
                    session: h.sessionToken
                      ? { access_token: h.sessionToken, user: { id: h.sessionUserId } }
                      : null,
                  },
                };
              },
            },
          };
        `,
      };
    }

    if (url.startsWith('file://') && (url.endsWith('.ts') || url.endsWith('.tsx'))) {
      const filePath = fileURLToPath(url);
      const raw = fs.readFileSync(filePath, 'utf8');
      const transpiled = ts.transpileModule(raw, {
        fileName: filePath,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.ReactJSX,
          esModuleInterop: true,
        },
      });
      return {
        format: 'module',
        shortCircuit: true,
        source: transpiled.outputText,
      };
    }

    return nextLoad(url, context);
  },
});
