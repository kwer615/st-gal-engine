/**
 * Gal Director Engine — SillyTavern Extension Entry Point
 * Zero third-party helper dependency. Safe clean re-init guard.
 */

import { mountSillyTavernAdapter } from './adapters/sillytavern.js';

const EXTENSION_BASE_URL = new URL('./', import.meta.url).href;

export async function bootstrap() {
    if (globalThis.DouluoGalEngine?.dispose) {
        try { globalThis.DouluoGalEngine.dispose(); } catch {}
    }
    const instance = await mountSillyTavernAdapter({ baseUrl: EXTENSION_BASE_URL });
    if (instance) {
        globalThis.DouluoGalEngine = instance;
    }
    return instance;
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            bootstrap().catch((err) => console.error('[st-gal-engine] init failed:', err));
        }, { once: true });
    } else {
        bootstrap().catch((err) => console.error('[st-gal-engine] init failed:', err));
    }
}
