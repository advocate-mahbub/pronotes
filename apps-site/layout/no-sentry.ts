// Keyman's compiler reports crashes through @sentry/node. In the browser that module is replaced by this
// stand-in (tools/build-apps.mjs, decisions.md 111): nothing is sent anywhere.
const noop = (..._a: unknown[]) => undefined;
const Sentry = { init: noop, captureException: noop, captureMessage: noop, close: async () => true, flush: async () => true, addBreadcrumb: noop, setTag: noop, setContext: noop };
export default Sentry;
export const { init, captureException, captureMessage, close, flush, addBreadcrumb, setTag, setContext } = Sentry;
